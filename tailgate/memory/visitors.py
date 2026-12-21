"""Memory ON for a stranger: read the curated bank, write only to a bank of their own.

The curated bank (`HINDSIGHT_BANK`) feeds the Memory Vault and the README, so an anonymous visitor
must never change it. A visitor with Memory ON therefore recalls from two banks: the curated one,
read-only, and a disposable bank of their own (`tg-visit-<random>`, measured in
results/real-test/phase6/visitor-bank-probe/) where the lessons their own runs proved are stored,
so a second run really learns from the first. Banks idle for a day are deleted; their number is
capped; past the cap a visitor still recalls, and nothing is stored.
"""

import json
import secrets
import sqlite3
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass

from tailgate.memory.base import Memory
from tailgate.memory.models import Experience, MemoryOperation, VerifiedExperience

VISIT_PREFIX = "tg-visit-"


class CuratedBankReadOnly(PermissionError):
    """Something tried to write to the curated bank on behalf of a visitor."""


@dataclass(frozen=True)
class VisitorBank:
    visitor: str
    bank: str
    created_at: float
    last_used_at: float
    lessons: list[str]


class VisitorBanks:
    """Which visitor owns which disposable bank. SQLite, so a restart forgets none of them."""

    def __init__(
        self, connect: Callable[[], sqlite3.Connection], clock: Callable[[], float] = time.time
    ) -> None:
        self.connect = connect
        self.clock = clock
        self.lock = threading.Lock()
        with self.connect() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS visitor_banks (visitor TEXT PRIMARY KEY, "
                "bank TEXT NOT NULL UNIQUE, created_at REAL NOT NULL, last_used_at REAL NOT NULL, "
                "lessons TEXT NOT NULL DEFAULT '[]')"
            )

    @staticmethod
    def row(raw: tuple[str, str, float, float, str]) -> VisitorBank:
        return VisitorBank(raw[0], raw[1], raw[2], raw[3], json.loads(raw[4]))

    def get(self, visitor: str) -> VisitorBank | None:
        with self.connect() as db:
            raw = db.execute(
                "SELECT visitor, bank, created_at, last_used_at, lessons FROM visitor_banks "
                "WHERE visitor = ?",
                (visitor,),
            ).fetchone()
        return self.row(raw) if raw else None

    def count(self) -> int:
        with self.connect() as db:
            return int(db.execute("SELECT COUNT(*) FROM visitor_banks").fetchone()[0])

    def claim(self, visitor: str, cap: int) -> tuple[str | None, bool]:
        """The visitor's bank, and whether this call made it. `(None, False)` once `cap` banks
        exist: the registry row is written before the bank is created, so none is ever orphaned."""
        with self.lock:
            found = self.get(visitor)
            if found:
                self.touch(visitor)
                return found.bank, False
            if self.count() >= cap:
                return None, False
            bank = f"{VISIT_PREFIX}{secrets.token_hex(10)}"
            now = self.clock()
            with self.connect() as db:
                db.execute(
                    "INSERT INTO visitor_banks(visitor, bank, created_at, last_used_at) "
                    "VALUES (?, ?, ?, ?)",
                    (visitor, bank, now, now),
                )
            return bank, True

    def touch(self, visitor: str) -> None:
        with self.connect() as db:
            db.execute(
                "UPDATE visitor_banks SET last_used_at = ? WHERE visitor = ?",
                (self.clock(), visitor),
            )

    def add_lessons(self, visitor: str, ids: list[str]) -> int:
        """Remember which documents this visitor's runs stored; returns how many distinct ones."""
        with self.lock:
            found = self.get(visitor)
            if not found:
                return 0
            merged = list(dict.fromkeys([*found.lessons, *ids]))
            with self.connect() as db:
                db.execute(
                    "UPDATE visitor_banks SET lessons = ?, last_used_at = ? WHERE visitor = ?",
                    (json.dumps(merged), self.clock(), visitor),
                )
            return len(merged)

    def idle_before(self, moment: float) -> list[VisitorBank]:
        with self.connect() as db:
            rows = db.execute(
                "SELECT visitor, bank, created_at, last_used_at, lessons FROM visitor_banks "
                "WHERE last_used_at < ?",
                (moment,),
            ).fetchall()
        return [self.row(raw) for raw in rows]

    def forget(self, visitor: str, bank: str | None = None) -> None:
        """Drop a visitor's registry row. Given the bank that was meant, only that bank's row: a
        newer bank this visitor claimed while the slow delete of an older one was under way stays
        registered (and so is counted, swept and forgotten like any other)."""
        with self.connect() as db:
            if bank is None:
                db.execute("DELETE FROM visitor_banks WHERE visitor = ?", (visitor,))
            else:
                db.execute(
                    "DELETE FROM visitor_banks WHERE visitor = ? AND bank = ?", (visitor, bank)
                )


class ReadOnlyMemory:
    """A bank a visitor may read and never write: whatever else happens, nothing reaches it."""

    writable = False

    def __init__(self, memory: Memory) -> None:
        self.memory = memory

    def recall(self, query: str, domain: str | None = None) -> list[Experience]:
        return self.memory.recall(query, domain)

    def reflect(self, query: str) -> str:
        return self.memory.reflect(query)

    def retain(self, experience: VerifiedExperience) -> None:
        raise CuratedBankReadOnly("The curated bank is read-only for visitors.")

    def create_bank(self) -> None:
        raise CuratedBankReadOnly("The curated bank is read-only for visitors.")

    def drain_operations(self) -> list[MemoryOperation]:
        return self.memory.drain_operations()

    def close(self) -> None:
        self.memory.close()


class VisitorMemory:
    """Recall from the visitor's own bank and the curated one; store only in the visitor's own.

    Without a bank of their own (the cap was reached) it recalls from the curated bank alone and
    stores nothing, and says so through `writable`."""

    def __init__(self, curated: Memory, own: Memory | None) -> None:
        self.curated = ReadOnlyMemory(curated)
        self.own = own

    @property
    def writable(self) -> bool:
        return self.own is not None

    def recall(self, query: str, domain: str | None = None) -> list[Experience]:
        """Own lessons first, then the curated ones. One bank failing does not hide the other."""
        found: dict[str, Experience] = {}
        failure: Exception | None = None
        sources: list[Memory] = [self.curated] if self.own is None else [self.own, self.curated]
        for source in sources:
            try:
                for lesson in source.recall(query, domain):
                    found.setdefault(lesson.id, lesson)
            except Exception as exc:
                failure = failure or exc
        if failure and not found:
            # Nothing came back and a bank failed: say so (the adapters recorded each failed call).
            raise failure
        return list(found.values())

    def retain(self, experience: VerifiedExperience) -> None:
        if self.own is None:
            raise CuratedBankReadOnly("This visitor has no bank of their own to store a lesson in.")
        self.own.retain(experience)

    def reflect(self, query: str) -> str:
        return self.curated.reflect(query)

    def drain_operations(self) -> list[MemoryOperation]:
        drained = self.curated.drain_operations()
        if self.own is not None:
            drained += self.own.drain_operations()
        return sorted(drained, key=lambda operation: operation.at)

    def close(self) -> None:
        self.curated.close()
        if self.own is not None:
            self.own.close()
