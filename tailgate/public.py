"""Public mode: what a stranger on the internet may do, and how a refusal is worded.

`TAILGATE_PUBLIC=1` makes the API safe to put behind a proxy. Everything here is plain code with an
injectable clock, so each rule has a test that fails when the rule is removed:

* a client is an opaque random cookie (`tg_visitor`) and the address the proxy saw; the cookie gets
  the stated limits, the address three times as many (a campus shares one address, and clearing
  cookies must not be a free pass);
* every refusal is the same JSON, `{"detail", "code", "retry_after"}`, with the matching status and
  `Retry-After`, so the interface can word each `code` itself;
* the owner's access code lifts the per-client limits, never the shared request cap.
"""

import hashlib
import hmac
import ipaddress
import json
import math
import re
import secrets
import sqlite3
import threading
import time
import unicodedata
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

from fastapi import HTTPException, Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

COOKIE = "tg_visitor"
COOKIE_SECONDS = 14 * 86_400
ACCESS_HEADER = "x-tailgate-access"
LOOPBACK = frozenset({"127.0.0.1", "::1"})
VISITOR_COOKIE = re.compile(r"[A-Za-z0-9_-]{22,64}")
HOUR, DAY = 3_600.0, 86_400.0
# The most Gemini requests any of the 29 recorded real runs spent (the `meta.json` files under
# results/real-test/ hold them: 4 to 10, median 6), so a run is admitted only when that many are
# left to spend.
REAL_RUN_REQUESTS = 10
# Wrong access codes, per address and hour, before the address is told to stop guessing.
CODE_GUESSES_PER_HOUR = 10
# A memory search is a short sentence; anything longer is not a search.
MEMORY_QUERY_LENGTH = 200
# Addresses and visitors the in-memory counters remember: the least recently seen go first.
TRACKED_CLIENTS = 10_000

RunKind = Literal["real", "scripted"]
# What the ledger counts: runs of either kind, and the analyses of a visitor's own case.
LedgerKind = Literal["real", "scripted", "case", "case_real"]
# What an analysis may spend of the shared Gemini cap: its one request and at most one repair.
INTAKE_REQUESTS = 2

STATUS_CODES = {
    400: "bad_request",
    403: "forbidden",
    404: "not_found",
    409: "conflict",
    413: "body_too_large",
    422: "invalid_request",
    429: "rate_limited",
    503: "unavailable",
}
# Every specific code a refusal may carry, with its status. The interface words each of them
# (frontend/src/lib/errors.ts, and a test there fails for a code it has no words for).
REFUSAL_CODES = {
    "real_hourly_limit": 429,
    "real_daily_limit": 429,
    "scripted_hourly_limit": 429,
    "case_hourly_limit": 429,
    "case_daily_limit": 429,
    "too_many_attempts": 429,
    "memory_query_limit": 429,
    "forget_rate_limited": 429,
    "provider_paused": 429,
    "run_in_progress": 409,
    "not_a_visitor": 422,
    "real_budget_used": 503,
    "busy": 503,
    "provider_unconfigured": 503,
    "memory_unconfigured": 503,
    "benchmark_disabled": 403,
    "provider_disabled": 403,
    "not_your_run": 403,
    "case_gone": 410,
    "body_too_large": 413,
}


class Refusal(HTTPException):
    """An HTTP error with a stable `code` the interface words itself, and when to try again."""

    def __init__(
        self, status: int, code: str, detail: str, retry_after: float | None = None
    ) -> None:
        if REFUSAL_CODES.get(code) != status:
            raise ValueError(f"{code!r} is not a registered refusal code for status {status}")
        wait = None if retry_after is None else max(1, math.ceil(retry_after))
        headers = None if wait is None else {"Retry-After": str(wait)}
        super().__init__(status, detail, headers=headers)
        self.code = code
        self.retry_after = wait


def refusal_body(
    status: int, detail: object, code: str | None = None, retry_after: int | None = None
) -> dict[str, object]:
    """The one JSON shape of every error the API sends."""
    return {
        "detail": detail,
        "code": code or STATUS_CODES.get(status, f"http_{status}"),
        "retry_after": retry_after,
    }


def waiting(seconds: float) -> str:
    """A wait a person reads: 'about 12 minutes'."""
    seconds = max(1.0, seconds)
    if seconds < 90:
        return f"about {round(seconds)} seconds"
    minutes = seconds / 60
    if minutes < 90:
        return f"about {round(minutes)} minutes"
    return f"about {round(minutes / 60)} hours"


def fingerprint(salt: str, *parts: str) -> str:
    """A salted hash of a client identifier, short enough to read in a log and not reversible."""
    return hashlib.sha256(":".join((salt, *parts)).encode()).hexdigest()[:12]


def normalise_ip(value: str) -> str | None:
    """An address as one key. An IPv6 user owns a whole /64, so the key is the /64."""
    try:
        address = ipaddress.ip_address(value.strip())
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address):
        if address.ipv4_mapped:
            return str(address.ipv4_mapped)
        return str(ipaddress.ip_network(f"{address}/64", strict=False).network_address)
    return str(address)


def client_ip(request: Request) -> str:
    """The address the proxy saw. `X-Forwarded-For` is believed only from this machine's own proxy:
    nginx overwrites it, so its last value is the one it added; from anyone else it is ignored."""
    peer = request.client.host if request.client else ""
    if peer in LOOPBACK:
        forwarded = request.headers.get("x-forwarded-for", "")
        seen = normalise_ip(forwarded.split(",")[-1]) if forwarded else None
        if seen:
            return seen
    return normalise_ip(peer) or "unknown"


@dataclass(frozen=True)
class Client:
    ip: str
    visitor: str
    owner: bool
    # A cookie to send back: the request had none (or a malformed one).
    new_cookie: str = ""
    # Seconds until this address may present an access code again, when it has used its guesses:
    # nothing was compared, so it is not the owner whatever it sent.
    locked_for: float = 0.0


def visitor_key(cookie: str) -> str:
    """What is stored about a visitor: a hash of the cookie, never the cookie itself."""
    return hashlib.sha256(f"visitor:{cookie}".encode()).hexdigest()[:32]


def access_valid(configured: str, presented: str) -> bool:
    """Constant-time comparison; nothing is valid when the server has no code."""
    if not configured or not presented:
        return False
    return hmac.compare_digest(configured.encode(), presented.encode())


class Recent:
    """What each key did in the last `window` seconds, as `{what: when}`, in a table that cannot
    grow past `max_keys`: expired entries leave as they are met and from the oldest end, and when
    the table is full the key seen longest ago goes first. The caller holds the lock."""

    def __init__(self, window: float, max_keys: int) -> None:
        self.window = window
        self.max_keys = max_keys
        self.table: OrderedDict[str, dict[str, float]] = OrderedDict()

    def live(self, key: str, now: float) -> dict[str, float]:
        entries = self.table.get(key, {})
        for what in [what for what, when in entries.items() if when <= now - self.window]:
            del entries[what]
        if key in self.table and not entries:
            del self.table[key]
        return entries

    def add(self, key: str, what: str, now: float) -> None:
        self.table.setdefault(key, {}).setdefault(what, now)
        self.table.move_to_end(key)
        while len(self.table) > self.max_keys:
            self.table.popitem(last=False)
        while self.table:
            oldest = next(iter(self.table))
            if max(self.table[oldest].values()) > now - self.window:
                break
            del self.table[oldest]


class GuessLimiter:
    """Wrong access codes, counted per address in memory. An address that has used its guesses is
    refused before anything is compared, so nothing it sends can tell it whether a code was right,
    and the right code is accepted only within the budget. A guess is an entry in a bounded table,
    never a database row, so no flood of guesses can grow what is stored."""

    def __init__(
        self,
        limit: int = CODE_GUESSES_PER_HOUR,
        window: float = HOUR,
        max_addresses: int = TRACKED_CLIENTS,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.limit = limit
        self.clock = clock
        self.recent = Recent(window, max_addresses)
        self.lock = threading.Lock()
        self.count = 0

    def present(self, ip: str, valid: Callable[[], bool]) -> tuple[bool, float]:
        """Compare a presented code within the address's budget: `(True, 0)` when it is right,
        `(False, 0)` when it is wrong (and counted), `(False, seconds)` when the address is out of
        guesses and nothing was compared. Check, compare and count are one step under the lock."""
        with self.lock:
            now = self.clock()
            live = self.recent.live(ip, now)
            if len(live) >= self.limit:
                return False, min(live.values()) + self.recent.window - now
            if valid():
                return True, 0.0
            self.count += 1
            self.recent.add(ip, str(self.count), now)
            return False, 0.0


def identify(request: Request, access_code: str, guesses: GuessLimiter) -> Client:
    """Who is asking. A presented access code is compared only while the address has guesses."""
    cookie = request.cookies.get(COOKIE, "")
    minted = "" if VISITOR_COOKIE.fullmatch(cookie) else secrets.token_urlsafe(24)
    presented = request.headers.get(ACCESS_HEADER, "")
    ip = client_ip(request)
    owner, locked_for = (
        guesses.present(ip, lambda: access_valid(access_code, presented))
        if presented
        else (False, 0.0)
    )
    return Client(
        ip=ip,
        visitor=visitor_key(minted or cookie),
        owner=owner,
        new_cookie=minted,
        locked_for=locked_for,
    )


def normalise_query(text: str) -> str | None:
    """A memory search as one key: NFKC, lower case, one space between words. `None` when it is not
    plain text (a control character, a lone surrogate, a private-use character), is empty, or is
    longer than a search should be."""
    folded = " ".join(unicodedata.normalize("NFKC", text).casefold().split())
    if not folded or len(folded) > MEMORY_QUERY_LENGTH or not folded.isprintable():
        return None
    return folded


class QueryBudget:
    """How many different memory searches a client may make in an hour. Every search that is not
    the default one is a Hindsight recall somebody pays for, so a visitor gets a few and a network
    three times as many (as for runs); a search already made this hour is free (the cache answers
    it)."""

    def __init__(
        self,
        per_visitor: int,
        ip_factor: int,
        window: float = HOUR,
        max_clients: int = TRACKED_CLIENTS,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.limits = {"visitor": per_visitor, "ip": per_visitor * ip_factor}
        self.clock = clock
        self.recent = Recent(window, max_clients)
        self.lock = threading.Lock()

    def spend(self, client: Client, query: str) -> Refusal | None:
        """Count a search against the visitor and the network, or say when the next one is free."""
        keys = {"visitor": f"visitor:{client.visitor}", "ip": f"ip:{client.ip}"}
        with self.lock:
            now = self.clock()
            for scope, key in keys.items():
                live = self.recent.live(key, now)
                limit = self.limits[scope]
                if query in live or len(live) < limit:
                    continue
                wait = min(live.values()) + self.recent.window - now
                subject = "You have" if scope == "visitor" else "This network has"
                allowed = "this site allows" if scope == "visitor" else "one network may"
                return Refusal(
                    429,
                    "memory_query_limit",
                    f"{subject} tried {limit} different memory searches in the last hour, the most "
                    f"{allowed}. The next one opens in {waiting(wait)}. The Memory Vault shows the "
                    "whole bank without a search.",
                    wait,
                )
            for key in keys.values():
                self.recent.add(key, query, now)
        return None


class Ledger:
    """Who started which run, when. SQLite, so limits survive a restart and a deploy."""

    COLUMNS = {"visitor": "visitor", "ip": "ip"}

    def __init__(self, connect: Callable[[], sqlite3.Connection]) -> None:
        self.connect = connect
        with self.connect() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS admissions (id INTEGER PRIMARY KEY AUTOINCREMENT, "
                "at REAL NOT NULL, kind TEXT NOT NULL, visitor TEXT NOT NULL, ip TEXT NOT NULL, "
                "run_id TEXT)"
            )
            db.execute("CREATE INDEX IF NOT EXISTS admissions_at ON admissions(at)")
            db.execute("CREATE INDEX IF NOT EXISTS admissions_run ON admissions(run_id)")
            db.execute("CREATE INDEX IF NOT EXISTS admissions_visitor ON admissions(visitor)")

    def times(self, kind: str, who: str, value: str, since: float) -> list[float]:
        """When this client (a visitor key or an address) started runs of a kind, oldest first."""
        column = self.COLUMNS[who]
        with self.connect() as db:
            rows = db.execute(
                f"SELECT at FROM admissions WHERE kind = ? AND {column} = ? AND at > ? ORDER BY at",
                (kind, value, since),
            ).fetchall()
        return [row[0] for row in rows]

    def record(self, kind: str, client: Client, run_id: str | None, at: float) -> None:
        with self.connect() as db:
            db.execute(
                "INSERT INTO admissions(at, kind, visitor, ip, run_id) VALUES (?, ?, ?, ?, ?)",
                (at, kind, client.visitor, client.ip, run_id),
            )

    def owner_of(self, run_id: str) -> str | None:
        """The visitor key that started a run, if it was started through the public API."""
        with self.connect() as db:
            row = db.execute(
                "SELECT visitor FROM admissions WHERE run_id = ? ORDER BY id LIMIT 1", (run_id,)
            ).fetchone()
        return row[0] if row else None

    def forget_before(self, moment: float) -> int:
        with self.connect() as db:
            return db.execute("DELETE FROM admissions WHERE at < ?", (moment,)).rowcount

    def runs_of(self, visitor: str) -> list[str]:
        """The runs this visitor started through the public API (found by visitor key only)."""
        with self.connect() as db:
            rows = db.execute(
                "SELECT DISTINCT run_id FROM admissions WHERE visitor = ? AND run_id IS NOT NULL",
                (visitor,),
            ).fetchall()
        return [row[0] for row in rows]

    def unlink_runs(self, visitor: str, run_ids: list[str]) -> int:
        """Cut the link from this visitor's counters to these runs, which were deleted. The counters
        stay: they keep the limits honest. They no longer say which run they were. A run that was
        not deleted (one that started while the others were being deleted) keeps its link, so that
        asking again finds it."""
        cut = 0
        with self.connect() as db:
            for start in range(0, len(run_ids), 500):
                chunk = run_ids[start : start + 500]
                marks = ",".join("?" * len(chunk))
                cut += db.execute(
                    "UPDATE admissions SET run_id = NULL "
                    f"WHERE visitor = ? AND run_id IN ({marks})",
                    [visitor, *chunk],
                ).rowcount
        return cut


@dataclass(frozen=True)
class Rule:
    scope: Literal["visitor", "ip"]
    kind: LedgerKind
    limit: int
    window: float
    code: str
    noun: str


Budget = Callable[[int], tuple[int, float]]


class Gate:
    """Admission: per-client rates, the shared request budget and the queue, decided in one place.

    `budget(need)` answers `(requests left, seconds until `need` are left)` for the shared
    real-model cap. The lock makes "check, then count" one step, so two requests cannot both take
    the last slot."""

    def __init__(
        self,
        *,
        ledger: Ledger,
        real_per_hour: int,
        real_per_day: int,
        scripted_per_hour: int,
        ip_factor: int,
        real_running: int,
        real_waiting: int,
        scripted_queue: int,
        reserve: int,
        budget: Budget | None,
        case_per_hour: int = 10,
        case_running: int = 4,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.ledger = ledger
        self.clock = clock
        self.reserve = reserve
        self.budget = budget
        self.lock = threading.Lock()
        self.queue_limit = {"real": real_running + real_waiting, "scripted": scripted_queue}
        self.in_flight: dict[str, int] = {"real": 0, "scripted": 0}
        # Analyses of a visitor's own case being read at this moment, and how many may be.
        self.reading = 0
        self.reading_limit = case_running
        self.rules: list[Rule] = []
        for scope, factor in (("visitor", 1), ("ip", ip_factor)):
            self.rules += [
                Rule(
                    scope,
                    "real",
                    real_per_hour * factor,
                    HOUR,
                    "real_hourly_limit",
                    "real-model runs in the last hour",
                ),
                Rule(
                    scope,
                    "real",
                    real_per_day * factor,
                    DAY,
                    "real_daily_limit",
                    "real-model runs in the last 24 hours",
                ),
                Rule(
                    scope,
                    "scripted",
                    scripted_per_hour * factor,
                    HOUR,
                    "scripted_hourly_limit",
                    "scripted runs in the last hour",
                ),
                Rule(
                    scope,
                    "case",
                    case_per_hour * factor,
                    HOUR,
                    "case_hourly_limit",
                    "case analyses in the last hour",
                ),
                # A reading by a real model spends the shared cap, so it has a day's limit of its
                # own, the same as the runs of a real model: one reading for each run a visitor may
                # start. The scripted analyst spends nothing and has only the hourly limit.
                Rule(
                    scope,
                    "case_real",
                    real_per_day * factor,
                    DAY,
                    "case_daily_limit",
                    "real-model case analyses in the last 24 hours",
                ),
            ]

    def over_rate(self, client: Client, kind: LedgerKind, runs: int, now: float) -> Refusal | None:
        for rule in (r for r in self.rules if r.kind == kind):
            who = client.visitor if rule.scope == "visitor" else client.ip
            times = self.ledger.times(kind, rule.scope, who, now - rule.window)
            if len(times) + runs <= rule.limit:
                continue
            # This many of the oldest runs must age out before `runs` more fit in the window.
            index = len(times) + runs - rule.limit - 1
            wait = times[index] + rule.window - now if 0 <= index < len(times) else rule.window
            used = min(len(times), rule.limit)
            subject = "You have" if rule.scope == "visitor" else "This network has"
            allowed = "this site allows" if rule.scope == "visitor" else "one network may"
            tail = {
                "real": " The scripted agents and the recorded demo are still open.",
                "case_real": " The scripted analyst, which needs no model, is still open.",
            }.get(kind, "")
            return Refusal(
                429,
                rule.code,
                f"{subject} started {used} {rule.noun}, the most {allowed}. "
                f"The next slot opens in {waiting(wait)}.{tail}",
                wait,
            )
        return None

    @staticmethod
    def budget_used(wait: float) -> Refusal:
        return Refusal(
            503,
            "real_budget_used",
            "The shared real-model budget is used up for now. It frees up again in "
            f"{waiting(wait)}. The recording of a real run is available meanwhile.",
            wait,
        )

    def over_budget(self, client: Client, runs: int) -> Refusal | None:
        if self.budget is None:
            return None
        # The owner may spend into the reserve, down to a single request per run. For anybody else
        # a run that was admitted but has not spent its requests yet still counts at full price, and
        # so does an analysis being read: without that, a burst admitted while the window looks
        # full would spend the reserve.
        if client.owner:
            need = runs
        else:
            need = (
                (self.in_flight["real"] + runs) * REAL_RUN_REQUESTS
                + self.reading * INTAKE_REQUESTS
                + self.reserve
            )
        remaining, wait = self.budget(need)
        if remaining >= need:
            return None
        return self.budget_used(wait)

    def over_intake_budget(self, client: Client) -> Refusal | None:
        """The same rule for one analysis by a real model: admitted runs and analyses still going
        count at their full price, and only the owner may spend into the reserve."""
        if self.budget is None:
            return None
        need = INTAKE_REQUESTS
        if not client.owner:
            need = (
                self.in_flight["real"] * REAL_RUN_REQUESTS
                + (self.reading + 1) * INTAKE_REQUESTS
                + self.reserve
            )
        remaining, wait = self.budget(need)
        return None if remaining >= need else self.budget_used(wait)

    def make_room(self, kind: RunKind, runs: int) -> None:
        """Take `runs` places in the queue, or say that it is full. The caller holds the lock."""
        if self.in_flight[kind] + runs > self.queue_limit[kind]:
            hint = ", or use the scripted agents" if kind == "real" else ""
            raise Refusal(
                503, "busy", f"The queue for runs is full. Try again in a minute{hint}.", 30
            )
        self.in_flight[kind] += runs

    def admit(self, client: Client, kind: RunKind, run_ids: list[str]) -> None:
        """Count these runs against the client and the queue, or raise why not."""
        runs = len(run_ids)
        with self.lock:
            now = self.clock()
            if not client.owner and (refusal := self.over_rate(client, kind, runs, now)):
                raise refusal
            if kind == "real" and (refusal := self.over_budget(client, runs)):
                raise refusal
            self.make_room(kind, runs)
            for run_id in run_ids:
                self.ledger.record(kind, client, run_id, now)

    def admit_analysis(self, client: Client, kind: RunKind) -> None:
        """Count one analysis of a visitor's own case (its own hourly limit, a place among the
        analyses being read, and for a real model its own daily limit and the shared budget), or
        raise why not. The caller gives the place back with `release_analysis()` when the analysis
        is over."""
        with self.lock:
            now = self.clock()
            if not client.owner:
                if refusal := self.over_rate(client, "case", 1, now):
                    raise refusal
                if kind == "real" and (refusal := self.over_rate(client, "case_real", 1, now)):
                    raise refusal
            if kind == "real" and (refusal := self.over_intake_budget(client)):
                raise refusal
            if self.reading + 1 > self.reading_limit:
                raise Refusal(
                    503, "busy", "Many cases are being read right now. Try again in a minute.", 30
                )
            self.reading += 1
            self.ledger.record("case", client, None, now)
            if kind == "real":
                self.ledger.record("case_real", client, None, now)

    def release_analysis(self) -> None:
        with self.lock:
            self.reading = max(0, self.reading - 1)

    def take_slot(self, client: Client, kind: RunKind) -> None:
        """A resumed run is not a new run (the limits count it once), but it queues, and a real one
        spends requests again, so it needs the shared budget like any other."""
        with self.lock:
            if kind == "real" and not client.owner and (refusal := self.over_budget(client, 1)):
                raise refusal
            self.make_room(kind, 1)

    def release(self, kind: str) -> None:
        with self.lock:
            self.in_flight[kind] = max(0, self.in_flight[kind] - 1)

    def usage(self, client: Client) -> dict[str, dict[str, int | None]]:
        """What a visitor has left: runs per window, and seconds until a slot opens when none do.
        For `case`, the hour is every analysis and the day is the analyses by a real model."""
        now = self.clock()
        report: dict[str, dict[str, int | None]] = {"real": {}, "scripted": {}, "case": {}}
        for rule in (r for r in self.rules if r.scope == "visitor"):
            times = self.ledger.times(rule.kind, "visitor", client.visitor, now - rule.window)
            window = "hour" if rule.window == HOUR else "day"
            full = len(times) >= rule.limit
            counted = report["case" if rule.kind == "case_real" else rule.kind]
            counted[f"{window}_left"] = max(0, rule.limit - len(times))
            counted[f"{window}_next"] = (
                math.ceil(times[len(times) - rule.limit] + rule.window - now)
                if full and rule.limit > 0
                else None
            )
        return report


class TTLCache:
    """Reuse a successful answer for `seconds`, for at most `max_entries` keys (the one used longest
    ago goes first). One computation per key at a time, so a crowd asking for the same slow thing at
    the same moment costs one call, not a hundred. Answers that have expired and the locks of keys
    nobody is waiting on are dropped as the cache is used, so it cannot grow."""

    def __init__(
        self,
        seconds: float,
        max_entries: int = 64,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.seconds = seconds
        self.max_entries = max_entries
        self.clock = clock
        self.entries: OrderedDict[Any, tuple[float, Any]] = OrderedDict()
        self.guard = threading.Lock()
        self.flights: dict[Any, list[Any]] = {}

    def fresh(self, key: Any) -> tuple[float, Any] | None:
        """A live answer for the key, expired ones dropped. The caller holds the guard."""
        now = self.clock()
        for stale in [k for k, (at, _) in self.entries.items() if now - at >= self.seconds]:
            del self.entries[stale]
        found = self.entries.get(key)
        if found:
            self.entries.move_to_end(key)
        return found

    def get(self, key: Any, compute: Callable[[], Any]) -> Any:
        if self.seconds <= 0:
            return compute()
        with self.guard:
            if found := self.fresh(key):
                return found[1]
            flight = self.flights.setdefault(key, [threading.Lock(), 0])
            flight[1] += 1
        try:
            with flight[0]:
                with self.guard:
                    found = self.fresh(key)
                if found:
                    return found[1]
                value = compute()
                with self.guard:
                    self.entries[key] = (self.clock(), value)
                    while len(self.entries) > self.max_entries:
                        self.entries.popitem(last=False)
                return value
        finally:
            with self.guard:
                flight[1] -= 1
                if flight[1] == 0:
                    del self.flights[key]

    def clear(self) -> None:
        """Drop every answer kept, so the next ask is computed again. A computation already under
        way still finishes and keeps its answer."""
        with self.guard:
            self.entries.clear()


class BodyLimit:
    """Refuse a request body over `limit` bytes before the app reads it (413, the stable JSON).

    A declared length is checked at once; a body that is streamed without one is cut off as soon
    as it passes the limit."""

    def __init__(self, app: ASGIApp, limit: int) -> None:
        self.app = app
        self.limit = limit

    def too_large(self) -> Refusal:
        return Refusal(
            413,
            "body_too_large",
            f"That request is larger than {max(1, self.limit // 1024)} KB. Shorten the text.",
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] not in {"POST", "PUT", "PATCH"}:
            await self.app(scope, receive, send)
            return
        declared = dict(scope["headers"]).get(b"content-length", b"")
        if declared.isdigit() and int(declared) > self.limit:
            await self.refuse(send)
            return
        received = 0
        started = False

        async def counted() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.limit:
                    raise self.too_large()
            return message

        async def watched(message: Message) -> None:
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, counted, watched)
        except Refusal as exc:
            if exc.code != "body_too_large" or started:
                raise
            await self.refuse(send)

    async def refuse(self, send: Send) -> None:
        refusal = self.too_large()
        body = json.dumps(
            refusal_body(413, refusal.detail, refusal.code, refusal.retry_after)
        ).encode()
        await send(
            {
                "type": "http.response.start",
                "status": 413,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"content-length", str(len(body)).encode()),
                    (b"connection", b"close"),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body})
