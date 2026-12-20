#!/usr/bin/env bash
# Deploy one commit of Tailgate to the release checkout, build it, switch the site to it, and roll
# back if the smoke test fails.
#
#   deploy/deploy.sh <commit>            # build and switch to that commit (a SHA, a branch or HEAD)
#   deploy/deploy.sh --rollback          # go back to the release that was live before the last deploy
#
# What it does, in order: fetch the commit into ~/tailgate-release (a clone of this repository),
# check it out, install the Python package into the release's own .venv (pinned by that commit's
# deploy/constraints.txt), build the frontend
# (`npm ci` only when the lock file changed, then `npm run build`, no VITE_STATIC), put the build in
# a new folder under /var/www/tailgate-releases and swap the `current` link atomically, restart the
# systemd unit, wait until /api/health reports the new commit, then run deploy/smoke.sh. If the smoke
# test fails the previous release is put back and the script exits 1. A roll-back, with the unit
# stopped, first removes the stored runs the older code cannot read (deploy/purge_unreadable_runs.py,
# run with that release's own Python), so a world it does not know cannot keep it from starting.
#
# Settings (environment): TAILGATE_SRC (the repository to fetch from, default this one),
# TAILGATE_RELEASE (~/tailgate-release), TAILGATE_WWW (/var/www/tailgate-releases), TAILGATE_UNIT
# (tailgate-api), TAILGATE_API (http://127.0.0.1:8100), TAILGATE_SMOKE_URL (smoke the public edge
# instead of the bare unit), TAILGATE_RUNS_DIR (/var/lib/tailgate/runs: where the unit keeps the
# runs that a roll-back checks).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"
src="${TAILGATE_SRC:-$repo}"
release="${TAILGATE_RELEASE:-$HOME/tailgate-release}"
www="${TAILGATE_WWW:-/var/www/tailgate-releases}"
unit="${TAILGATE_UNIT:-tailgate-api}"
api="${TAILGATE_API:-http://127.0.0.1:8100}"
smoke_url="${TAILGATE_SMOKE_URL:-}"
runs_db="${TAILGATE_RUNS_DIR:-/var/lib/tailgate/runs}/tailgate.sqlite3"

say() { printf '==> %s\n' "$*"; }
as_root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo -n "$@"; fi; }

wait_for_version() { # wait_for_version <sha>: the unit answers and runs exactly this commit
  local want="$1"
  for _ in $(seq 1 90); do
    if curl -fsS --max-time 3 "$api/api/health" 2>/dev/null | jq -e --arg v "$want" '.version == $v and .status == "ok"' >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

point_web_at() { # point_web_at <folder>: an atomic swap of the link nginx follows
  ln -sfn "$1" "$www/current.new"
  mv -T "$www/current.new" "$www/current"
}

restart_unit() { as_root systemctl restart "$unit"; }

pip_install() { # the package from the release checkout, pinned by that commit's constraints file
  local pins=()
  [ -f "$release/deploy/constraints.txt" ] && pins=(-c "$release/deploy/constraints.txt")
  "$release/.venv/bin/python" -m pip install --quiet --disable-pip-version-check "${pins[@]}" -e "$release"
}

rollback() {
  local sha="$1" folder="$2"
  say "rolling back to ${sha:0:12}"
  git -C "$release" checkout --detach --force "$sha" >/dev/null 2>&1
  pip_install || true
  [ -d "$folder" ] && point_web_at "$folder"
  # The older code must be able to read every record kept for it, or it may not start: with the
  # unit stopped, the ones it cannot read (a world it does not know) are removed, then it starts.
  as_root systemctl stop "$unit" || true
  say "removing the stored runs ${sha:0:12} cannot read"
  "$release/.venv/bin/python" "$here/purge_unreadable_runs.py" "$runs_db" || say "the stored runs could not be checked"
  as_root systemctl start "$unit"
  if wait_for_version "$sha"; then say "rolled back: ${sha:0:12} is live again"; else say "ROLLBACK DID NOT COME UP; look at: journalctl -u $unit"; fi
}

command -v jq >/dev/null || { echo "jq is required" >&2; exit 2; }
mkdir -p "$www"

if [ "${1:-}" = "--rollback" ]; then
  previous="$(cat "$release/.deploy-previous" 2>/dev/null || true)"
  folder="$(readlink -f "$www/previous" 2>/dev/null || true)"
  [ -n "$previous" ] || { echo "no previous release is recorded" >&2; exit 1; }
  rollback "$previous" "$folder"
  exit 0
fi

target="${1:?usage: $0 <commit> | --rollback}"
sha="$(git -C "$src" rev-parse --verify "${target}^{commit}")"
say "deploying ${sha:0:12} from $src"

if [ ! -d "$release/.git" ]; then
  say "cloning into $release"
  git clone --no-checkout --quiet "$src" "$release"
fi
git -C "$release" remote set-url origin "$src"
git -C "$release" fetch --quiet --tags origin '+refs/heads/*:refs/remotes/origin/*'
git -C "$release" cat-file -e "${sha}^{commit}" 2>/dev/null || git -C "$release" fetch --quiet origin "$sha"

before="$(cat "$release/.deploy-current" 2>/dev/null || true)"
# The folder the site points at now: only if the link exists and leads to a real folder (a missing
# link must not be mistaken for one: `readlink -f` prints a path even for a link that is not there).
before_folder=""
if [ -L "$www/current" ] && [ -d "$www/current" ]; then before_folder="$(readlink -f "$www/current")"; fi
git -C "$release" checkout --detach --force --quiet "$sha"

say "installing the Python package (pinned by deploy/constraints.txt)"
[ -d "$release/.venv" ] || python3 -m venv "$release/.venv"
pip_install

for unit_file in tailgate-api.service tailgate-health.service tailgate-health.timer; do
  if [ -f "$release/deploy/$unit_file" ] && ! cmp -s "$release/deploy/$unit_file" "/etc/systemd/system/$unit_file"; then
    say "NOTE: $unit_file differs from the installed one: run deploy/install.sh after this deploy"
  fi
done

say "building the frontend"
(
  cd "$release/frontend"
  lock="$(sha256sum package-lock.json | cut -d' ' -f1)"
  if [ "$(cat node_modules/.lock-hash 2>/dev/null || true)" != "$lock" ]; then
    npm ci --no-audit --no-fund --loglevel=error
    echo "$lock" > node_modules/.lock-hash
  fi
  env -u VITE_STATIC npm run build --silent
)

folder="$www/${sha:0:12}-$(date -u +%Y%m%dT%H%M%SZ)"
cp -a "$release/frontend/dist" "$folder"
say "switching the site to $(basename "$folder")"
if [ -n "$before_folder" ] && [ -d "$before_folder" ]; then ln -sfn "$before_folder" "$www/previous"; fi
point_web_at "$folder"
[ -n "$before" ] && echo "$before" > "$release/.deploy-previous"
echo "$sha" > "$release/.deploy-current"

say "restarting $unit"
restart_unit
if ! wait_for_version "$sha"; then
  say "the unit did not report ${sha:0:12} within 90 s (journalctl -u $unit)"
  [ -n "$before" ] && rollback "$before" "$before_folder"
  exit 1
fi

say "smoke test"
if [ -n "$smoke_url" ]; then smoke=("$here/smoke.sh" "$smoke_url"); else smoke=("$here/smoke.sh" "$api" --no-edge); fi
if ! "${smoke[@]}"; then
  say "the smoke test FAILED"
  [ -n "$before" ] && rollback "$before" "$before_folder"
  exit 1
fi

# Keep the three newest builds (the live one, the previous one and one more); remove the rest.
find "$www" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -rn | tail -n +4 | cut -d' ' -f2- | while read -r old; do
  [ "$old" = "$(readlink -f "$www/current")" ] || [ "$old" = "$(readlink -f "$www/previous" 2>/dev/null)" ] || rm -rf "$old"
done
say "live: ${sha:0:12} (previous: ${before:0:12})"
