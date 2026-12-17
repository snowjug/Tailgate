import json
import time
from collections.abc import Callable

import httpx

from tailgate.config import Settings
from tailgate.llm.base import Message, Pacing, ProviderError
from tailgate.llm.compat import MAX_COMPLETION_TOKENS, OpenAICompatLLM, compact
from tailgate.llm.pacer import Pacer

BASE_URL = "https://api.groq.com/openai/v1/"
GENERATION_FAILURES = {"tool_use_failed", "json_validate_failed"}
UNAVAILABLE_CODES = {"model_not_found", "model_decommissioned", "model_not_active"}


class GroqLLM(OpenAICompatLLM):
    source = "groq"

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
        pacer: Pacing | None = None,
        client: httpx.Client | None = None,
    ) -> None:
        if not settings.groq_api_key.get_secret_value():
            raise ValueError("GROQ_API_KEY is required for real model runs")
        self.settings = settings
        self.seed = seed
        super().__init__(
            base_url=BASE_URL,
            api_key=settings.groq_api_key.get_secret_value(),
            chain=settings.groq_models if models is None else models,
            pacer=pacer or Pacer(clock=clock, sleep=sleep),
            temperature=temperature,
            sleep=sleep,
            clock=clock,
            client=client,
            transport=transport,
        )

    def derive(self, models: list[str]) -> "GroqLLM":
        return GroqLLM(
            self.settings,
            models=models,
            sleep=self.sleep,
            clock=self.clock,
            seed=self.seed,
            temperature=self.temperature,
            pacer=self.pacer,
            client=self.client,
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

    @staticmethod
    def error_code(response: httpx.Response) -> str:
        try:
            return str(response.json()["error"]["code"])
        except (ValueError, KeyError, TypeError, AttributeError):
            return ""

    def unavailable(self, response: httpx.Response) -> bool:
        code = self.error_code(response)
        return response.status_code in {400, 403, 404} and (
            code in UNAVAILABLE_CODES or code.startswith("model_permission")
        )

    def bad_request(self, response: httpx.Response) -> str:
        """Groq reports malformed tool calls and JSON as HTTP 400 with the rejected text."""
        try:
            error = response.json()["error"]
            if error["code"] in GENERATION_FAILURES and error["failed_generation"].strip():
                return str(error["failed_generation"])
        except (ValueError, KeyError, TypeError, AttributeError):
            pass
        raise ProviderError("HTTP 400")
