#!/usr/bin/env bash
# One screen for the operator of the public site. Read-only: it changes nothing and prints no secret
# (it never reads the environment file, and the journal lines it quotes pass a mask for key shapes).
#
#   deploy/status.sh [host]        # or: make status
#
# `host` is the name on the certificate (default: the public site). For another machine or a test:
# TAILGATE_API (the unit's address), TAILGATE_HOST, TAILGATE_UNIT and TAILGATE_STATE (where the health
# watchdog keeps its count). Exit status 0 when nothing needs attention, 1 when a line starts with "!!".
set -uo pipefail

host="${1:-${TAILGATE_HOST:-tailgate-live.centralindia.cloudapp.azure.com}}"
api="${TAILGATE_API:-http://127.0.0.1:8100}"
unit="${TAILGATE_UNIT:-tailgate-api}"
state="${TAILGATE_STATE:-/var/lib/tailgate}"
warn_days=21
problems=0

heading() { printf '\n%s\n' "$1"; }
line() { printf '  %-22s %s\n' "$1" "$2"; }
attention() { problems=$((problems + 1)); printf '  %-22s !! %s\n' "$1" "$2"; }
mask() { sed -E 's/(hsk_|gsk_|AIza|ghp_|github_pat_)[A-Za-z0-9_-]+/\1.../g'; }

echo "Tailgate: $host ($(date -u '+%F %T') UTC)"

heading "Services, and whether they come back after a reboot"
for name in nginx "$unit" tailgate-health.timer certbot.timer; do
  active="$(systemctl is-active "$name" 2>/dev/null)"
  enabled="$(systemctl is-enabled "$name" 2>/dev/null)"
  if [ "$active" = active ] && [ "$enabled" = enabled ]; then
    line "$name" "active, enabled"
  else
    attention "$name" "${active:-n/a}, ${enabled:-n/a} (it must be active and enabled)"
  fi
done

heading "The API unit"
if ! health="$(curl -fsS --max-time 5 "$api/api/health" 2>/dev/null)"; then
  attention "health" "$api/api/health does not answer"
elif ! command -v jq >/dev/null; then
  attention "health" "jq is not installed, so the answer cannot be read"
else
  line "version" "$(jq -r '.version[0:12]' <<<"$health")"
  if [ "$(jq -r '.public_mode' <<<"$health")" = true ]; then
    line "public mode" "on"
  else
    attention "public mode" "OFF: this API is the owner's, not a visitor's"
  fi
  line "memory" "$(jq -r '.memory_mode' <<<"$health"), real model: $(jq -r '.real_provider // "none"' <<<"$health")"
  line "Gemini window" "$(jq -r '.quota | "\(.used) of \(.limit) used in the last 24 h, \(.remaining) left, next request in \(.wait_seconds) s"' <<<"$health" 2>/dev/null || echo n/a)"
  line "limits" "$(jq -r '.limits | "real runs \(.real_per_hour)/h and \(.real_per_day)/day per visitor, scripted \(.scripted_per_hour)/h, queue \(.real_running)+\(.real_waiting), reserve \(.real_reserve_requests) requests, run cap \(.run_seconds) s, memory searches \(.memory_queries_per_hour)/h"' <<<"$health" 2>/dev/null || echo n/a)"
  line "owner code" "$(jq -r 'if .access.enabled then "set (the owner features are on)" else "not set (the owner features are off)" end' <<<"$health")"
fi
line "restarts" "$(systemctl show "$unit" -p NRestarts --value 2>/dev/null || echo n/a) since the unit last started"
failures="$(cat "$state/health-failures" 2>/dev/null || echo 0)"
line "watchdog" "$failures failed checks in a row (the third restarts the unit)"

heading "nginx and the certificate"
if ! command -v nginx >/dev/null; then
  line "nginx -t" "n/a (nginx is not installed here)"
elif tested="$(sudo -n nginx -t 2>&1)"; then
  line "nginx -t" "$(tail -n 1 <<<"$tested" | sed 's/^nginx: //')"
else
  attention "nginx -t" "$(tail -n 1 <<<"$tested")"
fi
if command -v openssl >/dev/null; then
  end="$(echo | timeout 8 openssl s_client -connect 127.0.0.1:443 -servername "$host" 2>/dev/null \
    | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
  if [ -n "$end" ]; then
    days=$(( ($(date -d "$end" +%s) - $(date +%s)) / 86400 ))
    if [ "$days" -ge "$warn_days" ]; then
      line "certificate" "expires $(date -d "$end" -u +%F), in $days days"
    else
      attention "certificate" "expires $(date -d "$end" -u +%F), in $days days (renew: sudo certbot renew)"
    fi
  else
    attention "certificate" "none answered at 127.0.0.1:443 for $host"
  fi
fi

heading "The machine"
used="$(df --output=pcent "$state" 2>/dev/null | tail -n 1 | tr -dc '0-9')"
line "disk" "$(df -h --output=target,size,used,avail,pcent "$state" 2>/dev/null | tail -n 1 \
  | awk '{printf "%s: %s used of %s, %s free (%s)", $1, $3, $2, $4, $5}')"
[ "${used:-0}" -ge 90 ] && attention "disk" "the disk is ${used}% full"
line "memory" "$(free -m | awk 'NR == 2 {printf "%s MB used of %s MB, %s MB available", $3, $2, $7}')"
line "load" "$(cut -d' ' -f1-3 /proc/loadavg) on $(nproc) cores"

heading "Warnings in the last 24 hours (the unit, then the watchdog)"
found="$(journalctl -u "$unit" --since '24 hours ago' -o cat --no-pager 2>/dev/null \
  | grep -E 'WARNING|ERROR|Traceback|"status":5[0-9][0-9]|sweep_failed' | tail -n 6 | cut -c1-200 | mask)"
[ -n "$found" ] && sed 's/^/  /' <<<"$found" || echo "  none"
found="$(journalctl -u tailgate-health --since '24 hours ago' -o cat --no-pager 2>/dev/null \
  | grep -E '^tailgate-health: ' | tail -n 4 | cut -c1-200 | mask)"
[ -n "$found" ] && sed 's/^/  /' <<<"$found"

echo
if [ "$problems" -eq 0 ]; then
  echo "Nothing needs attention."
else
  echo "$problems line(s) need attention (marked !!)."
fi
[ "$problems" -eq 0 ]
