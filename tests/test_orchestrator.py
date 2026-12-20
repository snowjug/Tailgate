import json
import time

import pytest

from tailgate.agents.historian import Historian
from tailgate.llm.base import QuotaExhausted
from tailgate.llm.scripted import SCRIPTED_FIXES, ScriptedLLM
from tailgate.memory.models import MemoryOperation, VerifiedExperience
from tailgate.memory.null import NullMemory
from tailgate.memory.scripted import ScriptedMemory
from tailgate.models import Decision, Run
from tailgate.orchestrator import Orchestrator
from tailgate.protocol import NEMESIS_V2
from tailgate.store import Store
from tailgate.verifier.catalog import LESSONS, REQUIRED_FIXES, catalog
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


def test_a_restart_touches_only_the_runs_that_were_unfinished(tmp_path):
    store = Store(tmp_path / "runs.sqlite3")
    done = Orchestrator(ScriptedLLM(), NullMemory(), store).run(Decision(decision="A flash sale"))
    waiting = Run(request=Decision(decision="A flash sale"), source="scripted", model="scripted")
    store.save(waiting)
    store.interrupt_pending()
    assert store.get(done.id) == done
    assert store.get(waiting.id).status == "interrupted"


def test_a_stored_run_this_release_cannot_read_stops_neither_the_start_nor_the_memory_reads(
    tmp_path, caplog
):
    store = Store(tmp_path / "runs.sqlite3")
    own = Run(
        request=Decision(decision="A flash sale", memory=True), source="scripted", model="scripted"
    )
    stranger = own.model_copy(update={"id": "0" * 32})
    store.save(own)
    store.save(stranger)
    record = json.loads(stranger.model_dump_json())
    record["request"]["domain"] = "aviation"  # a world only a newer release knows
    with store.connect() as db:
        db.execute("UPDATE runs SET record = ? WHERE id = ?", (json.dumps(record), stranger.id))
    store.interrupt_pending()
    assert store.get(own.id).status == "interrupted"
    assert [run.id for run in store.memory_runs()] == [own.id]
    assert "skipped 1 stored run(s) this release cannot read" in caplog.text
    assert "aviation" not in caplog.text


def test_pruning_deletes_runs_created_before_the_cutoff_and_nothing_else(tmp_path):
    store = Store(tmp_path / "runs.sqlite3")
    make = lambda created: Run(  # noqa: E731
        request=Decision(decision="A flash sale"),
        source="scripted",
        model="scripted",
        created_at=created,
    )
    old, edge, new = (
        make("2026-12-01T00:00:00+00:00"),
        make("2026-12-10T00:00:00+00:00"),
        make("2026-12-18T00:00:00+00:00"),
    )
    for run in (old, edge, new):
        store.save(run)
    store.save_benchmark("job", {"id": "job", "status": "completed"})
    assert store.prune("2026-12-10T00:00:00+00:00") == 1
    assert store.get(old.id) is None and store.get(edge.id) and store.get(new.id)
    assert store.get_benchmark("job") == {"id": "job", "status": "completed"}
    assert store.prune("2026-12-10T00:00:00+00:00") == 0


def test_a_run_past_its_deadline_fails_cleanly_and_a_run_inside_it_is_unaffected(tmp_path):
    store = Store(tmp_path / "runs.sqlite3")
    expired = Orchestrator(ScriptedLLM(), NullMemory(), store, deadline=time.monotonic() - 1)
    run = expired.run(Decision(decision="Launch the festival flash sale"))
    assert run.status == "failed" and run.rounds == []
    assert run.errors == ["run: The run reached its time limit; what it proved so far is saved."]
    assert [event.kind for event in run.events][-2:] == ["error", "completed"]
    assert store.get(run.id) == run
    ok = Orchestrator(ScriptedLLM(), NullMemory(), store, deadline=time.monotonic() + 600)
    assert ok.run(Decision(decision="Launch the festival flash sale")).status == "completed"


def test_a_memory_that_cannot_be_written_recalls_and_says_so_instead_of_claiming_a_lesson():
    class ReadOnly(ScriptedMemory):
        writable = False

    memory = ReadOnly()
    historian = Historian(memory)
    failure = execute("EC-LOAD-TIMEOUT", [], 42)
    resolution = execute("EC-LOAD-TIMEOUT", sorted(REQUIRED_FIXES["EC-LOAD-TIMEOUT"]), 42)
    historian.retain_verified("seeding", failure, resolution)
    seeded = len(memory.experiences)
    run = Orchestrator(ScriptedLLM(), memory).run(
        Decision(decision="Launch the festival flash sale", memory=True)
    )
    assert run.status == "completed" and run.lessons, "recall still works"
    assert run.retained == [] and len(memory.experiences) == seeded
    assert not any(event.kind == "retained" for event in run.events)
    [note] = [event for event in run.events if event.kind == "memory_readonly"]
    assert note.data["discovered"] == len(run.report["discovered_failures"]) > 0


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


class QuotaWall(Interruptible):
    """The free tier running out after `stop_after` requests: what the pacer raises when the wait
    would be longer than a live run will sit through."""

    def complete(self, messages, json_schema=None):
        if self.stop_after is not None and len(self.roles) >= self.stop_after:
            raise QuotaExhausted(
                "Groq free-tier quota is used up; about 14m24s until the next request is possible",
                wait_seconds=864,
            )
        return super().complete(messages, json_schema)


@pytest.mark.parametrize("initial_plan", ["baseline", "strategist"])
def test_a_quota_wall_pauses_the_run_cleanly_and_it_resumes_to_the_same_outcome(initial_plan):
    decision = Decision(
        decision="Launch a ticket platform",
        domain="ticketing",
        swarm=False,
        initial_plan=initial_plan,
    )
    whole = Interruptible()
    baseline = Orchestrator(whole, NullMemory()).run(decision)
    total = len(whole.roles)
    for cut in range(total):
        record = Run(request=decision, source="scripted", model="scripted")
        paused = Orchestrator(QuotaWall(stop_after=cut), NullMemory()).run(decision, record)
        kinds = [event.kind for event in paused.events]
        assert paused.status == "interrupted" and kinds[-1] == "paused", cut
        assert "completed" not in kinds and paused.completed_at is None, cut
        wall = paused.events[-1].data
        assert wall["reason"] == "quota" and wall["wait_seconds"] == 864, cut
        assert wall["rounds_done"] == len(paused.rounds), cut
        assert "free-tier quota is used up; about 14m24s" in wall["message"]
        assert paused.errors == [], "a pause is reported by its event, never as a failure"
        resumed = Orchestrator(Interruptible(), NullMemory()).run(decision, record)
        assert resumed.status == "completed" and outcome(resumed) == outcome(baseline), cut
        kinds = [event.kind for event in resumed.events]
        assert kinds.count("paused") == 1 and kinds.count("resumed") == 1
        assert kinds.count("completed") == 1 and kinds.count("started") == 1


def test_a_pause_in_one_step_is_never_swallowed_as_that_steps_own_failure():
    class FirstCallWall(ScriptedLLM):
        def complete(self, messages, json_schema=None):
            raise QuotaExhausted("Groq free-tier quota is used up", wait_seconds=30)

    decision = Decision(decision="Launch a ticket platform", domain="ticketing", swarm=False)
    run = Orchestrator(FirstCallWall(), NullMemory()).run(decision)
    assert run.status == "interrupted" and run.rounds == []
    assert [e.kind for e in run.events][-1] == "paused"
    assert not any(e.kind == "error" for e in run.events)


@pytest.mark.parametrize(
    "source,reason",
    [("groq", "Groq free-tier limits"), ("gemini", "Gemini request limits")],
)
def test_waits_become_events_that_name_the_provider_and_stop_when_the_run_ends(source, reason):
    class Waiting(ScriptedLLM):
        on_wait = None

        def complete(self, messages, json_schema=None):
            if self.on_wait:
                self.on_wait(12.4)
            return super().complete(messages, json_schema)

    Waiting.source = source
    llm = Waiting()
    decision = Decision(decision="Launch a ticket platform", domain="ticketing", swarm=False)
    run = Orchestrator(llm, NullMemory()).run(decision)
    waits = [e.data for e in run.events if e.kind == "waiting"]
    assert run.status == "completed" and waits and run.source == source
    assert all(w == {"seconds": 12, "reason": reason} for w in waits)
    assert llm.on_wait is None, "the hook must not outlive the run that installed it"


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


def test_the_recalled_event_says_what_the_verifier_proved_fixes_each_lesson_and_no_model_hears_it():
    memory = ScriptedMemory()
    historian = Historian(memory)
    for test_id in ("TK-DUP-ALLOCATION", "TK-PAID-NO-SEAT"):
        required = sorted(REQUIRED_FIXES[test_id])
        historian.retain_verified("seed", execute(test_id, [], 42), execute(test_id, required, 42))
    llm = RecordingLLM()
    run = Orchestrator(llm, memory).run(Decision(decision="Launch a flash sale", memory=True))
    recalled = next(e for e in run.events if e.kind == "recalled")
    fixes = recalled.data["fixes"]
    assert fixes and set(fixes) == {lesson["id"] for lesson in recalled.data["lessons"]}
    for lesson in recalled.data["lessons"]:
        assert fixes[lesson["id"]] == sorted(REQUIRED_FIXES[lesson["test_id"]])
    # The Nemesis is told the lessons, never what fixes them.
    assert llm.prompts, "the run asked a model"
    assert not any('"fixes"' in message["content"] for p in llm.prompts for message in p)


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


DEVOPS_DECISION = "Roll out a new release pipeline that deploys to a shared production environment."


def devops_run(llm, bank, **overrides):
    decision = Decision(decision=DEVOPS_DECISION, domain="devops", provider="scripted", **overrides)
    return Orchestrator(llm, bank).run(decision)


def test_a_devops_decision_gets_devops_objectives_unless_it_states_its_own():
    devops = Decision(decision=DEVOPS_DECISION, domain="devops")
    assert devops.objectives == "Keep environments, release records and artifacts consistent."
    assert Decision.model_validate(devops.model_dump()) == devops
    own = Decision(decision=DEVOPS_DECISION, domain="devops", objectives="Ship every week.")
    assert own.objectives == "Ship every week."
    for domain in ("ecommerce", "ticketing"):
        kept = Decision(decision="Launch a ticket platform", domain=domain)
        assert kept.objectives == "Keep payments and resource allocations consistent."


def test_scripted_fixes_are_exactly_the_required_sets_of_every_catalog_test():
    assert {test_id: set(fixes) for test_id, fixes in SCRIPTED_FIXES.items()} == REQUIRED_FIXES


def test_the_scripted_devops_story_ends_green_within_three_rounds_using_only_devops_tests():
    run = devops_run(ScriptedLLM(), NullMemory())
    devops_ids = [spec.id for spec in catalog("devops")]
    selected = [test_id for round_ in run.rounds for test_id in round_.attack.test_ids]
    assert run.status == "completed" and run.errors == [] and run.source == "scripted"
    assert 1 <= len(run.rounds) <= 3
    assert [round_.attack.test_ids for round_ in run.rounds] == [
        devops_ids[0:2],
        devops_ids[2:4],
        devops_ids[4:5],
    ]
    assert set(selected) <= set(devops_ids)
    # The last test already passes: the earlier rounds added the countermeasures it needs.
    assert [[result.passed for result in round_.results] for round_ in run.rounds] == [
        [False, False],
        [False, False],
        [True],
    ]
    proposed = [e.data["attack"]["test_ids"] for e in run.events if e.kind == "attack"]
    assert proposed == [round_.attack.test_ids for round_ in run.rounds]
    assert {result.test_id for result in run.final_regression} == set(selected)
    assert run.final_regression and all(result.passed for result in run.final_regression)
    assert all(result.domain == "devops" for result in run.final_regression)
    assert run.report["untested"] == [] and run.report["unresolved"] == []
    story = json.dumps([c.model_dump() for r in run.rounds for c in r.consequences]).lower()
    assert "on-call engineer" in story and "payment" not in story and "customer" not in story


def test_a_memory_on_devops_run_recalls_the_lessons_other_domains_retained():
    memory = ScriptedMemory()
    historian = Historian(memory)
    for spec in [*catalog("ecommerce"), *catalog("ticketing")]:
        required = sorted(REQUIRED_FIXES[spec.id])
        failure, resolution = execute(spec.id, [], 42), execute(spec.id, required, 42)
        historian.retain_verified("seeding", failure, resolution)
    seeded = len(memory.experiences)
    llm = RecordingLLM()
    run = devops_run(llm, memory, memory=True)
    shared = {spec.failure_class for spec in catalog("devops")}
    assert len(shared) == 5
    assert shared <= {lesson["failure_class"] for lesson in run.lessons}
    assert len(run.lessons) == seeded
    assert {lesson["domain"] for lesson in run.lessons} == {"ecommerce", "ticketing"}
    assert all(lesson["lesson"] == LESSONS[lesson["failure_class"]] for lesson in run.lessons)
    payloads = [json.loads(prompt[1]["content"]) for prompt in llm.prompts]
    for nemesis in [payload for payload in payloads if payload["role"] == "Nemesis"]:
        assert shared <= {lesson["failure_class"] for lesson in nemesis["recalled_lessons"]}
    assert run.retained and all(name.startswith("DO-") for name in run.retained)
