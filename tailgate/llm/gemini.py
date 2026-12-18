"""Google Gemini through its OpenAI-compatible endpoint.

Each choice below was measured against the real endpoint (see docs/REAL_TEST.md):

* Two system messages: only one reaches the model (the prompt-token count drops by exactly the
  size of the other and the model answers in the wrong schema), so they are merged into one.
* `seed` is refused (HTTP 400, unknown field), so it is never sent. `reasoning_effort` is
  accepted but did not cut latency on the flash-lite models, which do not think by default, so
  it is not sent either.
* Errors come back wrapped in a JSON array, and carry a `status` such as UNAVAILABLE (503 "high
  demand"), NOT_FOUND (a retired or unknown model) or INVALID_ARGUMENT (also an invalid key).
* No rate-limit headers are sent: the app limits itself (tailgate/llm/limiter.py).
"""

import json
import re
import time
from collections.abc import Callable
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx

from tailgate.config import Settings
from tailgate.llm.base import CredentialsRejected, Message, ProviderError
from tailgate.llm.compat import OpenAICompatLLM, compact
from tailgate.llm.limiter import RequestLimiter

BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
# Measured 2026-12-17 on the flash-lite models, in the probes before the real-test sessions (27
# requests that were not deliberate errors; docs/REAL_TEST.md and results/real-test/ledger.jsonl):
# 20 were answered, in 0.9 to 9.6 s except one that took 51 s, two sat until a 60 s read timeout,
# and five were 503 "high demand". So a request gets 30 s, and a model that fails twice hands over
# to the next one: "high demand" is per model, and a stall costs a whole timeout.
TIMEOUT_SECONDS = 30
MAX_ATTEMPTS = 2
MAX_COMPLETION_TOKENS = 2048
# Google resets daily quotas at midnight Pacific time.
QUOTA_ZONE = "America/Los_Angeles"
ENUMERATION = re.compile(r"[A-Z][A-Z_]{2,39}")


def error_of(response: httpx.Response) -> dict[str, object]:
    """The `error` object of an answer: Google wraps it in a one-element array on this endpoint."""
    try:
        body = response.json()
    except ValueError:
        return {}
    if isinstance(body, list) and body:
        body = body[0]
    error = body.get("error") if isinstance(body, dict) else None
    return error if isinstance(error, dict) else {}


def status_name(error: dict[str, object]) -> str:
    """The error's status enumeration (UNAVAILABLE, ...); anything else is not safe to repeat."""
    value = error.get("status")
    return value if isinstance(value, str) and ENUMERATION.fullmatch(value) else ""


def details_of(error: dict[str, object], kind: str) -> list[dict[str, object]]:
    details = error.get("details")
    return [
        item
        for item in (details if isinstance(details, list) else [])
        if isinstance(item, dict) and str(item.get("@type", "")).endswith(kind)
    ]


def retry_delay(error: dict[str, object]) -> float | None:
    """Seconds Google asks to wait (`RetryInfo.retryDelay`, such as "34s"), if it says."""
    for info in details_of(error, "RetryInfo"):
        text = str(info.get("retryDelay", "")).strip()
        match = re.fullmatch(r"(\d+(?:\.\d+)?)s", text)
        if match:
            return float(match.group(1))
    return None


def daily_quota_hit(error: dict[str, object]) -> bool:
    """Is a 429 about a per-day quota (which no short wait cures) rather than a per-minute one?"""
    for failure in details_of(error, "QuotaFailure"):
        violations = failure.get("violations")
        for violation in violations if isinstance(violations, list) else []:
            if (
                isinstance(violation, dict)
                and "perday" in str(violation.get("quotaId", "")).lower()
            ):
                return True
    return "per day" in str(error.get("message", "")).lower()


def key_rejected(response: httpx.Response) -> bool:
    """HTTP 401 and 403, and the 400 this endpoint answers for an API key that is not valid."""
    if response.status_code in {401, 403}:
        return True
    error = error_of(response)
    return (
        response.status_code == 400
        and status_name(error) == "INVALID_ARGUMENT"
        and "api key" in str(error.get("message", "")).lower()
    )


def seconds_until_reset(now: float) -> float:
    """Seconds from `now` to the next midnight Pacific time, when daily quotas refill (min. 60)."""
    try:
        zone = ZoneInfo(QUOTA_ZONE)
    except ZoneInfoNotFoundError:
        return 3600.0
    local = datetime.fromtimestamp(now, zone)
    midnight = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return max(60.0, (midnight - local).total_seconds())


def single_system_message(messages: list[Message]) -> list[Message]:
    """All system text in one message at the front: the endpoint reads only one of them."""
    system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
    rest = [m for m in messages if m["role"] != "system"]
    return [{"role": "system", "content": system}, *rest] if system else rest


class GeminiLLM(OpenAICompatLLM):
    source = "gemini"
    max_attempts = MAX_ATTEMPTS
    max_completion_tokens = MAX_COMPLETION_TOKENS
    timeout = TIMEOUT_SECONDS

    def __init__(
        self,
        settings: Settings,
        *,
        models: list[str] | None = None,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.time,
        temperature: float = 0,
        pacer: RequestLimiter | None = None,
        client: httpx.Client | None = None,
        max_attempts: int | None = None,
    ) -> None:
        if not settings.gemini_api_key.get_secret_value():
            raise ValueError("GEMINI_API_KEY is required for real model runs")
        self.settings = settings
        if max_attempts is not None:
            self.max_attempts = max_attempts
        # With no shared limiter given, it still spends from the budget of every process here.
        self.limiter = pacer or RequestLimiter(
            rpm=settings.gemini_rpm,
            daily_cap=settings.gemini_daily_cap,
            state_path=settings.gemini_state_path,
            clock=clock,
            sleep=sleep,
        )
        super().__init__(
            base_url=BASE_URL,
            api_key=settings.gemini_api_key.get_secret_value(),
            chain=settings.gemini_chain if models is None else models,
            pacer=self.limiter,
            temperature=temperature,
            sleep=sleep,
            clock=clock,
            client=client,
            transport=transport,
        )

    def derive(self, models: list[str]) -> "GeminiLLM":
        return GeminiLLM(
            self.settings,
            models=models,
            sleep=self.sleep,
            clock=self.clock,
            temperature=self.temperature,
            pacer=self.limiter,
            client=self.client,
            max_attempts=self.max_attempts,
        )

    def request_body(
        self, messages: list[Message], json_schema: dict[str, object] | None
    ) -> dict[str, object]:
        instruction: list[Message] = (
            [
                {
                    "role": "system",
                    "content": "JSON schema: "
                    + json.dumps(compact(json_schema), separators=(",", ":")),
                }
            ]
            if json_schema
            else []
        )
        return {
            "model": self.model,
            "messages": single_system_message(instruction + messages),
            "temperature": self.temperature,
            "max_completion_tokens": self.max_completion_tokens,
            "response_format": {"type": "json_object"},
        }

    def unavailable(self, response: httpx.Response) -> bool:
        return response.status_code == 404

    def rate_limited(self, response: httpx.Response) -> None:
        error = error_of(response)
        if daily_quota_hit(error):
            self.limiter.block(seconds_until_reset(self.clock()))
        elif (delay := retry_delay(error)) is not None:
            self.limiter.block(delay)

    def bad_request(self, response: httpx.Response) -> str:
        raise self.refused(response)

    def refused(self, response: httpx.Response) -> ProviderError:
        if key_rejected(response):
            return CredentialsRejected(
                f"Gemini rejected the API key (HTTP {response.status_code}); "
                "check GEMINI_API_KEY and restart the backend"
            )
        status = status_name(error_of(response))
        return ProviderError(f"HTTP {response.status_code}{f' {status}' if status else ''}")

    def finished(self, outcome: int | str, seconds: float) -> None:
        self.limiter.log(self.model, outcome, seconds)
