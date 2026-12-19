#!/usr/bin/env bash
# Rewrite deploy/constraints.txt from the packages the release venv has installed right now.
#
#   deploy/freeze-constraints.sh            # reads ~/tailgate-release/.venv (TAILGATE_RELEASE overrides)
#
# Do this only after the packages that venv holds have been tested (see the header of the file).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
release="${TAILGATE_RELEASE:-$HOME/tailgate-release}"
python="$release/.venv/bin/python"
[ -x "$python" ] || { echo "no release venv at $release/.venv" >&2; exit 1; }

head="$(git -C "$release" rev-parse --short=7 HEAD 2>/dev/null || echo unknown)"
{
  echo "# The exact Python packages of the public site: \`pip freeze --exclude-editable\` of the release venv"
  echo "# (~/tailgate-release/.venv) on $(date -u +%F), when it served $head. deploy/deploy.sh installs the"
  echo "# package with \`pip install -c deploy/constraints.txt\`, so a deploy cannot pull in a newer release of"
  echo "# anything (pyproject.toml only says ranges). To move a pin: upgrade it in the release venv, run the"
  echo "# tests, then \`deploy/freeze-constraints.sh\` and commit the new file with the change that needed it."
  "$python" -m pip freeze --exclude-editable | sort -f
} > "$here/constraints.txt.new"
mv "$here/constraints.txt.new" "$here/constraints.txt"
echo "wrote $here/constraints.txt ($(grep -vc '^#' "$here/constraints.txt") packages, release at $head)"
