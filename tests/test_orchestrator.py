import json

import httpx
import pytest

from tailgate.config import Settings
from tailgate.llm.base import StepError, ask
from tailgate.llm.groq import GroqLLM
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.models import VerifiedExperience
from tailgate.memory.null import NullMemory
from tailgate.memory.scripted import ScriptedMemory
from tailgate.models import Decision, Strategy
from tailgate.orchestrator import Orchestrator
from tailgate.store import Store
from tailgate.verifier.engine import execute


def test_scripted_flash_sale_replays_three_rounds_with_executable_regressions(tmp_path):
    store = Store(tmp_path / "runs.sqlite3")
    events = []
    run = Orchestrator(ScriptedLLM(), NullMemory(), store).run(
        Decision(decision="Launch the festival flash sale"), on_event=events.append
    )
    assert run.status == "completed"
    assert run.source == run.model == "scripted"
    assert [r.attack.test_ids for r in run.rounds] == [
        ["EC-LOAD-TIMEOUT"],
        ["EC-RESERVATION-EXPIRY"],
        ["EC-DUPLICATE-CALLBACK"],
    ]
    assert all(not result.passed for r in run.rounds for result in r.results)
    assert all(result.passed for result in run.final_regression)
    assert [len(r.regression) for r in run.rounds] == [1, 2, 3]
    assert run.report["untested"] == []
    assert run.errors == []
    assert run.events == events
    assert store.get(run.id) == run
    assert store.get("' OR 1=1 --") is None


def test_invalid_completion_records_a_failed_step_without_raising():
    class Broken(ScriptedLLM):
        def complete(self, messages, json_schema=None):
            return '{"countermeasures": "not a list"}'

    run = Orchestrator(Broken(), NullMemory()).run(Decision(decision="Launch a flash sale"))
    assert run.status == "failed"
    assert run.errors
    assert run.events[-1].kind == "completed"


def test_groq_retries_repairs_and_falls_back_with_function_call_arguments():
    requests = []
    pauses = []

    def handler(request):
        data = json.loads(request.content)
        requests.append(data)
        if len(requests) == 1:
            return httpx.Response(429)
        if data["model"] == "primary":
            return httpx.Response(200, json={"choices": [{"message": {"content": "not json"}}]})
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "tool_calls": [
                                {
                                    "function": {
                                        "arguments": json.dumps(
                                            {
                                                "plan_summary": "Use a queue",
                                                "countermeasures": [],
                                                "rationale": "Capacity",
                                            }
                                        )
                                    }
                                }
                            ]
                        }
                    }
                ]
            },
        )

    llm = GroqLLM(
        Settings(
            groq_api_key="test-placeholder", groq_model="primary", groq_fallback_model="secondary"
        ),
        transport=httpx.MockTransport(handler),
        sleep=pauses.append,
    )
    try:
        result, model = ask(llm, "Strategist", {}, Strategy)
        assert result.plan_summary == "Use a queue"
        assert model == "secondary"
        assert pauses == [1]
        assert [r["model"] for r in requests] == ["primary"] * 3 + ["secondary"]
        assert "Validation error" in requests[2]["messages"][-1]["content"]
    finally:
        llm.close()


def test_groq_provider_failure_is_bounded_and_sanitized():
    llm = GroqLLM(
        Settings(groq_api_key="test-placeholder"),
        transport=httpx.MockTransport(lambda r: httpx.Response(503, text="sensitive-body")),
        sleep=lambda seconds: None,
    )
    try:
        with pytest.raises(StepError) as caught:
            ask(llm, "Strategist", {}, Strategy)
        assert "sensitive-body" not in str(caught.value)
    finally:
        llm.close()


def test_memory_rejects_fabricated_evidence_and_unexecuted_outcomes():
    failure = execute("TK-PAID-NO-SEAT", [])
    with pytest.raises(ValueError, match="executed"):
        VerifiedExperience(
            id="fake",
            run_id="run",
            lesson="compensate",
            failure=failure.model_copy(update={"executed": False}),
        )
    with pytest.raises(ValueError, match="does not match"):
        VerifiedExperience(
            id="fake",
            run_id="run",
            lesson="compensate",
            failure=failure.model_copy(update={"evidence": {"valid": True}}),
        )


def test_restart_marks_unfinished_runs_interrupted(tmp_path):
    from tailgate.models import Run

    store = Store(tmp_path / "runs.sqlite3")
    run = Run(request=Decision(decision="Launch a flash sale"), source="scripted", model="scripted")
    store.save(run)
    store.interrupt_pending()
    assert store.get(run.id).status == "interrupted"


class RecordingLLM(ScriptedLLM):
    def __init__(self):
        self.prompts = []

    def complete(self, messages, json_schema=None):
        self.prompts.append(messages)
        return super().complete(messages, json_schema)


class SpyMemory(ScriptedMemory):
    def __init__(self):
        super().__init__()
        self.reads = 0

    def recall(self, query, domain=None):
        self.reads += 1
        return super().recall(query, domain)

    def reflect(self, query):
        self.reads += 1
        return super().reflect(query)


def test_memory_on_and_off_prompts_differ_only_in_the_recalled_lessons_section():
    memory = SpyMemory()
    seeding = Decision(decision="Launch a festival flash sale", memory=True, seed=7)
    Orchestrator(RecordingLLM(), memory).run(seeding)
    assert memory.experiences
    memory.reads = 0
    target = {
        "decision": "Launch a ticket platform holding seats",
        "domain": "ticketing",
        "seed": 7,
    }
    off, on = RecordingLLM(), RecordingLLM()
    off_run = Orchestrator(off, memory).run(Decision(**target, memory=False))
    assert memory.reads == 0
    on_run = Orchestrator(on, memory).run(Decision(**target, memory=True))
    assert memory.reads == 2
    assert len(off.prompts) == len(on.prompts) > 3
    lessons = {"recalled_lessons", "reflection"}
    for off_prompt, on_prompt in zip(off.prompts, on.prompts, strict=True):
        assert off_prompt[0] == on_prompt[0]
        off_payload, on_payload = (json.loads(p[1]["content"]) for p in (off_prompt, on_prompt))
        assert {k: v for k, v in off_payload.items() if k not in lessons} == {
            k: v for k, v in on_payload.items() if k not in lessons
        }
        if off_payload["role"] == "Nemesis":
            assert off_payload["recalled_lessons"] == [] and off_payload["reflection"] == ""
            assert on_payload["recalled_lessons"] and on_payload["reflection"]
        else:
            assert lessons.isdisjoint(on_payload)
    assert off_run.lessons == [] and on_run.lessons
