import json
import time
from collections.abc import Callable

import httpx

from tailgate.config import Settings
from tailgate.llm.base import Message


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
        for attempt in range(3):
            response = self.client.post(
                "chat/completions",
                json={
                    "model": self.model,
                    "messages": instruction + messages,
                    "temperature": 0,
                    "seed": self.seed,
                    "response_format": {"type": "json_object"},
                },
            )
            if response.status_code == 429 or response.status_code >= 500:
                if attempt < 2:
                    self.sleep(2**attempt)
                    continue
            response.raise_for_status()
            message = response.json()["choices"][0]["message"]
            if calls := message.get("tool_calls"):
                return str(calls[0]["function"]["arguments"])
            return str(message.get("content") or "")
        raise RuntimeError("Groq retry budget exhausted")

    def close(self) -> None:
        self.client.close()
        if self.fallback:
            self.fallback.close()
