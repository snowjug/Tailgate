"""A labelled stand-in for api.groq.com. Its answers come from the scripted fixture, so they are
plumbing for tests: never model output and never benchmark evidence."""

import json
from collections.abc import Callable

import httpx

from tailgate.config import Settings
from tailgate.llm.groq import GroqLLM
from tailgate.llm.scripted import ScriptedLLM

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


def groq(mock: MockGroq, clock: FakeClock | None = None, **options: object) -> GroqLLM:
    clock = clock or FakeClock()
    return GroqLLM(
        Settings(groq_api_key=FAKE_KEY, groq_model="primary", groq_fallback_model="secondary"),
        transport=httpx.MockTransport(mock),
        sleep=clock.sleep,
        clock=clock.time,
        **options,
    )
