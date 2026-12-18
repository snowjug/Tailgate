#!/usr/bin/env bash
# Turn deploy/nginx/tailgate.conf into the file nginx loads: the only placeholder is __HOST__.
#
#   deploy/nginx/render.sh tailgate-live.centralindia.cloudapp.azure.com > /tmp/10-site.conf
#   sudo install -m 644 /tmp/10-site.conf /etc/nginx/conf.d/10-site.conf && sudo nginx -t && sudo systemctl reload nginx
set -euo pipefail

host="${1:-}"
if ! [[ "$host" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]]; then
  echo "usage: $0 <host name>   (letters, digits, dots and hyphens)" >&2
  exit 2
fi
sed "s/__HOST__/${host}/g" "$(dirname "$0")/tailgate.conf"
