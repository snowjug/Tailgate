"""A labelled stand-in for generativelanguage.googleapis.com. Its answers come from the scripted
fixture, so they are plumbing for tests: never model output and never evidence.

It enforces what the real endpoint did when it was probed (2026-12-17), because those are exactly
the things a client can get wrong: only one system message reaches the model, a field it does not
know (`seed`) is a 400, a wrong key is a 400, and every error body is wrapped in a JSON array."""

import json

import httpx
from groq_mock import FakeClock, Fault, MockGroq, chat

from tailgate.config import Settings
from tailgate.llm.gemini import GeminiLLM
from tailgate.llm.limiter import RequestLimiter

FAKE_GEMINI_KEY = "test-placeholder-gemini-key"
LEAKY_BODY = f"the key {FAKE_GEMINI_KEY} and provider-secret-body"
KNOWN_FIELDS = {
    "model",
    "messages",
    "temperature",
    "max_tokens",
    "max_completion_tokens",
    "response_format",
    "reasoning_effort",
    "n",
    "stop",
    "top_p",
}
HIGH_DEMAND = (
    "This model is currently experiencing high demand. "
    "Spikes in demand are usually temporary. Please try again later."
)


def google_error(
    code: int, status: str, message: str, details: list[dict[str, object]] | None = None
) -> httpx.Response:
    """Google's error answer: one `error` object, wrapped in a one-element array."""
    error: dict[str, object] = {"code": code, "message": message, "status": status}
    if details:
        error["details"] = details
    return httpx.Response(code, json=[{"error": error}])


def failure(code: int, status: str, message: str = HIGH_DEMAND, **extra: object) -> Fault:
    return lambda request, answer: google_error(code, status, message, **extra)  # type: ignore[arg-type]


def quota_exceeded(quota_id: str, retry_delay: str | None = "34s") -> Fault:
    details: list[dict[str, object]] = [
        {
            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
            "violations": [{"quotaMetric": "generate_content_requests", "quotaId": quota_id}],
        }
    ]
    if retry_delay:
        details.append(
            {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": retry_delay}
        )
    return failure(429, "RESOURCE_EXHAUSTED", "You exceeded your current quota.", details=details)


def leaky(code: int, status: str) -> Fault:
    """An error whose body repeats the key and secrets: none of it may reach a record."""
    return failure(code, status, LEAKY_BODY)


HIGH_DEMAND_503 = failure(503, "UNAVAILABLE")
NOT_FOUND = failure(404, "NOT_FOUND", "This model is no longer available to new users.")
PER_MINUTE = quota_exceeded("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "20s")
PER_DAY = quota_exceeded("GenerateRequestsPerDayPerProjectPerModel-FreeTier", None)
INVALID_KEY = failure(400, "INVALID_ARGUMENT", "Please pass a valid API key")


class MockGemini(MockGroq):
    """Answers like Gemini's OpenAI-compatible endpoint, except where a fault is scheduled."""

    def __init__(self, *args: object, key: str = FAKE_GEMINI_KEY, **kwargs: object) -> None:
        super().__init__(*args, **kwargs)  # type: ignore[arg-type]
        self.key = key
        self.headers: list[dict[str, str]] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.headers.append(dict(request.headers))
        body = json.loads(request.content)
        if request.headers.get("authorization") != f"Bearer {self.key}":
            self.requests.append(body)
            return INVALID_KEY(request, "")
        unknown = sorted(set(body) - KNOWN_FIELDS)
        if unknown:
            self.requests.append(body)
            return google_error(
                400,
                "INVALID_ARGUMENT",
                f'Invalid JSON payload received. Unknown name "{unknown[0]}": Cannot find field.',
            )
        if sum(message["role"] == "system" for message in body["messages"]) > 1:
            # Only one of the system messages reaches the model: it answers in a schema of its own.
            self.requests.append(body)
            return chat('{"hypotheses": [], "revised_plan": {}}')
        return super().__call__(request)


def gemini(
    mock: MockGemini,
    clock: FakeClock | None = None,
    *,
    rpm: int = 1000,
    daily_cap: int = 100_000,
    limiter: RequestLimiter | None = None,
    **options: object,
) -> GeminiLLM:
    clock = clock or FakeClock()
    limiter = limiter or RequestLimiter(
        rpm=rpm, daily_cap=daily_cap, clock=clock.time, sleep=clock.sleep
    )
    return GeminiLLM(
        Settings(gemini_api_key=FAKE_GEMINI_KEY, gemini_models="primary,secondary"),
        transport=httpx.MockTransport(mock),
        sleep=clock.sleep,
        clock=clock.time,
        pacer=limiter,
        **options,  # type: ignore[arg-type]
    )
