import json

import pytest

from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.models import MemoryOperation, VerifiedExperience
from tailgate.memory.null import NullMemory
from tailgate.memory.scripted import ScriptedMemory
from tailgate.models import Decision, Run
from tailgate.orchestrator import Orchestrator
from tailgate.protocol import NEMESIS_V2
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


@pytest.mark.parametrize("protocol", ["v1", "v2"])
def test_memory_on_and_off_prompts_differ_only_in_the_recalled_lessons_section(protocol):
    memory = SpyMemory()
    seeding = Decision(
        decision="Launch a festival flash sale", memory=True, seed=7, protocol=protocol
    )
    Orchestrator(RecordingLLM(), memory).run(seeding)
    assert memory.experiences
    memory.reads = 0
    target = {
        "decision": "Launch a ticket platform holding seats",
        "domain": "ticketing",
        "seed": 7,
        "protocol": protocol,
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
            assert off_prompt[0]["content"].endswith(NEMESIS_V2) == (protocol == "v2")
        else:
            assert lessons.isdisjoint(on_payload)
            assert NEMESIS_V2 not in off_prompt[0]["content"]
    assert off_run.lessons == [] and on_run.lessons


class Interruptible(ScriptedLLM):
    """Records the roles it is asked to play and can die like a killed process."""

    def __init__(self, stop_after=None):
        self.roles = []
        self.stop_after = stop_after

    def complete(self, messages, json_schema=None):
        if self.stop_after is not None and len(self.roles) >= self.stop_after:
            raise KeyboardInterrupt
        self.roles.append(json.loads(messages[1]["content"])["role"])
        return super().complete(messages, json_schema)


def outcome(run):
    return (
        [r.attack.test_ids for r in run.rounds],
        run.final_strategy.countermeasures,
        [(r.test_id, r.passed) for r in run.final_regression],
    )


@pytest.mark.parametrize("initial_plan", ["baseline", "strategist"])
def test_a_killed_run_resumes_from_its_recorded_rounds_without_repeating_provider_calls(
    initial_plan,
):
    decision = Decision(
        decision="Launch a ticket platform",
        domain="ticketing",
        swarm=False,
        initial_plan=initial_plan,
    )
    whole = Interruptible()
    baseline = Orchestrator(whole, NullMemory()).run(decision)
    total = len(whole.roles)
    assert baseline.status == "completed" and total >= 5
    for cut in range(total):
        first, second = Interruptible(stop_after=cut), Interruptible()
        record = Run(request=decision, source="scripted", model="scripted")
        with pytest.raises(KeyboardInterrupt):
            Orchestrator(first, NullMemory()).run(decision, record)
        assert record.status == "running"
        resumed = Orchestrator(second, NullMemory()).run(decision, record)
        assert outcome(resumed) == outcome(baseline), cut
        assert len(first.roles) + len(second.roles) - total in (0, 1), cut
        assert [e.kind for e in resumed.events].count("started") == 1
        assert [e.kind for e in resumed.events].count("resumed") == 1


class PairsLLM(ScriptedLLM):
    def complete(self, messages, json_schema=None):
        data = json.loads(messages[1]["content"])
        if data["role"] != "Nemesis":
            return super().complete(messages, json_schema)
        seen = {entry["test_id"] for entry in data["history"]}
        fresh = [entry["id"] for entry in data["catalog"] if entry["id"] not in seen]
        return json.dumps(
            {"test_ids": fresh[: data["test_budget"]], "hypothesis": "h", "rationale": "r"}
        )


def test_a_run_stops_once_every_catalog_test_has_run_and_passed():
    decision = Decision(decision="Launch the festival flash sale", tests_per_round=2)
    run = Orchestrator(PairsLLM(), NullMemory()).run(decision)
    assert [r.attack.test_ids for r in run.rounds] == [
        ["EC-LOAD-TIMEOUT", "EC-RESERVATION-EXPIRY"],
        ["EC-DUPLICATE-CALLBACK"],
    ]
    assert [e.data["round"] for e in run.events if e.kind == "converged"] == [2]
    assert run.report["untested"] == [] and run.report["unresolved"] == []


def test_benchmark_mode_calls_only_the_strategist_and_nemesis_and_never_reflects():
    memory = SpyMemory()
    seeding = Decision(decision="Launch a festival flash sale", memory=True, swarm=False)
    Orchestrator(RecordingLLM(), memory).run(seeding.model_copy(update={"reflect": False}))
    memory.reads = 0
    target = {"decision": "Launch a ticket platform", "domain": "ticketing", "memory": True}
    lean, full = RecordingLLM(), RecordingLLM()
    Orchestrator(lean, memory).run(Decision(**target, swarm=False, reflect=False))
    assert {json.loads(p[1]["content"])["role"] for p in lean.prompts} == {"Strategist", "Nemesis"}
    assert memory.reads == 1
    Orchestrator(full, memory).run(Decision(**target))
    assert "Swarm" in {json.loads(p[1]["content"])["role"] for p in full.prompts}
    assert memory.reads == 3


def test_recalled_facts_sharing_a_lesson_are_sent_once_and_prompts_stay_compact():
    from tailgate.agents.compact import lessons_view

    fact = {"failure_class": "race", "lesson": "L", "domain": "ecommerce"}
    lessons = [{**fact, "test_id": "A"}, {**fact, "test_id": "B"}, {**fact, "test_id": "A"}]
    assert lessons_view(lessons) == [
        {
            "failure_class": "race",
            "lesson": "L",
            "domains": ["ecommerce"],
            "verified_tests": ["A", "B"],
        }
    ]
    llm = RecordingLLM()
    Orchestrator(llm, NullMemory()).run(
        Decision(decision="Launch a ticket platform", domain="ticketing")
    )
    assert max(len(p[1]["content"]) for p in llm.prompts) < 2500


def test_nemesis_normaliser_maps_spellings_honours_the_budget_and_leaves_unusable_output_alone():
    from tailgate.agents import nemesis

    ids = ["EC-LOAD-TIMEOUT", "EC-RESERVATION-EXPIRY", "EC-DUPLICATE-CALLBACK"]
    clean = nemesis.normalizer(ids, 2)
    raw = {"test_ids": "ec load timeout, ec_reservation_expiry; EC-DUPLICATE-CALLBACK"}
    notes = clean(raw)
    assert raw["test_ids"] == ids[:2] and "budget" in notes[0]
    hopeless = {"test_ids": ["IMAGINARY"]}
    assert clean(hopeless) == [] and hopeless["test_ids"] == ["IMAGINARY"]


def memory_ops(run):
    return [event for event in run.events if event.kind == "memory_op"]


def test_memory_calls_become_persisted_events_linked_to_the_step_they_fed():
    memory = ScriptedMemory()
    run = Orchestrator(ScriptedLLM(), memory).run(
        Decision(decision="Launch the festival flash sale", memory=True)
    )
    operations = memory_ops(run)
    assert [(e.data["op"], e.data["link"]["step"]) for e in operations] == [
        ("recall", "recalled"),
        ("reflect", "recalled"),
        *[("retain", "retained")] * 3,
    ]
    assert all(
        e.data["source"] == "scripted" and "not Hindsight" in e.data["bank"] for e in operations
    )
    retained = [e for e in run.events if e.kind == "retained"]
    recalled = next(e for e in run.events if e.kind == "recalled")
    assert operations[0].sequence < recalled.sequence
    for op, kept in zip(operations[2:], retained, strict=True):
        assert op.data["link"] == {
            "step": "retained",
            "test_id": kept.data["test_id"],
            "experience_id": kept.data["experience_id"],
        }
        assert op.data["document_ids"] == [kept.data["experience_id"]]
        assert op.sequence < kept.sequence
    assert memory.drain_operations() == [], "every recorded call was persisted exactly once"


def test_a_memory_off_run_persists_no_memory_events_even_if_a_memory_is_supplied():
    memory = ScriptedMemory()
    run = Orchestrator(ScriptedLLM(), memory).run(Decision(decision="Launch a flash sale"))
    assert memory_ops(run) == [] and not any(e.kind == "recalled" for e in run.events)
    assert memory.operations == [] and memory.experiences == []


def test_a_failed_memory_call_is_persisted_as_failed_and_the_run_still_reports_it():
    class BrokenRetain(ScriptedMemory):
        def retain(self, experience):
            self.operations.append(
                MemoryOperation(
                    op="retain",
                    source="hindsight",
                    bank="tg-test",
                    latency_ms=12,
                    ok=False,
                    error="RuntimeError (HTTP 503)",
                )
            )
            raise RuntimeError("provider-secret-body")

    run = Orchestrator(ScriptedLLM(), BrokenRetain()).run(
        Decision(decision="Launch the festival flash sale", memory=True, reflect=False)
    )
    failed = [e for e in memory_ops(run) if e.data["op"] == "retain"]
    assert [e.data["ok"] for e in failed] == [False] * 3
    assert {e.data["link"]["test_id"] for e in failed} == {
        "EC-LOAD-TIMEOUT",
        "EC-RESERVATION-EXPIRY",
        "EC-DUPLICATE-CALLBACK",
    }
    assert all("experience_id" not in e.data["link"] for e in failed)
    assert run.errors == ["memory retain: RuntimeError"] * 3 and run.retained == []
    assert "provider-secret-body" not in run.model_dump_json()
