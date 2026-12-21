"""Housekeeping for a public server: idle visitor banks, old runs, old limit records, old analyses.

It runs once at start and then every half hour, on a daemon thread that only ever deletes things
this server itself made: banks named `tg-visit-...` that its own registry holds, runs older than
the retention, the counters of the limits and the analyses past their hour. The curated bank and
the committed recordings are never touched.
"""

import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime

from tailgate.cases.store import AnalysisStore
from tailgate.logs import log_event
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.visitors import VisitorBanks
from tailgate.public import DAY, Ledger
from tailgate.store import Store

INTERVAL_SECONDS = 1_800.0


class Janitor:
    def __init__(
        self,
        *,
        store: Store,
        ledger: Ledger,
        banks: VisitorBanks,
        bank_idle_hours: int,
        retention_days: int,
        open_bank: Callable[[str], HindsightMemory],
        analyses: AnalysisStore | None = None,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.store = store
        self.ledger = ledger
        self.banks = banks
        self.analyses = analyses
        self.bank_idle_seconds = bank_idle_hours * 3_600.0
        self.retention_days = retention_days
        self.open_bank = open_bank
        self.clock = clock
        self.stopped = threading.Event()
        self.thread: threading.Thread | None = None

    def sweep_banks(self, now: float) -> int:
        """Delete visitor banks idle for too long. One that cannot be deleted stays registered and
        is tried again at the next sweep; one that is already gone is simply forgotten."""
        swept = 0
        for entry in self.banks.idle_before(now - self.bank_idle_seconds):
            memory = self.open_bank(entry.bank)
            try:
                memory.delete_bank()
            except Exception as exc:
                if getattr(exc, "status", None) != 404:
                    continue
            finally:
                memory.close()
            self.banks.forget(entry.visitor, entry.bank)
            swept += 1
        return swept

    def step(self, name: str, work: Callable[[], int]) -> int:
        """One housekeeping step. A step that fails is reported (its name only) and does not stop
        the others: a bank that cannot be reached must not keep old runs and analyses on disk."""
        try:
            return work()
        except Exception:
            log_event("janitor", code="step_failed", step=name)
            return 0

    def sweep_once(self) -> tuple[int, int]:
        now = self.clock()
        swept = self.step("banks", lambda: self.sweep_banks(now))
        pruned = 0
        if self.retention_days:
            cutoff = datetime.fromtimestamp(now - self.retention_days * DAY, UTC).isoformat()
            pruned = self.step("runs", lambda: self.store.prune(cutoff))
        self.step("ledger", lambda: self.ledger.forget_before(now - 2 * DAY))
        if self.analyses is not None:
            analyses = self.analyses
            self.step("analyses", analyses.forget_expired)
        log_event("janitor", swept=swept, pruned=pruned)
        return swept, pruned

    def loop(self) -> None:
        while not self.stopped.is_set():
            try:
                self.sweep_once()
            except Exception:
                log_event("janitor", code="sweep_failed")
            self.stopped.wait(INTERVAL_SECONDS)

    def start(self) -> None:
        self.thread = threading.Thread(target=self.loop, name="tailgate-janitor", daemon=True)
        self.thread.start()

    def stop(self) -> None:
        self.stopped.set()
        if self.thread:
            self.thread.join(timeout=5)
