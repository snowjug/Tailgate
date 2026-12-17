import ast
from pathlib import Path

import pytest
from hindsight_fake import FakeHindsight, Unavailable

from tailgate.agents.historian import Historian
from tailgate.config import Settings
from tailgate.memory.hindsight import BANK_CONFIG, DIRECTIVE, HindsightMemory
from tailgate.memory.models import experience_id
from tailgate.verifier.catalog import LESSONS, REQUIRED_FIXES
from tailgate.verifier.engine import execute

BANK = "tg-test-vault"


class Ticking:
    """A clock that moves 0.25 s with every reading, so each call's latency is exactly 250 ms."""

    def __init__(self):
        self.now = 0.0

    def __call__(self):
        self.now += 0.25
        return self.now


def seeded_bank(clock=None) -> tuple[FakeHindsight, HindsightMemory]:
    client = FakeHindsight()
    memory = HindsightMemory(BANK, Settings(), client=client, clock=clock or Ticking())
    memory.create_bank()
    for test_id in ("EC-RESERVATION-EXPIRY", "EC-LOAD-TIMEOUT"):
        failure = execute(test_id, [], 7)
        resolution = execute(test_id, sorted(REQUIRED_FIXES[test_id]), 7)
        Historian(memory).retain_verified("run-1", failure, resolution)
    memory.drain_operations()
    return client, memory


def test_the_overview_shows_what_was_retained_with_its_provenance_and_the_bank_setup():
    client, memory = seeded_bank()
    overview = memory.overview()
    failure = execute("EC-RESERVATION-EXPIRY", [], 7)
    lessons = {lesson.document_id: lesson for lesson in overview.lessons}
    assert set(lessons) == {
        experience_id(failure),
        experience_id(execute("EC-LOAD-TIMEOUT", [], 7)),
    }
    lesson = lessons[experience_id(failure)]
    assert lesson.tags == ["verified", "ecommerce", "async-payment-after-reservation-expiry"]
    assert (lesson.test_id, lesson.run_id, lesson.seed) == ("EC-RESERVATION-EXPIRY", "run-1", 7)
    assert (lesson.domain, lesson.failure_class) == (
        "ecommerce",
        "async-payment-after-reservation-expiry",
    )
    assert lesson.lesson == LESSONS["async-payment-after-reservation-expiry"]
    assert lesson.created_at and lesson.facts
    assert overview.bank == BANK and overview.bank_exists and not overview.truncated
    assert overview.missions.reflect == BANK_CONFIG["reflect_mission"]
    assert overview.missions.retain == BANK_CONFIG["retain_mission"]
    assert overview.missions.observations == BANK_CONFIG["observations_mission"]
    assert overview.settings.observations_enabled is True and overview.settings.skepticism == 5
    [directive] = overview.directives
    assert (directive.name, directive.content, directive.priority) == (
        "verified-only",
        DIRECTIVE,
        10,
    )
    counts = overview.counts
    assert (counts.documents, counts.verified_lessons, counts.unverified_in_bank) == (2, 2, 0)
    assert counts.facts == 4 and counts.observations == 0


def test_only_verified_documents_become_lessons_and_the_rest_are_counted_but_never_shown():
    client, memory = seeded_bank()
    client.add_document("doc-hypothesis", ["hypothetical"], {"lesson": "SHIP-UNTESTED"}, ["FACT-A"])
    client.add_document(
        "doc-mixed", ["verified", "hypothetical", "ecommerce"], {"lesson": "MIXED"}, ["FACT-B"]
    )
    client.add_document("doc-untagged", None, {"lesson": "UNTAGGED"}, ["FACT-C"])
    client.add_observation("obs-bad", "UNVERIFIED-OBSERVATION", ["hypothetical"], [])
    client.add_observation("obs-mixed", "MIXED-OBSERVATION", ["verified", "hypothetical"], [])
    overview = memory.overview()
    counts = overview.counts
    assert (counts.documents, counts.verified_lessons, counts.unverified_in_bank) == (5, 2, 3)
    assert (counts.observations, counts.verified_observations) == (2, 0)
    assert counts.unverified_observations == 2
    payload = overview.model_dump_json()
    hidden = ["doc-hypothesis", "doc-mixed", "doc-untagged", "SHIP-UNTESTED", "MIXED", "UNTAGGED"]
    hidden += ["FACT-A", "FACT-B", "FACT-C", "obs-bad", "obs-mixed", "UNVERIFIED-OBSERVATION"]
    for text in hidden:
        assert text not in payload, text


def test_observations_link_back_to_the_documents_they_were_consolidated_from():
    client, memory = seeded_bank()
    first, second = sorted(client.stored)
    tags = ["verified", "ecommerce", "capacity-overload"]
    client.add_observation(
        "obs-1", "Bound admission.", tags, [f"{first}-fact-0", f"{second}-fact-1"]
    )
    client.add_observation("obs-2", "Retracted claim.", tags, [f"{first}-fact-0"])
    next(unit for unit in client.units if unit.id == "obs-2").state = "invalidated"
    client.units[0].state = "invalidated"
    overview = memory.overview()
    [observation] = overview.observations
    assert observation.id == "obs-1" and observation.text == "Bound admission."
    assert observation.source_document_ids == [first, second]
    assert (observation.source_facts, observation.proof_count) == (2, 2)
    linked = {
        lesson.document_id for lesson in overview.lessons if "obs-1" in lesson.observation_ids
    }
    assert linked == {first, second}
    assert overview.counts.facts == 3, "an invalidated fact is not counted"


def test_a_bank_that_does_not_exist_yet_is_reported_not_raised():
    memory = HindsightMemory(BANK, Settings(), client=FakeHindsight(exists=False), clock=Ticking())
    overview = memory.overview()
    assert not overview.bank_exists and overview.lessons == [] and overview.directives == []
    assert overview.counts.documents == 0
    [operation] = overview.operations
    assert operation.op == "overview" and operation.ok is False
    assert operation.error == "NotFound (HTTP 404)"


def test_any_other_failure_propagates_and_is_recorded_without_the_providers_message():
    client = FakeHindsight(exists=True)
    client.failures["list_documents"] = Unavailable("provider-secret-body")
    memory = HindsightMemory(BANK, Settings(), client=client, clock=Ticking())
    with pytest.raises(Unavailable):
        memory.overview()
    failed = memory.operations[-1]
    assert failed.op == "overview" and failed.error == "Unavailable (HTTP 503)"
    assert "provider-secret-body" not in failed.model_dump_json()


def test_every_read_is_recorded_as_an_operation_with_its_measured_latency():
    client, memory = seeded_bank()
    overview = memory.overview()
    assert [op.op for op in overview.operations] == ["overview"] * 4
    assert all(op.source == "hindsight" and op.bank == BANK and op.ok for op in overview.operations)
    assert [op.latency_ms for op in overview.operations] == [250] * 4
    assert [op.results for op in overview.operations] == [None, 1, 2, 4]
    assert "2 of 2" in overview.operations[2].detail and "4 of 4" in overview.operations[3].detail
    assert memory.drain_operations() == overview.operations, "the adapter keeps the same records"


def test_the_overview_only_calls_read_methods_of_the_client():
    client, memory = seeded_bank()
    client.calls.clear()
    memory.overview()
    assert client.calls == ["get_bank_config", "list_directives", "list_documents", "list_memories"]
    reads = {"get_bank_config", "list_directives", "documents", "list_documents", "list_memories"}
    tree = ast.parse(Path("tailgate/memory/hindsight.py").read_text())
    method = next(
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.FunctionDef) and node.name == "overview"
    )
    used = set()
    for node in ast.walk(method):
        if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Attribute):
            if node.value.attr in {"client", "documents"}:
                used.add(node.attr)
    assert used == reads


def test_long_listings_are_read_in_pages_and_reported_when_cut_short(monkeypatch):
    client = FakeHindsight(exists=True)
    for index in range(230):
        client.add_document(f"doc-{index:03d}", ["verified", "ecommerce"], {"lesson": "x"})
    memory = HindsightMemory(BANK, Settings(), client=client, clock=Ticking())
    whole = memory.overview()
    assert len(whole.lessons) == 230 and not whole.truncated
    assert client.calls.count("list_documents") == 3
    monkeypatch.setattr("tailgate.memory.hindsight.MAX_DOCUMENTS", 150)
    cut = memory.overview()
    assert len(cut.lessons) == 150 and cut.truncated
    assert cut.counts.documents == 230
