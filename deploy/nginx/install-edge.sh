#!/usr/bin/env bash
# Install the public nginx site file, safely. This is the only way the public nginx file changes.
#
#   deploy/nginx/install-edge.sh tailgate-live.centralindia.cloudapp.azure.com
#
# In order, and any step that fails puts the old file back, reloads nginx and says why (exit 1):
#   1. render deploy/nginx/tailgate.conf for the host into a temporary file;
#   2. copy the installed /etc/nginx/conf.d/10-site.conf to ~/infra-stage/10-site.<UTC time>.conf;
#   3. install the new file, `sudo nginx -t`, `sudo systemctl reload nginx`;
#   4. GET / and GET /api/health through the real host name, resolved to this machine
#      (`curl --resolve <host>:443:127.0.0.1`), so the check goes through the certificate and the vhost;
#   5. deploy/smoke.sh against that name, the same way.
#
# To go back by hand to any earlier file:
#   sudo install -m 644 ~/infra-stage/10-site.<time>.conf /etc/nginx/conf.d/10-site.conf
#   sudo nginx -t && sudo systemctl reload nginx
#
# The stand-in on port 8443 runs this same script (deploy/nginx/local-test.sh install), with these
# settings pointing at its own files: EDGE_CONF (the file), EDGE_BACKUPS, EDGE_RENDER (the command that
# prints the new file), EDGE_NGINX_TEST, EDGE_NGINX_RELOAD, EDGE_PORT, EDGE_CURL_OPTS, EDGE_SMOKE and
# EDGE_SUDO (default `sudo -n`; empty for a file you own).
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
host="${1:-}"
if ! [[ "$host" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]]; then
  echo "usage: $0 <host name>   (letters, digits, dots and hyphens)" >&2
  exit 2
fi

conf="${EDGE_CONF:-/etc/nginx/conf.d/10-site.conf}"
backups="${EDGE_BACKUPS:-$HOME/infra-stage}"
port="${EDGE_PORT:-443}"
sudo="${EDGE_SUDO-sudo -n}"
nginx_test="${EDGE_NGINX_TEST:-$sudo nginx -t}"
nginx_reload="${EDGE_NGINX_RELOAD:-$sudo systemctl reload nginx}"
render="${EDGE_RENDER:-$here/render.sh $host}"
smoke="${EDGE_SMOKE:-$here/../smoke.sh}"
base="https://$host"
[ "$port" = 443 ] || base="$base:$port"
# shellcheck disable=SC2206
curl_opts=(--silent --show-error --max-time 30 --resolve "$host:$port:127.0.0.1" ${EDGE_CURL_OPTS:-})

say() { printf '==> %s\n' "$*"; }
fail() { printf 'FAILED: %s\n' "$*" >&2; }

new="$(mktemp)"
log="$(mktemp)"
trap 'rm -f "$new" "$log"' EXIT

[ -f "$conf" ] || { fail "there is no $conf to back up; nothing was changed"; exit 2; }
# shellcheck disable=SC2086
$render > "$new" || { fail "the template did not render; nothing was changed"; exit 2; }
[ -s "$new" ] || { fail "the rendered file is empty; nothing was changed"; exit 2; }

mkdir -p "$backups"
backup="$backups/10-site.$(date -u +%Y%m%dT%H%M%SZ).conf"
cp -p "$conf" "$backup" && cmp -s "$conf" "$backup" || { fail "could not back up $conf; nothing was changed"; exit 2; }
say "backup of the installed file: $backup"

restore() { # restore <why>: the old file back, nginx reloaded, and a look at whether the site answers
  fail "$1"
  say "putting the previous file back"
  # shellcheck disable=SC2086
  $sudo install -m 644 "$backup" "$conf" || fail "COULD NOT RESTORE: copy $backup over $conf by hand"
  # shellcheck disable=SC2086
  $nginx_test >/dev/null 2>&1 || fail "nginx -t rejects even the previous file"
  # shellcheck disable=SC2086
  $nginx_reload || fail "nginx did not reload after the restore"
  sleep 1
  if curl "${curl_opts[@]}" --fail --output /dev/null "$base/"; then
    say "the previous file is serving again ($base/ answers)"
  else
    fail "$base/ does not answer after the restore: look at nginx's error log"
  fi
  exit 1
}

if cmp -s "$new" "$conf"; then say "the installed file is already this one; checking the site anyway"; fi
# shellcheck disable=SC2086
$sudo install -m 644 "$new" "$conf" || restore "could not install the new file"
say "installed $conf"
# shellcheck disable=SC2086
if ! out="$($nginx_test 2>&1)"; then
  restore "nginx -t rejected the new file: $(tail -n 3 <<<"$out" | tr '\n' ' ')"
fi
say "nginx -t: $(tail -n 1 <<<"$out" | sed 's/^nginx: //')"
# shellcheck disable=SC2086
$nginx_reload || restore "nginx did not reload"
sleep 1
say "reloaded"

page="$(curl "${curl_opts[@]}" --fail "$base/" 2>&1)" || restore "GET $base/ failed: $page"
grep -q '<div id="root"' <<<"$page" || restore "GET $base/ did not return the page"
health="$(curl "${curl_opts[@]}" --fail "$base/api/health" 2>&1)" || restore "GET $base/api/health failed: $health"
jq -e '.status == "ok"' >/dev/null <<<"$health" || restore "GET $base/api/health did not say ok"
say "GET / answers with the page and GET /api/health says ok, through $host"

say "deploy/smoke.sh $base"
if ! SMOKE_CURL_OPTS="--resolve $host:$port:127.0.0.1 ${EDGE_CURL_OPTS:-}" "$smoke" "$base" > "$log" 2>&1; then
  grep -E 'FAIL|checks FAILED' "$log" >&2
  restore "the smoke test failed"
fi
tail -n 1 "$log"
say "installed and checked. To go back to the previous file: $sudo install -m 644 $backup $conf && $nginx_test && $nginx_reload"
