"""The files under deploy/ and the local demo's bindings: facts about what is installed and where it
listens, checked as text, because the live site is only ever changed through them."""

from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent

# Where the owner's local demo (make demo, make dev, npm run dev) starts a server. It fronts the
# owner-level API, which has no access control, so each must answer this machine only.
DEV_SERVERS = {
    "tailgate/demo.py": ("127.0.0.1", 2),
    "frontend/vite.config.ts": ("127.0.0.1", 2),
    "frontend/package.json": ("127.0.0.1", 1),
    "Makefile": ("127.0.0.1", 1),
}


@pytest.mark.parametrize("path", DEV_SERVERS)
def test_a_local_dev_server_listens_on_this_machine_only(path):
    text = (ROOT / path).read_text()
    assert "0.0.0.0" not in text, f"{path} would listen on every interface"
    assert "--host ::" not in text and '"::"' not in text, f"{path} would listen on every interface"
    address, count = DEV_SERVERS[path]
    assert text.count(address) >= count, f"{path} must name {address} for what it starts"
