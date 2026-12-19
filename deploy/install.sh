#!/usr/bin/env bash
# One-time (and idempotent) host setup for the public API: data folders, the web root, the systemd
# unit and the health check's unit and timer. Everything it does as root is `sudo`; it never touches
# nginx (deploy/nginx/install-edge.sh does) or /etc/letsencrypt.
#
#   deploy/install.sh                  # folders, web root, units
#   deploy/install.sh --move-counter   # also move the Gemini request counter (read the note below)
#
# Run it from the checkout whose units you mean to install (the release checkout, after a deploy that
# changed deploy/*.service or *.timer: deploy.sh says so). A unit file that differs from the installed
# one is installed after the old one is copied to ~/infra-stage; if tailgate-api.service changed and the
# unit is running it is restarted, and when it does not report healthy within a minute the old file is
# put back and the unit restarted again, so a directive the machine refuses cannot keep the site down.
#
# The Gemini counter (runs/gemini-quota.*) is the one budget of the key. Moving it must not reset it,
# and the demo backend must count in the same place afterwards, so --move-counter only moves files
# that do not yet exist at the destination and tells you what else to do. Stop the dev API first
# (it holds the old path open), start it again with GEMINI_STATE_DIR=/var/lib/tailgate/state.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"
user="$(id -un)"
state=/var/lib/tailgate
units=/etc/systemd/system
backups="${TAILGATE_BACKUPS:-$HOME/infra-stage}"
api="${TAILGATE_API:-http://127.0.0.1:8100}"
release="${TAILGATE_RELEASE:-$HOME/tailgate-release}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"

as_root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo -n "$@"; fi; }
healthy() { # healthy: the unit answers /api/health within a minute
  for _ in $(seq 1 60); do
    curl -fsS --max-time 3 "$api/api/health" >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

as_root install -d -o "$user" -g "$user" -m 755 "$state" "$state/runs" "$state/state"
as_root install -d -o "$user" -g "$user" -m 755 /var/www/tailgate-releases
# nginx serves /var/www/tailgate; deploy.sh swaps the `current` link inside the releases folder.
if [ ! -L /var/www/tailgate ] && [ ! -e /var/www/tailgate ]; then
  as_root ln -s /var/www/tailgate-releases/current /var/www/tailgate
fi

mkdir -p "$backups"
changed=()
for file in tailgate-api.service tailgate-health.service tailgate-health.timer; do
  cmp -s "$here/$file" "$units/$file" && continue
  [ -f "$units/$file" ] && cp -p "$units/$file" "$backups/$file.$stamp"
  as_root install -m 644 "$here/$file" "$units/$file"
  changed+=("$file")
done
as_root systemctl daemon-reload
as_root systemctl enable tailgate-api >/dev/null
echo "installed: $state/{runs,state}, /var/www/tailgate-releases; units changed: ${changed[*]:-none}"

if [[ " ${changed[*]:-} " == *" tailgate-api.service "* ]] && systemctl is-active --quiet tailgate-api; then
  echo "tailgate-api.service changed: restarting the unit to apply it"
  as_root systemctl restart tailgate-api
  if healthy; then
    echo "the unit reports healthy with its new definition"
  else
    echo "the unit did NOT come up with its new definition; the last lines of its journal:" >&2
    journalctl -u tailgate-api -n 25 --no-pager >&2 || true
    if [ -f "$backups/tailgate-api.service.$stamp" ]; then
      echo "putting the previous unit file back" >&2
      as_root install -m 644 "$backups/tailgate-api.service.$stamp" "$units/tailgate-api.service"
      as_root systemctl daemon-reload
      as_root systemctl restart tailgate-api
      if healthy; then echo "the previous definition is serving again" >&2
      else echo "THE PREVIOUS DEFINITION DID NOT COME UP EITHER: journalctl -u tailgate-api" >&2; fi
    fi
    exit 1
  fi
fi

if [ -x "$release/deploy/tailgate-health.sh" ]; then
  as_root systemctl enable --now tailgate-health.timer >/dev/null
  echo "tailgate-health.timer is enabled (every minute; 3 failed checks in a row restart the unit)"
else
  echo "tailgate-health.timer is installed but not enabled: $release/deploy/tailgate-health.sh is not there yet." \
    "Deploy a commit that has it, then run this script again." >&2
fi

if [ "${1:-}" = "--move-counter" ]; then
  for name in gemini-quota.json gemini-quota.jsonl gemini-quota.lock; do
    if [ -f "$repo/runs/$name" ] && [ ! -e "$state/state/$name" ]; then
      mv "$repo/runs/$name" "$state/state/$name"
      echo "moved runs/$name -> $state/state/$name"
    fi
  done
  echo "now set GEMINI_STATE_DIR=$state/state in .env and restart the dev API"
fi
