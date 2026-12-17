"""A labelled stand-in for api.groq.com. Its answers come from the scripted fixture, so they are
plumbing for tests: never model output and never benchmark evidence."""

import json
from collections.abc import Callable
from pathlib import Path

import httpx

from tailgate.benchmark import Backends
from tailgate.config import Settings
from tailgate.llm.groq import GroqLLM
from tailgate.llm.pacer import Pacer
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.scripted import ScriptedMemory

# A fault receives the request and the correct answer and returns a response or raises.
Fault = Callable[[httpx.Request, str], httpx.Response]

SECRET_BODY = "provider-secret-body"
FAKE_KEY = "test-placeholder-key"


class FakeClock:
    """Shared by the pacer, the client and mock providers so that waiting costs no real time."""

    def __init__(self, start: float = 1_700_000_000.0) -> None:
        self.now = start
        self.sleeps: list[float] = []

    def time(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


def chat(content: str | None = None, **message: object) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content, **message}}]})


def status(code: int, **headers: str) -> Fault:
    return lambda request, answer: httpx.Response(code, headers=headers, text=SECRET_BODY)


def raises(exception: type[httpx.RequestError]) -> Fault:
    def fault(request: httpx.Request, answer: str) -> httpx.Response:
        raise exception("simulated network failure", request=request)

    return fault


def wrong_text(text: str) -> Fault:
    return lambda request, answer: chat(text)


def fenced(request: httpx.Request, answer: str) -> httpx.Response:
    return chat(f"Here you go:\n```json\n{answer}\n```")


def tool_call_arguments(arguments: object) -> Fault:
    return lambda request, answer: chat(
        None, tool_calls=[{"function": {"name": "plan", "arguments": arguments}}]
    )


def tool_use_failed(request: httpx.Request, answer: str) -> httpx.Response:
    return httpx.Response(
        400,
        json={
            "error": {
                "message": "Failed to call a function. See 'failed_generation' for details.",
                "type": "invalid_request_error",
                "code": "tool_use_failed",
                "failed_generation": "<function=plan>{not valid json</function>",
            }
        },
    )


def model_not_found(request: httpx.Request, answer: str) -> httpx.Response:
    return httpx.Response(
        404,
        json={
            "error": {
                "message": "The model does not exist or you do not have access to it.",
                "type": "invalid_request_error",
                "code": "model_not_found",
            }
        },
    )


def interrupt(request: httpx.Request, answer: str) -> httpx.Response:
    raise KeyboardInterrupt


FAULTS: dict[str, Fault] = {
    "rate-limit": status(429, **{"retry-after": "2"}),
    "server-error": status(503),
    "bad-gateway": status(502),
    "timeout": raises(httpx.ReadTimeout),
    "connection-refused": raises(httpx.ConnectError),
    "not-json": wrong_text("I would rather chat than return JSON."),
    "html-body": lambda request, answer: httpx.Response(200, text="<html>upstream error</html>"),
    "empty-choices": lambda request, answer: httpx.Response(200, json={"choices": []}),
    "empty-content": wrong_text("   "),
    "schema-violation": wrong_text('{"countermeasures": "not a list", "test_ids": "x"}'),
    "unsupported-ids": wrong_text(
        '{"plan_summary": "p", "countermeasures": ["wishful_thinking"], "rationale": "r", '
        '"test_ids": ["IMAGINARY-TEST"], "hypothesis": "h", "stakeholders": 7}'
    ),
    "garbled-tool-call": tool_call_arguments("{'python': 'literal'}"),
    "tool-call-object": tool_call_arguments({"countermeasures": 7}),
    "tool-use-failed": tool_use_failed,
}
# Faults that the client must absorb without even spending a repair prompt.
TOLERATED = {"fenced-json": fenced}


class MockGroq:
    """httpx handler: answers like Groq, except where a fault is scheduled.

    Faults can be scheduled by wire request index, for every request (`always`), per model
    (`by_model`) or per role (`by_role`: a function of that role's 1-based call number).
    """

    def __init__(
        self,
        faults: dict[int, Fault] | None = None,
        *,
        always: Fault | None = None,
        by_model: dict[str, Fault] | None = None,
        by_role: dict[str, Callable[[int], Fault | None]] | None = None,
    ):
        self.requests: list[dict[str, object]] = []
        self.calls: dict[str, int] = {}
        self.faults = faults or {}
        self.always = always
        self.by_model = by_model or {}
        self.by_role = by_role or {}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        index = len(self.requests)
        self.requests.append(body)
        messages = body["messages"]
        user = next(message for message in messages if message["role"] == "user")
        try:
            role = json.loads(user["content"])["role"]
            answer = ScriptedLLM().complete([messages[0], user])
        except (KeyError, ValueError):
            role, answer = "", ""
        if messages[-1] is user:
            self.calls[role] = self.calls.get(role, 0) + 1
        fault = (
            self.faults.get(index)
            or self.by_model.get(body["model"])
            or (self.by_role[role](self.calls[role]) if role in self.by_role else None)
            or self.always
        )
        return fault(request, answer) if fault else chat(answer)

    @property
    def models(self) -> list[object]:
        return [request["model"] for request in self.requests]


class QuotaServer:
    """A Groq free-tier stand-in: refilling request budget, per-minute token window, 429s."""

    def __init__(
        self, clock: FakeClock, *, remaining: float = 100.0, limit: int = 100, tokens: int = 8000
    ) -> None:
        self.clock, self.limit, self.tokens = clock, limit, tokens
        self.remaining, self.touched = remaining, clock.now
        self.window_end, self.window_left = clock.now, float(tokens)
        self.inner = MockGroq()
        self.rejected = 0
        self.lowest = remaining

    @property
    def requests(self) -> list[dict[str, object]]:
        return self.inner.requests

    def __call__(self, request: httpx.Request) -> httpx.Response:
        now = self.clock.now
        self.remaining = min(
            self.limit, self.remaining + (now - self.touched) * self.limit / 86_400
        )
        self.touched = now
        if now >= self.window_end:
            self.window_end, self.window_left = now + 60, float(self.tokens)
        cost = len(request.content) / 3 + 300
        headers = {
            "x-ratelimit-limit-requests": str(self.limit),
            "x-ratelimit-limit-tokens": str(self.tokens),
        }
        if self.remaining < 1 or cost > self.window_left:
            self.rejected += 1
            wait = 864 if self.remaining < 1 else self.window_end - now
            return httpx.Response(429, headers={**headers, "retry-after": str(wait)})
        self.remaining -= 1
        self.window_left -= cost
        self.lowest = min(self.lowest, self.remaining)
        response = self.inner(request)
        response.headers.update(
            {
                **headers,
                "x-ratelimit-remaining-requests": str(int(self.remaining)),
                "x-ratelimit-reset-requests": "14m24s",
                "x-ratelimit-remaining-tokens": str(int(self.window_left)),
                "x-ratelimit-reset-tokens": f"{self.window_end - now:.2f}s",
            }
        )
        return response


def groq(mock: MockGroq, clock: FakeClock | None = None, **options: object) -> GroqLLM:
    clock = clock or FakeClock()
    return GroqLLM(
        Settings(groq_api_key=FAKE_KEY, groq_model="primary", groq_fallback_model="secondary"),
        transport=httpx.MockTransport(mock),
        sleep=clock.sleep,
        clock=clock.time,
        **options,
    )


def settings_in(folder: Path, hindsight_key: str = "") -> Settings:
    return Settings(
        results_dir=folder / "results",
        runs_dir=folder / "runs",
        groq_api_key=FAKE_KEY,
        hindsight_api_key=hindsight_key,
    )


def rehearsal_backends(server, clock, pacer=None, temperature=0) -> Backends:
    """Backends for a labelled mock-transport rehearsal: the real client against a stand-in."""
    pacer = pacer or Pacer(reserve=15, clock=clock.time, sleep=clock.sleep)
    return Backends(
        "mock-transport",
        "scripted",
        lambda seed: groq(server, clock, seed=seed, temperature=temperature, pacer=pacer),
        lambda bank: ScriptedMemory(),
        pacer,
    )
