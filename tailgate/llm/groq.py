import json
import time
from collections.abc import Callable

import httpx

from tailgate.config import Settings
from tailgate.llm.base import InvalidCompletion, Message, ModelUnavailable, ProviderError
from tailgate.llm.pacer import Pacer

BASE_URL = "https://api.groq.com/openai/v1/"
MAX_ATTEMPTS = 4
MAX_RATE_LIMIT_WAITS = 6
MAX_COMPLETION_TOKENS = 1536
BACKOFF_CAP_SECONDS = 30.0
TRANSIENT_STATUS = {408, 409, 425}
GENERATION_FAILURES = {"tool_use_failed", "json_validate_failed"}
UNAVAILABLE_CODES = {"model_not_found", "model_decommissioned", "model_not_active"}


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


class GroqLLM:
    source = "groq"
    # Told how long a request still has to wait for the free-tier limits; set per run.
    on_wait: Callable[[float], None] | None = None

    def __init__(
        self,
        settings: Settings,
        *,
        models: list[str] | None = None,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.time,
        seed: int = 42,
        temperature: float = 0,
        pacer: Pacer | None = None,
        client: httpx.Client | None = None,
    ) -> None:
        if not settings.groq_api_key.get_secret_value():
            raise ValueError("GROQ_API_KEY is required for real model runs")
        chain = settings.groq_models if models is None else models
        self.model = chain[0]
        self.seed = seed
        self.temperature = temperature
        self.sleep = sleep
        self.pacer = pacer or Pacer(clock=clock, sleep=sleep)
        self.owns_client = client is None
        self.client = client or httpx.Client(
            base_url=BASE_URL,
            headers={"Authorization": f"Bearer {settings.groq_api_key.get_secret_value()}"},
            timeout=60,
            transport=transport,
        )
        self.fallback = (
            GroqLLM(
                settings,
                models=chain[1:],
                sleep=sleep,
                clock=clock,
                seed=seed,
                temperature=temperature,
                pacer=self.pacer,
                client=self.client,
            )
            if chain[1:]
            else None
        )

    def request_body(
        self, messages: list[Message], json_schema: dict[str, object] | None
    ) -> dict[str, object]:
        instruction = (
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
        body: dict[str, object] = {
            "model": self.model,
            "messages": instruction + messages,
            "temperature": self.temperature,
            "seed": self.seed,
            "max_completion_tokens": MAX_COMPLETION_TOKENS,
            "response_format": {"type": "json_object"},
        }
        if self.model.startswith("openai/gpt-oss"):
            body["reasoning_effort"] = "low"
        return body

    def complete(
        self, messages: list[Message], json_schema: dict[str, object] | None = None
    ) -> str:
        if self.model in self.pacer.unusable:
            raise ModelUnavailable(f"{self.model} is not available to this key")
        instruction = self.request_body(messages, json_schema)
        characters = sum(len(message["content"]) for message in instruction["messages"])  # type: ignore[attr-defined]
        tokens = characters // 3 + MAX_COMPLETION_TOKENS
        attempts = waits = 0
        while True:
            self.pacer.acquire(tokens, self.on_wait)
            retry_after: str | None = None
            try:
                response = self.client.post("chat/completions", json=instruction)
            except httpx.RequestError as exc:
                failure = type(exc).__name__
                self.pacer.incident("network_error")
            else:
                status = response.status_code
                self.pacer.observe(
                    response.headers,
                    status=status,
                    default_delay=min(BACKOFF_CAP_SECONDS, 2.0**waits),
                )
                if status < 400:
                    return self.content(response)
                if status == 429:
                    self.pacer.incident("rate_limited")
                    waits += 1
                    if waits > MAX_RATE_LIMIT_WAITS:
                        raise ProviderError("still rate limited after repeated waits")
                    continue
                if self.unavailable(response):
                    self.pacer.mark_unusable(self.model)
                    raise ModelUnavailable(f"{self.model} is not available to this key")
                if status == 400:
                    return self.failed_generation(response)
                if not (status >= 500 or status in TRANSIENT_STATUS):
                    raise ProviderError(f"HTTP {status}")
                self.pacer.incident("server_error")
                failure, retry_after = f"HTTP {status}", response.headers.get("retry-after")
            attempts += 1
            if attempts >= MAX_ATTEMPTS:
                raise ProviderError(f"retries exhausted after {MAX_ATTEMPTS} attempts ({failure})")
            self.sleep(self.delay(attempts - 1, retry_after))

    @staticmethod
    def delay(attempt: int, retry_after: str | None) -> float:
        try:
            requested = float(retry_after) if retry_after else 0.0
        except ValueError:
            requested = 0.0
        return min(BACKOFF_CAP_SECONDS, max(requested, 2.0**attempt))

    @staticmethod
    def error_code(response: httpx.Response) -> str:
        try:
            return str(response.json()["error"]["code"])
        except (ValueError, KeyError, TypeError, AttributeError):
            return ""

    @classmethod
    def unavailable(cls, response: httpx.Response) -> bool:
        code = cls.error_code(response)
        return response.status_code in {400, 403, 404} and (
            code in UNAVAILABLE_CODES or code.startswith("model_permission")
        )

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

    @staticmethod
    def failed_generation(response: httpx.Response) -> str:
        """Groq reports malformed tool calls and JSON as HTTP 400 with the rejected text."""
        try:
            error = response.json()["error"]
            if error["code"] in GENERATION_FAILURES and error["failed_generation"].strip():
                return str(error["failed_generation"])
        except (ValueError, KeyError, TypeError, AttributeError):
            pass
        raise ProviderError("HTTP 400")

    def close(self) -> None:
        if self.owns_client:
            self.client.close()
