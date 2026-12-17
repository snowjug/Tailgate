"""Which code produced a result: the git revision and whether the working tree had local edits."""

import re
import subprocess
from pathlib import Path

from tailgate.protocol import ROOT

OUTPUT_DIRS = ("results", "runs")
REVISION = re.compile(r"[0-9a-f]{40}")


def git(root: Path, *args: str) -> str | None:
    try:
        done = subprocess.run(
            ["git", "-C", str(root), *args], capture_output=True, text=True, timeout=30, check=True
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout


def code_provenance(root: Path = ROOT) -> dict[str, object]:
    """Revision of the checked-out code. Output folders are ignored: they are data, not code."""
    revision = (git(root, "rev-parse", "HEAD") or "").strip()
    status = git(
        root, "status", "--porcelain", "--", ".", *(f":(exclude){name}" for name in OUTPUT_DIRS)
    )
    dirty = [line[3:] for line in (status or "").splitlines() if line.strip()]
    return {
        "git_revision": revision if REVISION.fullmatch(revision) else None,
        "git_clean": None if status is None else not dirty,
        "dirty_paths": dirty[:20],
    }
