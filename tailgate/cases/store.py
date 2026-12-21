"""Analyses kept on the server for an hour, each bound to the visitor it was made for.

A run is started from an analysis id and nothing else about the case, so a client cannot invent an
analysis, name tests the analyst did not, or start a custom run without the intake having been
counted. An id that is unknown, expired or somebody else's is answered the same way.
"""

import secrets
import sqlite3
import time
from collections.abc import Callable
from datetime import UTC, datetime

from pydantic import BaseModel

from tailgate.cases.models import AnalysisView

TTL_SECONDS = 3_600.0


class StoredAnalysis(BaseModel):
    view: AnalysisView
    # The visitor's cleaned text: read again only to start a run, deleted with the analysis.
    text: str


def new_id() -> str:
    return secrets.token_hex(16)


def iso(moment: float) -> str:
    return datetime.fromtimestamp(moment, UTC).isoformat(timespec="seconds")


class AnalysisStore:
    def __init__(
        self,
        connect: Callable[[], sqlite3.Connection],
        clock: Callable[[], float] = time.time,
        ttl: float = TTL_SECONDS,
    ) -> None:
        self.connect = connect
        self.clock = clock
        self.ttl = ttl
        with self.connect() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS analyses (id TEXT PRIMARY KEY, visitor TEXT NOT NULL, "
                "expires_at REAL NOT NULL, record TEXT NOT NULL)"
            )
            db.execute("CREATE INDEX IF NOT EXISTS analyses_expires ON analyses(expires_at)")

    def expiry(self) -> float:
        return self.clock() + self.ttl

    def save(self, visitor: str, stored: StoredAnalysis, expires_at: float) -> None:
        with self.connect() as db:
            db.execute(
                "INSERT INTO analyses(id, visitor, expires_at, record) VALUES (?, ?, ?, ?)",
                (stored.view.id, visitor, expires_at, stored.model_dump_json()),
            )

    def get(self, analysis_id: str, visitor: str) -> StoredAnalysis | None:
        """The analysis, when it exists, has not expired and was made for this visitor."""
        with self.connect() as db:
            row = db.execute(
                "SELECT record FROM analyses WHERE id = ? AND visitor = ? AND expires_at > ?",
                (analysis_id, visitor, self.clock()),
            ).fetchone()
        return StoredAnalysis.model_validate_json(row[0]) if row else None

    def forget_expired(self) -> int:
        with self.connect() as db:
            expired = "DELETE FROM analyses WHERE expires_at <= ?"
            return db.execute(expired, (self.clock(),)).rowcount

    def forget_visitor(self, visitor: str) -> int:
        """Delete every analysis made for this visitor, expired or not."""
        with self.connect() as db:
            return db.execute("DELETE FROM analyses WHERE visitor = ?", (visitor,)).rowcount
