import json
import time
from collections.abc import Callable

import httpx

from tailgate.config import Settings
from tailgate.llm.base import InvalidCompletion, Message, ProviderError

MAX_ATTEMPTS = 4
BACKOFF_CAP_SECONDS = 30.0
TRANSIENT_STATUS = {408, 409, 425, 429}
GENERATION_FAILURES = {"tool_use_failed", "json_validate_failed"}


class GroqLLM:
    source = "groq"

    def __init__(
        self,
        settings: Settings,
        *,
        secondary: bool = False,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        seed: int = 42,
    ) -> None:
        if not settings.groq_api_key.get_secret_value():
            raise ValueError("GROQ_API_KEY is required for real model runs")
        self.model = settings.groq_fallback_model if secondary else settings.groq_model
        self.seed = seed
        self.sleep = sleep
        self.client = httpx.Client(
            base_url="https://api.groq.com/openai/v1/",
            headers={"Authorization": f"Bearer {settings.groq_api_key.get_secret_value()}"},
            timeout=60,
            transport=transport,
        )
        self.fallback = (
            None
            if secondary
            else GroqLLM(settings, secondary=True, transport=transport, sleep=sleep, seed=seed)
        )

    def complete(
        self, messages: list[Message], json_schema: dict[str, object] | None = None
    ) -> str:
        instruction = (
            [{"role": "system", "content": f"JSON schema: {json.dumps(json_schema)}"}]
            if json_schema
            else []
        )
        body = {
            "model": self.model,
            "messages": instruction + messages,
            "temperature": 0,
            "seed": self.seed,
            "response_format": {"type": "json_object"},
        }
        last_failure = "no response"
        for attempt in range(MAX_ATTEMPTS):
            retry_after: str | None = None
            try:
                response = self.client.post("chat/completions", json=body)
            except httpx.RequestError as exc:
                last_failure = type(exc).__name__
            else:
                status = response.status_code
                if status < 400:
                    return self.content(response)
                if status == 400:
                    return self.failed_generation(response)
                if not (status >= 500 or status in TRANSIENT_STATUS):
                    raise ProviderError(f"HTTP {status}")
                last_failure = f"HTTP {status}"
                retry_after = response.headers.get("retry-after")
            if attempt < MAX_ATTEMPTS - 1:
                self.sleep(self.delay(attempt, retry_after))
        raise ProviderError(
            f"retry budget exhausted after {MAX_ATTEMPTS} attempts ({last_failure})"
        )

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
        self.client.close()
        if self.fallback:
            self.fallback.close()
