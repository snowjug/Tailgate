#!/usr/bin/env bash
# One health check of the public API unit. tailgate-health.timer runs it every minute.
#
#   GET http://127.0.0.1:8100/api/health, 5 seconds at most.
#   Success: nothing is done to the unit; only the count of failures in a row goes back to zero.
#   Failure: the count goes up and a line is written to the journal; at the third failure in a row the
#            unit is restarted (`systemctl restart tailgate-api`), another line says so, and the count
#            starts again.
#
# The count is one number in /var/lib/tailgate/health-failures. For a test, or to point it elsewhere:
# TAILGATE_HEALTH_URL, TAILGATE_HEALTH_COUNTER, TAILGATE_HEALTH_FAILURES (3) and TAILGATE_HEALTH_RESTART
# (the command that restarts the unit).
set -uo pipefail

url="${TAILGATE_HEALTH_URL:-http://127.0.0.1:8100/api/health}"
counter="${TAILGATE_HEALTH_COUNTER:-/var/lib/tailgate/health-failures}"
limit="${TAILGATE_HEALTH_FAILURES:-3}"
restart="${TAILGATE_HEALTH_RESTART:-sudo -n systemctl restart tailgate-api}"

say() { printf 'tailgate-health: %s\n' "$*"; } # a service's output is its journal

save() { # keep the count where it survives a reboot, replaced in one step
  printf '%s\n' "$1" > "$counter.tmp" && mv -f "$counter.tmp" "$counter" \
    || say "cannot write $counter"
}

failures=0
[ -r "$counter" ] && read -r failures < "$counter"
[[ "$failures" =~ ^[0-9]+$ ]] || failures=0

if reason="$(curl --silent --show-error --fail --max-time 5 --output /dev/null "$url" 2>&1)"; then
  if [ "$failures" -ne 0 ]; then
    save 0
    say "healthy again after $failures failed checks"
  fi
  exit 0
fi

failures=$((failures + 1))
if [ "$failures" -lt "$limit" ]; then
  save "$failures"
  say "health check failed ($failures of $limit): $reason"
  exit 0
fi

say "$failures health checks failed in a row ($reason): restarting tailgate-api"
save 0
# shellcheck disable=SC2086
if $restart; then
  say "tailgate-api restarted"
else
  say "the restart of tailgate-api failed"
  exit 1
fi
