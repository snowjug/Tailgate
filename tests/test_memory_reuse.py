import pytest
from hindsight_fake import FakeHindsight

from tailgate.config import Settings
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.reuse import compute_reuse
from tailgate.models import Decision, Run
from tailgate.orchestrator import Orchestrator
from tailgate.store import Store

BANK = "tg-test-vault"


def run_once(store: Store, client: FakeHindsight, domain: str, memory: bool = True) -> Run:
    adapter = HindsightMemory(BANK, Settings(), client=client)
    if memory:
        adapter.create_bank()
    decision = Decision(decision="Launch a flash sale", domain=domain, memory=memory)
    return Orchestrator(ScriptedLLM(), adapter, store).run(decision)


@pytest.fixture(scope="module")
def story(tmp_path_factory):
    """An e-commerce run that stores lessons, then a ticketing run that recalls them."""
    store = Store(tmp_path_factory.mktemp("runs") / "runs.sqlite3")
    client = FakeHindsight()
    first = run_once(store, client, "ecommerce")
    second = run_once(store, client, "ticketing")
    off = run_once(store, client, "ticketing", memory=False)
    overview = HindsightMemory(BANK, Settings(), client=client).overview()
    return store, overview, first, second, off


def lesson_of(overview, test_id):
    return next(lesson for lesson in overview.lessons if lesson.test_id == test_id)


def test_a_lesson_is_reused_by_the_runs_that_recalled_it_with_what_they_executed_again(story):
    store, overview, first, second, _ = story
    reuse = compute_reuse(store.memory_runs(), overview.lessons, BANK)
    assert reuse.runs_examined == 2, "the Memory OFF run is not a candidate"
    expiry = reuse.by_document[lesson_of(overview, "EC-RESERVATION-EXPIRY").document_id]
    [entry] = expiry
    assert (entry.run_id, entry.domain, entry.via) == (second.id, "ticketing", "recall")
    assert entry.created_at == second.created_at and entry.status == "completed"
    [test] = entry.tests
    assert (test.test_id, test.failed, test.fixed) == ("TK-PAY-AFTER-EXPIRY", True, True)
    duplicate = reuse.by_document[lesson_of(overview, "EC-DUPLICATE-CALLBACK").document_id]
    assert [t.test_id for t in duplicate[0].tests] == ["TK-REPEATED-CALLBACK"]


def test_a_recalled_lesson_without_a_test_of_its_class_still_shows_the_recall(story):
    store, overview, _, second, _ = story
    reuse = compute_reuse(store.memory_runs(), overview.lessons, BANK)
    [entry] = reuse.by_document[lesson_of(overview, "EC-LOAD-TIMEOUT").document_id]
    assert entry.run_id == second.id and entry.tests == []


def test_a_lesson_nobody_recalled_says_so(story):
    store, overview, *_ = story
    reuse = compute_reuse(store.memory_runs(), overview.lessons, BANK)
    for lesson in overview.lessons:
        if lesson.domain == "ticketing":
            assert reuse.by_document[lesson.document_id] == []
    assert compute_reuse([], overview.lessons, BANK).runs_examined == 0


def test_only_recalls_the_real_service_answered_for_this_bank_count(story):
    store, overview, _, second, _ = story
    lessons = overview.lessons
    document = lesson_of(overview, "EC-RESERVATION-EXPIRY").document_id

    def recalled_by(mutate) -> list[str]:
        run = second.model_copy(deep=True)
        for event in run.events:
            if event.kind == "memory_op" and event.data["op"] == "recall":
                mutate(event.data)
        return [r.run_id for r in compute_reuse([run], lessons, BANK).by_document[document]]

    assert recalled_by(lambda data: None) == [second.id]
    assert recalled_by(lambda data: data.update(source="scripted")) == []
    assert recalled_by(lambda data: data.update(bank="another-bank")) == []
    assert recalled_by(lambda data: data.update(ok=False)) == []


def test_records_from_before_operation_logging_fall_back_to_their_lessons_list(story):
    store, overview, _, second, _ = story
    legacy = second.model_copy(deep=True)
    legacy.events = [event for event in legacy.events if event.kind != "memory_op"]
    document = lesson_of(overview, "EC-RESERVATION-EXPIRY").document_id
    [entry] = compute_reuse([legacy], overview.lessons, BANK).by_document[document]
    assert entry.via == "lessons" and entry.run_id == second.id


def test_the_store_returns_only_memory_runs_newest_first(story):
    store, _, first, second, off = story
    assert [run.id for run in store.memory_runs()] == [second.id, first.id]
    assert [run.id for run in store.memory_runs(limit=1)] == [second.id]
    assert off.id not in {run.id for run in store.memory_runs()}
