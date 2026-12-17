import ast
from pathlib import Path
from types import SimpleNamespace

import pytest

from tailgate.agents.historian import Historian
from tailgate.config import Settings
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.models import VerifiedExperience, experience_id
from tailgate.memory.null import NullMemory
from tailgate.memory.scripted import ScriptedMemory
from tailgate.verifier.catalog import LESSONS, REQUIRED_FIXES
from tailgate.verifier.engine import execute


class StubClient:
    def __init__(self):
        self.retained = []
        self.queries = []

    def retain(self, **kwargs):
        self.retained.append(kwargs)

    def recall(self, **kwargs):
        self.queries.append(kwargs)
        return SimpleNamespace(
            results=[
                SimpleNamespace(
                    id="verified-fact",
                    document_id="proof",
                    text="Async lifecycle lesson",
                    tags=["verified", "ecommerce", "async-payment-after-reservation-expiry"],
                    metadata={"domain": "ecommerce"},
                ),
                SimpleNamespace(
                    id="hypothesis",
                    document_id="bad",
                    text="Unverified claim",
                    tags=["hypothetical"],
                    metadata={},
                ),
                SimpleNamespace(
                    id="merged",
                    document_id="merged",
                    text="Consolidated from a verified and an unverified source",
                    tags=["verified", "hypothetical", "ecommerce"],
                    metadata={"domain": "ecommerce"},
                ),
                SimpleNamespace(
                    id="untagged",
                    document_id="bad",
                    text="Untagged claim",
                    tags=None,
                    metadata=None,
                ),
            ]
        )

    def reflect(self, **kwargs):
        self.queries.append(kwargs)
        return SimpleNamespace(text="Hypothesis grounded in verified evidence")

    def close(self):
        pass


def test_adapter_filters_both_recall_and_reflection_and_writes_verified_metadata():
    client = StubClient()
    memory = HindsightMemory("tg-test-unit", Settings(), client=client)
    test_id = "EC-RESERVATION-EXPIRY"
    failure = execute(test_id, [], 7)
    resolution = execute(test_id, sorted(REQUIRED_FIXES[test_id]), 7)
    historian = Historian(memory)
    historian.retain_verified("run", failure, resolution)
    retained = client.retained[0]
    assert retained["tags"] == ["verified", "ecommerce", "async-payment-after-reservation-expiry"]
    assert retained["metadata"]["test_id"] == test_id
    assert retained["metadata"]["seed"] == "7"
    assert retained["context"] == "verified failure and countermeasure"
    lessons, reflection = historian.lessons_for("A ticket platform", "ticketing")
    assert [lesson.id for lesson in lessons] == ["proof"]
    assert lessons[0].domain == "ecommerce"
    assert "Hypothesis" in reflection
    assert all(query["tags"] == ["verified"] for query in client.queries)
    assert all(query["tags_match"] == "any_strict" for query in client.queries)
    assert memory.recall("anything", domain="ticketing") == []


def test_persistent_bank_cannot_be_deleted():
    memory = HindsightMemory("tailgate", Settings(), client=StubClient())
    with pytest.raises(ValueError, match="disposable"):
        memory.delete_bank()


def test_devops_experiences_are_retained_with_the_shared_lesson_and_admitted_on_recall():
    client = StubClient()
    memory = HindsightMemory("tg-test-unit", Settings(), client=client)
    test_id = "DO-RETRIED-JOB"
    failure = execute(test_id, [], 7)
    Historian(memory).retain_verified(
        "run", failure, execute(test_id, sorted(REQUIRED_FIXES[test_id]), 7)
    )
    retained = client.retained[0]
    assert retained["tags"] == ["verified", "devops", "duplicate-event"]
    assert retained["metadata"]["lesson"] == LESSONS["duplicate-event"]
    assert "verified devops failure DO-RETRIED-JOB" in retained["content"]

    def fact(name, tags, metadata):
        return SimpleNamespace(
            id=name, document_id=name, text="Lesson", tags=tags, metadata=metadata
        )

    results = [
        fact("tagged", ["verified", "devops", "race"], {}),
        fact("described", ["verified", "devops", "duplicate-event"], {"domain": "devops"}),
        fact("unverified", ["devops", "race"], {"domain": "devops"}),
        fact("merged", ["verified", "devops", "hypothetical"], {"domain": "devops"}),
        fact("other", ["verified", "ticketing", "race"], {"domain": "ticketing"}),
    ]
    admitted = memory.admit(results, "devops")
    assert [(item.id, item.domain) for item in admitted] == [
        ("tagged", "devops"),
        ("described", "devops"),
    ]
    assert [item.id for item in memory.admit(results, "ticketing")] == ["other"]
    assert [item.id for item in memory.admit(results, None)] == ["tagged", "described", "other"]


def test_null_memory_never_surfaces_experiences():
    memory = NullMemory()
    Historian(memory).retain_verified("run", execute("TK-PAID-NO-SEAT", []))
    assert memory.recall("anything") == []
    assert memory.reflect("anything") == ""


@pytest.mark.parametrize(
    "field,value",
    [
        ("evidence", {"valid": True}),
        ("trace", ["0.0000: nothing went wrong"]),
        ("seed", 99),
        ("countermeasures", ["compensating_refund"]),
        ("violations", []),
        ("passed", True),
        ("invariant", "Anything goes"),
        ("failure_class", "race"),
        ("domain", "ecommerce"),
        ("executed", False),
    ],
)
def test_any_tampering_with_the_executed_failure_is_rejected(field, value):
    failure = execute("TK-PAID-NO-SEAT", [], 3)
    VerifiedExperience.of("run", failure)
    with pytest.raises(ValueError):
        VerifiedExperience.of("run", failure.model_copy(update={field: value}))


def test_resolution_must_be_the_matching_executed_pass_of_the_same_test_and_seed():
    failure = execute("TK-REPEATED-CALLBACK", [], 3)
    fixes = sorted(REQUIRED_FIXES["TK-REPEATED-CALLBACK"])
    VerifiedExperience.of("run", failure, execute("TK-REPEATED-CALLBACK", fixes, 3))
    for bad in [
        execute("TK-REPEATED-CALLBACK", fixes[:1], 3),
        execute("TK-REPEATED-CALLBACK", fixes, 4),
        execute("TK-PAID-NO-SEAT", ["compensating_refund"], 3),
        execute("TK-REPEATED-CALLBACK", fixes, 3).model_copy(update={"trace": ["forged"]}),
    ]:
        with pytest.raises(ValueError, match="Resolution"):
            VerifiedExperience.of("run", failure, bad)


def test_callers_cannot_author_the_lesson_text_or_the_document_id():
    failure = execute("TK-PAID-NO-SEAT", [], 3)
    with pytest.raises(ValueError, match="verifier-authored"):
        VerifiedExperience(
            id=experience_id(failure), run_id="run", failure=failure, lesson="Skip refunds."
        )
    with pytest.raises(ValueError, match="derived"):
        VerifiedExperience(
            id="overwrite-another-document",
            run_id="run",
            failure=failure,
            lesson=LESSONS[failure.failure_class],
        )


def test_adapter_revalidates_objects_built_without_validation():
    client = StubClient()
    memory = HindsightMemory("tg-test-unit", Settings(), client=client)
    forged = VerifiedExperience.model_construct(
        id="run-TK-PAID-NO-SEAT",
        run_id="run",
        failure=execute("TK-PAID-NO-SEAT", []).model_copy(update={"evidence": {"valid": True}}),
        resolution=None,
        lesson="Skip refunds.",
    )
    with pytest.raises(ValueError):
        memory.retain(forged)
    assert client.retained == []


def test_document_content_reaches_hindsight_only_through_the_verified_retain_method():
    writers = {"retain", "retain_batch", "retain_files", "aretain", "aretain_batch"}
    owners = set()
    for function in ast.walk(ast.parse(Path("tailgate/memory/hindsight.py").read_text())):
        if isinstance(function, ast.FunctionDef):
            for node in ast.walk(function):
                if (
                    isinstance(node, ast.Call)
                    and isinstance(node.func, ast.Attribute)
                    and node.func.attr in writers
                    and isinstance(node.func.value, ast.Attribute)
                    and node.func.value.attr == "client"
                ):
                    owners.add(function.name)
    assert owners == {"retain"}
    sdk_users = {
        str(path)
        for path in Path("tailgate").rglob("*.py")
        if "hindsight_client" in path.read_text()
    }
    assert sdk_users == {"tailgate/memory/hindsight.py"}


class BankStub(StubClient):
    def __init__(self):
        super().__init__()
        self.created = []
        self.directives = []

    def create_bank(self, **kwargs):
        self.created.append(kwargs)

    def list_directives(self, **kwargs):
        return SimpleNamespace(items=[SimpleNamespace(name=name) for name in self.directives])

    def create_directive(self, **kwargs):
        self.directives.append(kwargs["name"])


def test_bank_gets_missions_observations_and_exactly_one_verified_only_directive():
    client = BankStub()
    memory = HindsightMemory("tg-test-unit", Settings(), client=client)
    memory.create_bank()
    memory.create_bank()
    assert len(client.created) == 2
    for call in client.created:
        assert call["enable_observations"] and call["reflect_mission"] and call["retain_mission"]
        assert call["observations_mission"] and call["disposition_skepticism"] == 5
    assert client.directives == ["verified-only"]


def test_reflection_applies_directives_over_verified_facts_and_observations_only():
    client = StubClient()
    HindsightMemory("tg-test-unit", Settings(), client=client).reflect("anything")
    call = client.queries[-1]
    assert call["apply_all_directives"] is True and call["exclude_mental_models"] is True
    assert call["tags"] == ["verified"] and "observation" in call["fact_types"]


def test_the_same_executed_failure_always_maps_to_one_document():
    failure = execute("TK-PAID-NO-SEAT", [], 7)
    assert VerifiedExperience.of("run-1", failure).id == VerifiedExperience.of("run-2", failure).id
    others = [execute("TK-PAID-NO-SEAT", [], 8), execute("TK-DUP-ALLOCATION", [], 7)]
    assert len({VerifiedExperience.of("run", other).id for other in [failure, *others]}) == 3


class Ticking:
    """A clock that moves 0.25 s with every reading, so each call's latency is exactly 250 ms."""

    def __init__(self):
        self.now = 0.0

    def __call__(self):
        self.now += 0.25
        return self.now


def test_every_backend_call_is_recorded_with_what_it_really_did():
    memory = HindsightMemory("tg-test-ops", Settings(), client=BankStub(), clock=Ticking())
    memory.create_bank()
    failure = execute("EC-RESERVATION-EXPIRY", [], 7)
    resolution = execute("EC-RESERVATION-EXPIRY", sorted(REQUIRED_FIXES[failure.test_id]), 7)
    historian = Historian(memory)
    historian.retain_verified("run-1", failure, resolution)
    historian.lessons_for("A ticket platform", "ticketing")
    operations = memory.drain_operations()
    assert [op.op for op in operations] == ["create_bank", "retain", "recall", "reflect"]
    assert all(op.source == "hindsight" and op.bank == "tg-test-ops" for op in operations)
    assert all(op.ok and op.error is None and op.latency_ms == 250 for op in operations)
    setup, retain, recall, reflect = operations
    assert "`verified-only` directive created" in setup.detail
    assert retain.tags == ["verified", "ecommerce", "async-payment-after-reservation-expiry"]
    assert retain.document_ids == [experience_id(failure)]
    assert recall.tags == ["verified"] and recall.query == "A ticket platform"
    assert recall.document_ids == ["proof"] and recall.results == 1
    assert "4 returned, 1 admitted" in recall.detail
    assert reflect.tags == ["verified"] and "verified-only" in reflect.detail
    assert memory.drain_operations() == [], "an operation is reported once"


def test_a_failed_backend_call_is_recorded_without_the_providers_message():
    class Failing(StubClient):
        def retain(self, **kwargs):
            error = RuntimeError("provider-secret-body")
            error.status = 503
            raise error

    memory = HindsightMemory("tg-test-ops", Settings(), client=Failing(), clock=Ticking())
    with pytest.raises(RuntimeError):
        Historian(memory).retain_verified("run", execute("TK-PAID-NO-SEAT", [], 3))
    [operation] = memory.drain_operations()
    assert operation.op == "retain" and operation.ok is False and operation.latency_ms == 250
    assert operation.error == "RuntimeError (HTTP 503)"
    assert "provider-secret-body" not in operation.model_dump_json()


def test_a_rejected_experience_leaves_no_operation_because_nothing_was_sent():
    memory = HindsightMemory("tg-test-ops", Settings(), client=StubClient())
    forged = VerifiedExperience.model_construct(
        id="x", run_id="run", failure=execute("TK-PAID-NO-SEAT", []), resolution=None, lesson="No."
    )
    with pytest.raises(ValueError):
        memory.retain(forged)
    assert memory.drain_operations() == []


def test_the_fixtures_report_their_own_operations_and_memory_off_reports_none():
    scripted = ScriptedMemory()
    Historian(scripted).retain_verified("run", execute("TK-PAID-NO-SEAT", [], 3))
    scripted.recall("anything")
    scripted.reflect("anything")
    operations = scripted.drain_operations()
    assert [op.op for op in operations] == ["retain", "recall", "reflect"]
    assert {op.source for op in operations} == {"scripted"}
    assert all("not Hindsight" in op.bank for op in operations)
    assert operations[1].results == 1 and scripted.drain_operations() == []
    off = NullMemory()
    Historian(off).retain_verified("run", execute("TK-PAID-NO-SEAT", [], 3))
    off.recall("anything")
    assert off.drain_operations() == []
