#!/usr/bin/env bash
# One-time (and idempotent) host setup for the public API: data folders, the web root and the
# systemd unit. Everything it does as root is `sudo`; it never touches nginx or /etc/letsencrypt.
#
#   deploy/install.sh                  # folders, web root, unit
#   deploy/install.sh --move-counter   # also move the Gemini request counter (read the note below)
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

as_root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo -n "$@"; fi; }

as_root install -d -o "$user" -g "$user" -m 755 "$state" "$state/runs" "$state/state"
as_root install -d -o "$user" -g "$user" -m 755 /var/www/tailgate-releases
# nginx serves /var/www/tailgate; deploy.sh swaps the `current` link inside the releases folder.
if [ ! -L /var/www/tailgate ] && [ ! -e /var/www/tailgate ]; then
  as_root ln -s /var/www/tailgate-releases/current /var/www/tailgate
fi
as_root install -m 644 "$here/tailgate-api.service" /etc/systemd/system/tailgate-api.service
as_root systemctl daemon-reload
as_root systemctl enable tailgate-api >/dev/null
echo "installed: $state/{runs,state}, /var/www/tailgate-releases, tailgate-api.service (enabled, not started)"

if [ "${1:-}" = "--move-counter" ]; then
  for name in gemini-quota.json gemini-quota.jsonl gemini-quota.lock; do
    if [ -f "$repo/runs/$name" ] && [ ! -e "$state/state/$name" ]; then
      mv "$repo/runs/$name" "$state/state/$name"
      echo "moved runs/$name -> $state/state/$name"
    fi
  done
  echo "now set GEMINI_STATE_DIR=$state/state in .env and restart the dev API"
fi
