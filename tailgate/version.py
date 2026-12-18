"""Which commit is running, for `/api/health`."""

from tailgate.protocol import ROOT
from tailgate.provenance import REVISION, git


def deployed_version(configured: str = "") -> str:
    """`TAILGATE_VERSION` if the deploy script set it, else this checkout's commit, else unknown."""
    if configured.strip():
        return configured.strip()[:64]
    revision = (git(ROOT, "rev-parse", "HEAD") or "").strip()
    return revision if REVISION.fullmatch(revision) else "unknown"
