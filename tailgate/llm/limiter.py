"""Client-side limits for a provider that reports none (Gemini).

Google's OpenAI-compatible endpoint answers without rate-limit headers, and whether billing is
attached to a key cannot be known from here. So the app counts the requests it sends and never
sends one that would pass `rpm` in any minute or `daily_cap` in any 24 hours. The contract is the
Groq pacer's: a short wait is slept through and reported, a long one (the daily cap) raises
`QuotaExhausted` so that an interactive run pauses, resumably, instead of sleeping for hours.

The counts live in a small JSON file, guarded by a file lock, so the API, a story recording and a
second backend all spend from one budget. Every request is also appended to a ledger beside it
with its model, status and latency, never a body or a key.
"""

import json
import os
import threading
import time
from collections.abc import Callable, Iterator, Mapping
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from tailgate.llm.base import QuotaExhausted
from tailgate.llm.pacer import describe_wait, parse_duration

try:
    import fcntl
except ImportError:  # not POSIX: the in-process lock still holds
    fcntl = None  # type: ignore[assignment]

DAY_SECONDS = 86_400.0
MINUTE_SECONDS = 60.0
MAX_SLEEP_SECONDS = 300.0
# A model the key cannot use is remembered for a day, then tried again.
UNUSABLE_SECONDS = DAY_SECONDS


@dataclass
class Usage:
    sent: list[float] = field(default_factory=list)
    total: int = 0
    blocked_until: float = 0.0
    unusable: dict[str, float] = field(default_factory=dict)


class RequestLimiter:
    def __init__(
        self,
        *,
        rpm: int = 20,
        daily_cap: int = 400,
        max_wait: float | None = None,
        state_path: Path | None = None,
        clock: Callable[[], float] = time.time,
        sleep: Callable[[float], None] = time.sleep,
        announce: Callable[[str], None] | None = None,
        label: str = "Gemini",
    ) -> None:
        self.rpm = rpm
        self.daily_cap = daily_cap
        self.max_wait = max_wait
        self.state_path = state_path
        self.clock = clock
        self.sleep = sleep
        self.announce = announce
        self.label = label
        self.usage = Usage()
        self.waited = 0.0
        self.requests = 0
        self.incidents: dict[str, int] = {}
        self.lock = threading.Lock()
        self.tally = threading.Lock()

    def incident(self, kind: str) -> None:
        """Count provider trouble (rate_limited, server_error, network_error) for the record."""
        with self.tally:
            self.incidents[kind] = self.incidents.get(kind, 0) + 1

    @property
    def unusable(self) -> set[str]:
        with self.exclusive():
            now = self.clock()
            return {
                name
                for name, since in self.usage.unusable.items()
                if now - since < UNUSABLE_SECONDS
            }

    def mark_unusable(self, model: str) -> None:
        with self.exclusive():
            self.usage.unusable[model] = self.clock()
            self.save()

    def block(self, seconds: float) -> None:
        """The provider asked for a pause (or a wall): nothing is sent before it has passed."""
        with self.exclusive():
            self.usage.blocked_until = max(self.usage.blocked_until, self.clock() + seconds)
            self.save()

    def observe(
        self, headers: Mapping[str, str], *, status: int, default_delay: float = 60.0
    ) -> None:
        """The pacer's hook. Google sends no limit headers, so only a rate-limited answer counts."""
        if status == 429:
            self.block(parse_duration(headers.get("retry-after")) or default_delay)

    def window(self, now: float) -> list[float]:
        return [sent for sent in self.usage.sent if sent > now - DAY_SECONDS]

    def wait_needed(self, now: float) -> tuple[float, str]:
        """How long until a request fits both limits, and which limit is the reason."""
        wait, cause = max(0.0, self.usage.blocked_until - now), "asked to pause by the provider"
        recent = self.window(now)
        if len(recent) >= self.daily_cap:
            until = recent[len(recent) - self.daily_cap] + DAY_SECONDS - now
            if until > wait:
                wait, cause = until, f"daily cap of {self.daily_cap} requests"
        lately = [sent for sent in recent if sent > now - MINUTE_SECONDS]
        if len(lately) >= self.rpm:
            until = lately[len(lately) - self.rpm] + MINUTE_SECONDS - now
            if until > wait:
                wait, cause = until, f"{self.rpm} requests per minute"
        return wait, cause

    def snapshot(self) -> dict[str, float | None]:
        """What this app has spent against its own caps. Always known: the caps are ours."""
        with self.exclusive():
            now = self.clock()
            used = len(self.window(now))
            return {
                "limit": self.daily_cap,
                "used": used,
                "remaining": max(0, self.daily_cap - used),
                "per_minute": self.rpm,
                "tokens_per_minute": None,
                "wait_seconds": round(self.wait_needed(now)[0]),
                "as_of": now,
            }

    def pending_wait(self, tokens: int = 1) -> float:
        """How long the next request would have to wait right now."""
        with self.exclusive():
            return self.wait_needed(self.clock())[0]

    def room(self, need: int) -> tuple[int, float]:
        """How many requests the daily cap has left, and how long until `need` of them are free.

        A cap smaller than `need` can never have the room: that waits a whole window."""
        with self.exclusive():
            now = self.clock()
            recent = sorted(self.window(now))
            left = max(0, self.daily_cap - len(recent))
            if left >= need:
                return left, 0.0
            if need > self.daily_cap:
                return left, DAY_SECONDS
            return left, max(0.0, recent[need - left - 1] + DAY_SECONDS - now)

    def acquire(self, tokens: int, on_wait: Callable[[float], None] | None = None) -> None:
        """Block until a request fits both limits, then count it. `tokens` is not limited."""
        while True:
            with self.exclusive():
                now = self.clock()
                wait, cause = self.wait_needed(now)
                if wait <= 0:
                    self.take(now)
                    return
                used = len(self.window(now))
            if self.max_wait is not None and wait > self.max_wait:
                raise QuotaExhausted(
                    f"{self.label} request limit reached ({cause}); about "
                    f"{describe_wait(wait)} until the next request is possible",
                    wait_seconds=wait,
                )
            chunk = min(wait, MAX_SLEEP_SECONDS)
            if on_wait:
                on_wait(wait)
            if self.announce:
                self.announce(
                    f"waiting {describe_wait(wait)} for the {self.label} request limit "
                    f"({cause}; {used} of {self.daily_cap} daily requests used)"
                )
            self.sleep(chunk)
            self.waited += chunk

    def take(self, now: float) -> None:
        self.requests += 1
        self.usage.total += 1
        self.usage.sent = [*self.window(now), now]
        self.save()

    def log(self, model: str, outcome: int | str, seconds: float) -> None:
        """Append one finished request to the ledger: status (or error type) and latency.

        The process id tells apart the requests of two backends that share this ledger.
        """
        if self.ledger_path is None:
            return
        now = self.clock()
        line = {
            "at": datetime.fromtimestamp(now, UTC).isoformat(timespec="milliseconds"),
            "model": model,
            "outcome": outcome,
            "seconds": round(seconds, 3),
            "pid": os.getpid(),
        }
        self.ledger_path.parent.mkdir(parents=True, exist_ok=True)
        with self.ledger_path.open("a") as ledger:
            ledger.write(json.dumps(line) + "\n")

    @property
    def ledger_path(self) -> Path | None:
        return None if self.state_path is None else self.state_path.with_suffix(".jsonl")

    @contextmanager
    def exclusive(self) -> Iterator[None]:
        """One thread and one process at a time may read, change and write the counts.

        It starts from the file, which holds what every process on this machine has spent.
        Not re-entrant: a second flock on a new file descriptor of this process would wait forever.
        """
        with self.lock:
            if self.state_path is None or fcntl is None:
                self.load()
                yield
                return
            self.state_path.parent.mkdir(parents=True, exist_ok=True)
            with self.state_path.with_suffix(".lock").open("a") as guard:
                fcntl.flock(guard, fcntl.LOCK_EX)
                try:
                    self.load()
                    yield
                finally:
                    fcntl.flock(guard, fcntl.LOCK_UN)

    def load(self) -> None:
        if self.state_path is None or not self.state_path.is_file():
            return
        try:
            stored = json.loads(self.state_path.read_text())
            self.usage = Usage(
                sent=[float(sent) for sent in stored.get("sent", [])],
                total=int(stored.get("total", 0)),
                blocked_until=float(stored.get("blocked_until", 0.0)),
                unusable={str(k): float(v) for k, v in stored.get("unusable", {}).items()},
            )
        except (OSError, ValueError, TypeError, AttributeError):
            return

    def save(self) -> None:
        if self.state_path is None:
            return
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        scratch = self.state_path.with_suffix(f".{os.getpid()}.tmp")
        scratch.write_text(json.dumps(asdict(self.usage)))
        scratch.replace(self.state_path)
