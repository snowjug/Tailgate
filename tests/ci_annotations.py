"""On GitHub Actions a failing test is named in an annotation, readable without the job log."""

import os
from typing import Protocol


class Report(Protocol):
    failed: bool
    when: str
    nodeid: str
    longreprtext: str


def annotation(report: Report, env: dict[str, str] | None = None) -> str | None:
    environment = os.environ if env is None else env
    if environment.get("GITHUB_ACTIONS") != "true" or not report.failed:
        return None
    lines = [line.strip() for line in report.longreprtext.splitlines() if line.strip()]
    # pytest marks the error itself with a leading "E"; the last line is only a file position.
    reason = next(
        (line for line in lines if line.startswith("E ")), lines[-1] if lines else "failed"
    )
    message = f"{report.nodeid} ({report.when}): {reason}"[:500]
    escaped = message.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    return f"::error title=pytest failed::{escaped}"
