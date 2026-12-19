#!/usr/bin/env bash
# Run the exact deploy/nginx/tailgate.conf on a private nginx instance (port 8443, a throwaway
# certificate, no sudo) in front of the API unit on 127.0.0.1:8100 and a built frontend.
#
#   deploy/nginx/local-test.sh start [--root frontend/dist]     # prints the URL when it answers
#   deploy/nginx/local-test.sh stop                             # stops it, by the pid it recorded
#   deploy/nginx/local-test.sh status
#   deploy/nginx/local-test.sh install                          # deploy/nginx/install-edge.sh on this instance
#   TAILGATE_NGINX_TEST_BREAK=syntax|site deploy/nginx/local-test.sh install    # a deliberately bad file:
#                                                               # the installer must put the old one back
#
# The rendered file differs from the template in four binding lines only (the port, the two
# certificate paths and the web root); `diff` is printed by `start` so that this stays honest.
# (`render`, `test` and `reload` are what `install` hands to the installer.)
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
dir="${TAILGATE_NGINX_TEST_DIR:-/tmp/tailgate-nginx-test}"
port="${TAILGATE_NGINX_TEST_PORT:-8443}"
pidfile="$dir/nginx.pid"

running() { [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; }

bound_conf() { # bound_conf <web root>: the template with the four binding lines of this instance
  "$here/render.sh" localhost \
    | sed -e "s/listen 443/listen $port/" -e "s/listen \[::\]:443/listen [::]:$port/" \
          -e "s#/etc/letsencrypt/live/localhost/fullchain.pem#$dir/cert.pem#" \
          -e "s#/etc/letsencrypt/live/localhost/privkey.pem#$dir/key.pem#" \
          -e "s#root /var/www/tailgate;#root $1;#"
}

broken() { # a file that is bad on purpose, to prove that the installer puts the old one back
  case "${TAILGATE_NGINX_TEST_BREAK:-}" in
    "") cat ;;
    syntax) cat; printf 'limit_req zone=no_such_zone;\n' ;;   # nginx -t rejects it
    site) sed 's#try_files $uri $uri/ /index.html;#return 500;#' ;;   # nginx -t accepts it; the site does not answer
    *) echo "TAILGATE_NGINX_TEST_BREAK is syntax or site" >&2; exit 2 ;;
  esac
}

start() {
  local root="$repo/frontend/dist"
  while [ $# -gt 0 ]; do
    case "$1" in
      --root) root="$(cd "$2" && pwd)"; shift 2 ;;
      *) echo "unknown option $1" >&2; exit 2 ;;
    esac
  done
  [ -f "$root/index.html" ] || { echo "no built site in $root (npm run build)" >&2; exit 1; }
  if running; then echo "already running (pid $(cat "$pidfile"))"; return 0; fi
  if ss -ltn "sport = :$port" 2>/dev/null | grep -q LISTEN; then
    echo "port $port is already in use; nothing was changed" >&2; exit 1
  fi
  mkdir -p "$dir"/{body,proxy,fastcgi,uwsgi,scgi}
  echo "$root" > "$dir/root"
  if [ ! -f "$dir/cert.pem" ]; then
    openssl req -x509 -newkey rsa:2048 -nodes -days 3 -subj "/CN=localhost" \
      -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
      -keyout "$dir/key.pem" -out "$dir/cert.pem" >/dev/null 2>&1
  fi
  bound_conf "$root" > "$dir/tailgate.conf"
  echo "--- binding differences from the template (nothing else differs):"
  diff <("$here/render.sh" localhost) "$dir/tailgate.conf" | grep '^[<>]' || true
  cat > "$dir/nginx.conf" <<EOF
daemon off;
worker_processes 2;
pid $pidfile;
error_log $dir/error.log info;
events { worker_connections 256; }
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  access_log $dir/access.log;
  client_body_temp_path $dir/body;
  proxy_temp_path $dir/proxy;
  fastcgi_temp_path $dir/fastcgi;
  uwsgi_temp_path $dir/uwsgi;
  scgi_temp_path $dir/scgi;
  include $dir/tailgate.conf;
}
EOF
  nginx -t -c "$dir/nginx.conf" -p "$dir/" -e "$dir/error.log"
  nginx -c "$dir/nginx.conf" -p "$dir/" -e "$dir/error.log" >"$dir/stdout.log" 2>&1 &
  echo $! > "$dir/launcher.pid"
  for _ in $(seq 1 40); do
    if curl -sk -o /dev/null "https://localhost:$port/"; then
      echo "nginx test instance up: https://localhost:$port (pid $(cat "$pidfile"), certificate $dir/cert.pem)"
      return 0
    fi
    sleep 0.25
  done
  echo "nginx did not answer; see $dir/error.log" >&2; exit 1
}

stop() {
  if running; then
    kill "$(cat "$pidfile")"
    for _ in $(seq 1 40); do running || break; sleep 0.25; done
    echo "stopped"
  else
    echo "not running"
  fi
}

case "${1:-}" in
  start) shift; start "$@" ;;
  stop) stop ;;
  status) if running; then echo "running (pid $(cat "$pidfile"), https://localhost:$port)"; else echo "not running"; exit 1; fi ;;
  render) bound_conf "$(cat "$dir/root" 2>/dev/null || echo "$repo/frontend/dist")" | broken ;;
  test) nginx -t -c "$dir/nginx.conf" -p "$dir/" -e "$dir/error.log" ;;
  reload) running && kill -HUP "$(cat "$pidfile")" ;;
  install)
    running || { echo "not running: start it first" >&2; exit 1; }
    EDGE_CONF="$dir/tailgate.conf" EDGE_BACKUPS="$dir/backups" EDGE_SUDO="" \
      EDGE_RENDER="$here/local-test.sh render" EDGE_NGINX_TEST="$here/local-test.sh test" \
      EDGE_NGINX_RELOAD="$here/local-test.sh reload" EDGE_PORT="$port" \
      EDGE_CURL_OPTS="--cacert $dir/cert.pem" "$here/install-edge.sh" localhost ;;
  *) echo "usage: $0 start [--root <built site>] | stop | status | install" >&2; exit 2 ;;
esac
