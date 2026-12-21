"""One structured line per request and per run event of interest.

Each line is a JSON object on stdout (journald keeps it under systemd). A client is only ever a
salted hash. The fields are an allowlist: a field that is not named here is dropped, so neither a
key nor the text of a decision can reach a log by accident.
"""

import json
import logging
import sys
from datetime import UTC, datetime
from typing import IO

LOGGER = logging.getLogger("tailgate.events")
FIELDS = frozenset(
    {
        "client",
        "visitor",
        "route",
        "method",
        "status",
        "ms",
        "run_id",
        "provider",
        "memory",
        "mode",
        "requests",
        "code",
        "outcome",
        "seconds",
        "rounds",
        "retry_after",
        "swept",
        "pruned",
        "step",
        # What forgetting a visitor deleted: a word and two counts, never what it was.
        "notebook",
        "runs",
        "analyses",
        # A visitor's own case is only ever a salted hash and its length, never its text.
        "case",
        "chars",
        "source",
        "custom",
    }
)


def log_event(event: str, **fields: object) -> None:
    kept = {name: value for name, value in fields.items() if name in FIELDS and value is not None}
    line = {"ts": datetime.now(UTC).isoformat(timespec="milliseconds"), "event": event, **kept}
    LOGGER.info(json.dumps(line, separators=(",", ":"), default=str))


def configure(stream: IO[str] | None = None) -> None:
    """Send the event lines to `stream` (stdout), once, with nothing added to them."""
    if any(getattr(handler, "tailgate_events", False) for handler in LOGGER.handlers):
        return
    handler = logging.StreamHandler(stream or sys.stdout)
    handler.setFormatter(logging.Formatter("%(message)s"))
    handler.tailgate_events = True  # type: ignore[attr-defined]
    LOGGER.addHandler(handler)
    LOGGER.setLevel(logging.INFO)
    LOGGER.propagate = False
