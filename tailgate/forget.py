"""Forget one visitor: delete what this site keeps for them, and nothing else.

A visitor of a public site leaves three kinds of thing on the server: their own notebook (a
disposable memory bank this server made for them), the runs they started, and the cases they wrote
for it to read. This module deletes exactly those, for the one visitor whose cookie asked. It never
touches the curated bank, another visitor's data, the committed recordings or any benchmark
evidence, and it never takes a visitor's key from anywhere but the cookie of the request.

What stays, on purpose: the counters that keep the per-visitor limits honest (when a visitor started
a run, and from which address, for two days). The link from a counter to a run is cut, so the
counter says nothing about what the run was. The request log holds only salted hashes of the
address and of the cookie, and nginx's own access log keeps addresses for its 14 days.
"""

import math
import threading
import time
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass
from typing import Literal

from tailgate.cases.store import AnalysisStore
from tailgate.logs import log_event
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.visitors import VisitorBank, VisitorBanks
from tailgate.public import HOUR, TRACKED_CLIENTS, Client, Ledger, Recent, Refusal
from tailgate.store import Store

# Forgetting is rare, so a handful an hour is plenty; the limit is there so that nobody can use it
# to hammer the memory service. Only a call that has a notebook to delete counts against it.
FORGET_PER_VISITOR_PER_HOUR = 3
FORGET_PER_ADDRESS_PER_HOUR = 10

Notebook = Literal["deleted", "none", "failed"]
# Called before anything is deleted, once a notebook is found: it raises a Refusal to stop the call.
Admit = Callable[[], None]


@dataclass(frozen=True)
class Forgotten:
    notebook: Notebook
    runs: int
    analyses: int

    def body(self) -> dict[str, object]:
        return {"notebook": self.notebook, "runs": self.runs, "analyses": self.analyses}


class ForgetLimiter:
    """Calls to forget, counted per visitor and per address in bounded tables in memory."""

    def __init__(
        self,
        per_visitor: int = FORGET_PER_VISITOR_PER_HOUR,
        per_address: int = FORGET_PER_ADDRESS_PER_HOUR,
        window: float = HOUR,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.per_visitor = per_visitor
        self.per_address = per_address
        self.clock = clock
        self.visitors = Recent(window, TRACKED_CLIENTS)
        self.addresses = Recent(window, TRACKED_CLIENTS)
        self.lock = threading.Lock()
        self.count = 0

    def spend(self, client: Client) -> float:
        """Count this call, or return the seconds until one is allowed again (0.0 when it is)."""
        with self.lock:
            now = self.clock()
            mine = self.visitors.live(client.visitor, now)
            theirs = self.addresses.live(client.ip, now)
            for held, limit in ((mine, self.per_visitor), (theirs, self.per_address)):
                if len(held) >= limit:
                    return max(1.0, min(held.values()) + self.visitors.window - now)
            self.count += 1
            self.visitors.add(client.visitor, str(self.count), now)
            self.addresses.add(client.ip, str(self.count), now)
            return 0.0


def refusal_for(wait: float) -> Refusal:
    return Refusal(
        429,
        "forget_rate_limited",
        "That is a lot of requests to delete data for one hour.",
        retry_after=math.ceil(wait),
    )


def in_progress() -> Refusal:
    return Refusal(
        409,
        "run_in_progress",
        "One of your runs is still going. Wait for it to finish, then delete your data.",
    )


def delete_notebook(
    visitor: str,
    entry: VisitorBank | None,
    *,
    banks: VisitorBanks,
    open_bank: Callable[[str], HindsightMemory],
) -> Notebook:
    """Delete the visitor's own bank at the memory service, then its registry row (only the row of
    this bank: one claimed in the meantime stays). Whatever goes wrong is `failed`, and the row
    stays, so that it can be tried again."""
    if entry is None:
        return "none"
    memory: HindsightMemory | None = None
    try:
        memory = open_bank(entry.bank)
        memory.delete_bank()
        notebook: Notebook = "deleted"
    except Exception as exc:
        # A bank that is already gone is as good as deleted.
        notebook = "deleted" if getattr(exc, "status", None) == 404 else "failed"
    finally:
        if memory is not None:
            with suppress(Exception):
                memory.close()
    if notebook == "deleted":
        banks.forget(visitor, entry.bank)
    return notebook


def forget_visitor(
    visitor: str,
    *,
    banks: VisitorBanks,
    open_bank: Callable[[str], HindsightMemory],
    store: Store,
    ledger: Ledger,
    analyses: AnalysisStore,
    admit: Admit | None = None,
) -> Forgotten:
    """Delete this visitor's notebook, runs and case readings. Safe to repeat: a second call finds
    nothing and says so.

    `admit` is called once, when there is a notebook to delete (the one thing that asks the memory
    service for anything), and may refuse by raising: a call with nothing to delete there costs
    nothing, and a refusal comes before anything is deleted.

    The runs and the readings go first, in a moment, and the notebook last, because deleting a
    notebook takes seconds. A run that starts or is resumed meanwhile keeps its record and its link
    to this visitor, so that asking again deletes it. A notebook that cannot be deleted stays
    registered, so that it can be tried again (here or by the janitor), and is reported failed."""
    run_ids = ledger.runs_of(visitor)
    if store.any_active(run_ids):
        raise in_progress()
    entry = banks.get(visitor)
    if entry is not None and admit is not None:
        admit()
    deleted = store.delete_runs(run_ids)
    ledger.unlink_runs(visitor, deleted)
    readings = analyses.forget_visitor(visitor)
    notebook = delete_notebook(visitor, entry, banks=banks, open_bank=open_bank)
    log_event("forget", notebook=notebook, runs=len(deleted), analyses=readings)
    return Forgotten(notebook=notebook, runs=len(deleted), analyses=readings)
