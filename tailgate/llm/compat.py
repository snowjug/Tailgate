"""The client shared by every provider that speaks the OpenAI chat-completions dialect.

It owns what no provider decides alone: pacing before every attempt, retries with backoff for
transient failures, the rule that a rate-limit wait is not a failed attempt, and a response read
as text with no body ever copied into an error. What differs between providers (the request body,
how an error is classified, what a rate-limited answer teaches) is a hook a subclass overrides.
"""

import json
import time
from collections.abc import Callable
from typing import Self

import httpx

from tailgate.llm.base import (
    InvalidCompletion,
    Message,
    ModelUnavailable,
    Pacing,
    ProviderError,
)

MAX_ATTEMPTS = 4
MAX_RATE_LIMIT_WAITS = 6
MAX_COMPLETION_TOKENS = 1536
BACKOFF_CAP_SECONDS = 30.0
TRANSIENT_STATUS = {408, 409, 425}


def compact(schema: object) -> object:
    """Drop the verbose `title` annotations: they cost tokens on a small free-tier budget."""
    if isinstance(schema, dict):
        return {
            key: compact(value)
            for key, value in schema.items()
            if not (key == "title" and isinstance(value, str))
        }
    if isinstance(schema, list):
        return [compact(item) for item in schema]
    return schema


class OpenAICompatLLM:
    source: str
    max_attempts = MAX_ATTEMPTS
    max_completion_tokens = MAX_COMPLETION_TOKENS
    timeout: float = 60
    # Told how long a request still has to wait for the provider's limits; set per run.
    on_wait: Callable[[float], None] | None = None

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str,
        chain: list[str],
        pacer: Pacing,
        temperature: float,
        sleep: Callable[[float], None],
        clock: Callable[[], float],
        client: httpx.Client | None,
        transport: httpx.BaseTransport | None,
    ) -> None:
        self.model = chain[0]
        self.chain = chain
        self.temperature = temperature
        self.sleep = sleep
        self.clock = clock
        self.pacer = pacer
        self.owns_client = client is None
        self.client = client or httpx.Client(
            base_url=base_url,
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=self.timeout,
            transport=transport,
        )
        self.fallback: OpenAICompatLLM | None = self.derive(chain[1:]) if chain[1:] else None

    def derive(self, models: list[str]) -> Self:
        """The same client for the rest of the model chain: one connection, one pacer."""
        raise NotImplementedError

    def request_body(
        self, messages: list[Message], json_schema: dict[str, object] | None
    ) -> dict[str, object]:
        raise NotImplementedError

    def unavailable(self, response: httpx.Response) -> bool:
        """Does this error say the key cannot use this model?"""
        return False

    def rate_limited(self, response: httpx.Response) -> None:
        """A 429 came back: a provider may say in its body how long the pause has to be."""

    def bad_request(self, response: httpx.Response) -> str:
        """HTTP 400: text a repair prompt can work with, or the reason it cannot."""
        raise ProviderError("HTTP 400")

    def refused(self, response: httpx.Response) -> ProviderError:
        """Any other status that retrying cannot fix."""
        return ProviderError(f"HTTP {response.status_code}")

    def finished(self, outcome: int | str, seconds: float) -> None:
        """Every attempt, as a status (or an error type) and a latency; for a provider's ledger."""

    def complete(
        self, messages: list[Message], json_schema: dict[str, object] | None = None
    ) -> str:
        if self.model in self.pacer.unusable:
            raise ModelUnavailable(f"{self.model} is not available to this key")
        instruction = self.request_body(messages, json_schema)
        characters = sum(len(message["content"]) for message in instruction["messages"])  # type: ignore[attr-defined]
        tokens = characters // 3 + self.max_completion_tokens
        attempts = waits = 0
        while True:
            self.pacer.acquire(tokens, self.on_wait)
            retry_after: str | None = None
            started = time.perf_counter()
            try:
                response = self.client.post("chat/completions", json=instruction)
            except httpx.RequestError as exc:
                failure = type(exc).__name__
                self.finished(failure, time.perf_counter() - started)
                self.pacer.incident("network_error")
            else:
                status = response.status_code
                self.finished(status, time.perf_counter() - started)
                self.pacer.observe(
                    response.headers,
                    status=status,
                    default_delay=min(BACKOFF_CAP_SECONDS, 2.0**waits),
                )
                if status < 400:
                    return self.content(response)
                if status == 429:
                    self.pacer.incident("rate_limited")
                    self.rate_limited(response)
                    waits += 1
                    if waits > MAX_RATE_LIMIT_WAITS:
                        raise ProviderError("still rate limited after repeated waits")
                    continue
                if self.unavailable(response):
                    self.pacer.mark_unusable(self.model)
                    raise ModelUnavailable(f"{self.model} is not available to this key")
                if status == 400:
                    return self.bad_request(response)
                if not (status >= 500 or status in TRANSIENT_STATUS):
                    raise self.refused(response)
                self.pacer.incident("server_error")
                failure, retry_after = f"HTTP {status}", response.headers.get("retry-after")
            attempts += 1
            if attempts >= self.max_attempts:
                raise ProviderError(
                    f"retries exhausted after {self.max_attempts} attempts ({failure})"
                )
            self.sleep(self.delay(attempts - 1, retry_after))

    @staticmethod
    def delay(attempt: int, retry_after: str | None) -> float:
        try:
            requested = float(retry_after) if retry_after else 0.0
        except ValueError:
            requested = 0.0
        return min(BACKOFF_CAP_SECONDS, max(requested, 2.0**attempt))

    @staticmethod
    def content(response: httpx.Response) -> str:
        try:
            message = response.json()["choices"][0]["message"]
            calls = message.get("tool_calls")
            if calls:
                arguments = calls[0]["function"]["arguments"]
                return arguments if isinstance(arguments, str) else json.dumps(arguments)
            text = message.get("content")
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise InvalidCompletion("the response was not a chat completion") from None
        if not isinstance(text, str) or not text.strip():
            raise InvalidCompletion("the completion was empty")
        return text

    def close(self) -> None:
        if self.owns_client:
            self.client.close()
