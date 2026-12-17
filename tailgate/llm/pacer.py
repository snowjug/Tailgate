"""Client-side pacing for a rate-limited provider (Groq's free tier).

The provider reports its limits in `x-ratelimit-*` headers: requests per day (RPD) and tokens per
minute (TPM). The pacer never sends a request the last observation says would exceed either
budget, keeps `reserve` requests unused, and sleeps until quota refills. A rate-limit wait is
normal operation, not a failure. State is shared through a small JSON file so a restarted
benchmark and the live demo respect each other's usage.
"""

import json
import os
import re
import threading
import time
from collections.abc import Callable, Mapping
from dataclasses import asdict, dataclass, field
from pathlib import Path

from tailgate.llm.base import ProviderError, QuotaExhausted

DAY_SECONDS = 86_400.0
MAX_SLEEP_SECONDS = 300.0
_DURATION = re.compile(r"(\d+(?:\.\d+)?)(ms|h|m|s)")
_UNITS = {"h": 3600.0, "m": 60.0, "s": 1.0, "ms": 0.001}


def parse_duration(value: str | None) -> float | None:
    """Parse '14m24s', '7.66s', '350ms' or plain seconds; anything else is None."""
    if not value:
        return None
    text = value.strip()
    try:
        return float(text)
    except ValueError:
        pass
    parts = _DURATION.findall(text)
    if not parts or "".join(number + unit for number, unit in parts) != text:
        return None
    return sum(float(number) * _UNITS[unit] for number, unit in parts)


def _number(value: str | None) -> float | None:
    try:
        return float(value) if value is not None else None
    except ValueError:
        return None


def describe_wait(seconds: float) -> str:
    minutes, rest = divmod(round(seconds), 60)
    hours, minutes = divmod(minutes, 60)
    return (f"{hours}h" if hours else "") + (f"{minutes}m" if minutes or hours else "") + f"{rest}s"


@dataclass
class Quota:
    """The provider's last word on its limits, stamped with wall-clock time."""

    limit_requests: float | None = None
    remaining_requests: float | None = None
    limit_tokens: float | None = None
    remaining_tokens: float | None = None
    tokens_reset_at: float = 0.0
    blocked_until: float = 0.0
    observed_at: float = 0.0
    unusable: list[str] = field(default_factory=list)


class Pacer:
    def __init__(
        self,
        *,
        reserve: int = 0,
        max_wait: float | None = None,
        state_path: Path | None = None,
        clock: Callable[[], float] = time.time,
        sleep: Callable[[float], None] = time.sleep,
        announce: Callable[[str], None] | None = None,
    ) -> None:
        self.reserve = reserve
        self.max_wait = max_wait
        self.state_path = state_path
        self.clock = clock
        self.sleep = sleep
        self.announce = announce
        self.quota = Quota()
        self.waited = 0.0
        self.requests = 0
        self.incidents: dict[str, int] = {}
        self.lock = threading.Lock()
        self.load()

    def incident(self, kind: str) -> None:
        """Count provider trouble (rate_limited, server_error, network_error) for the record."""
        with self.lock:
            self.incidents[kind] = self.incidents.get(kind, 0) + 1

    @property
    def unusable(self) -> set[str]:
        return set(self.quota.unusable)

    def mark_unusable(self, model: str) -> None:
        with self.lock:
            if model not in self.quota.unusable:
                self.quota.unusable.append(model)
            self.save()

    def snapshot(self) -> dict[str, float | None] | None:
        """The estimated daily budget right now, or None before the first response."""
        with self.lock:
            now = self.clock()
            remaining = self.effective_requests(now)
            if remaining is None or self.quota.limit_requests is None:
                return None
            return {
                "limit": self.quota.limit_requests,
                "remaining": int(remaining),
                "tokens_per_minute": self.quota.limit_tokens,
                "as_of": self.quota.observed_at,
            }

    def effective_requests(self, now: float) -> float | None:
        quota = self.quota
        if quota.limit_requests is None or quota.remaining_requests is None:
            return None
        refill = max(0.0, now - quota.observed_at) * quota.limit_requests / DAY_SECONDS
        return min(quota.limit_requests, quota.remaining_requests + refill)

    def wait_needed(self, tokens: int, now: float) -> float:
        quota = self.quota
        wait = max(0.0, quota.blocked_until - now)
        effective = self.effective_requests(now)
        if effective is not None and quota.limit_requests:
            shortfall = self.reserve + 1 - effective
            if shortfall > 0:
                wait = max(wait, shortfall * DAY_SECONDS / quota.limit_requests)
        if quota.limit_tokens is not None:
            if tokens > quota.limit_tokens:
                raise ProviderError("request is larger than the per-minute token budget")
            window_open = now >= quota.tokens_reset_at or quota.remaining_tokens is None
            available = quota.limit_tokens if window_open else quota.remaining_tokens
            if available is not None and tokens > available:
                wait = max(wait, quota.tokens_reset_at - now)
        return wait

    def pending_wait(self, tokens: int = 1) -> float:
        """How long the next request of about `tokens` would have to wait right now."""
        with self.lock:
            self.merge_shared()
            return self.wait_needed(tokens, self.clock())

    def acquire(self, tokens: int, on_wait: Callable[[float], None] | None = None) -> None:
        """Block until a request of about `tokens` fits inside both budgets.

        `on_wait` is told, before every sleep, how long this caller still has to wait.
        """
        while True:
            with self.lock:
                self.merge_shared()
                now = self.clock()
                wait = self.wait_needed(tokens, now)
                if wait <= 0:
                    self.take(tokens, now)
                    return
            if self.max_wait is not None and wait > self.max_wait:
                raise QuotaExhausted(
                    f"Groq free-tier quota is used up; about {describe_wait(wait)} until the "
                    "next request is possible",
                    wait_seconds=wait,
                )
            chunk = min(wait, MAX_SLEEP_SECONDS)
            if on_wait:
                on_wait(wait)
            if self.announce:
                remaining = self.snapshot()
                left = f"{remaining['remaining']} of {remaining['limit']:.0f}" if remaining else "?"
                self.announce(
                    f"waiting {describe_wait(wait)} for Groq quota "
                    f"({left} daily requests left, {self.reserve} kept in reserve)"
                )
            self.sleep(chunk)
            self.waited += chunk

    def take(self, tokens: int, now: float) -> None:
        self.requests += 1
        quota = self.quota
        effective = self.effective_requests(now)
        if effective is not None:
            quota.remaining_requests, quota.observed_at = effective - 1, now
        if quota.remaining_tokens is not None and now < quota.tokens_reset_at:
            quota.remaining_tokens -= tokens

    def observe(
        self, headers: Mapping[str, str], *, status: int, default_delay: float = 60.0
    ) -> None:
        """Adopt the provider's own numbers from a response, including rate-limited ones."""
        with self.lock:
            now = self.clock()
            quota = self.quota
            if (limit := _number(headers.get("x-ratelimit-limit-requests"))) is not None:
                quota.limit_requests = limit
            if (left := _number(headers.get("x-ratelimit-remaining-requests"))) is not None:
                quota.remaining_requests, quota.observed_at = left, now
            if (limit := _number(headers.get("x-ratelimit-limit-tokens"))) is not None:
                quota.limit_tokens = limit
            if (left := _number(headers.get("x-ratelimit-remaining-tokens"))) is not None:
                reset = parse_duration(headers.get("x-ratelimit-reset-tokens")) or 60.0
                quota.remaining_tokens, quota.tokens_reset_at = left, now + reset
            if status == 429:
                delay = parse_duration(headers.get("retry-after"))
                if delay is None:
                    delay = parse_duration(headers.get("x-ratelimit-reset-requests"))
                quota.blocked_until = max(quota.blocked_until, now + (delay or default_delay))
            self.save()

    def merge_shared(self) -> None:
        """Adopt a newer observation written by another process using the same key."""
        shared = self.read()
        if shared is None:
            return
        quota = self.quota
        quota.unusable = sorted(set(quota.unusable) | set(shared.unusable))
        quota.blocked_until = max(quota.blocked_until, shared.blocked_until)
        if shared.observed_at > quota.observed_at:
            for name in (
                "limit_requests",
                "remaining_requests",
                "limit_tokens",
                "remaining_tokens",
                "tokens_reset_at",
                "observed_at",
            ):
                setattr(quota, name, getattr(shared, name))

    def read(self) -> Quota | None:
        if self.state_path is None or not self.state_path.is_file():
            return None
        try:
            return Quota(**json.loads(self.state_path.read_text()))
        except (OSError, ValueError, TypeError):
            return None

    def load(self) -> None:
        if (shared := self.read()) is not None:
            self.quota = shared

    def save(self) -> None:
        if self.state_path is None:
            return
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        scratch = self.state_path.with_suffix(f".{os.getpid()}.tmp")
        scratch.write_text(json.dumps(asdict(self.quota)))
        scratch.replace(self.state_path)
