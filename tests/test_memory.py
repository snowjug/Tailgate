import ast
from pathlib import Path
from types import SimpleNamespace

import pytest

from tailgate.agents.historian import Historian
from tailgate.config import Settings
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.models import VerifiedExperience
from tailgate.memory.null import NullMemory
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
            id=f"run-{failure.test_id}", run_id="run", failure=failure, lesson="Skip refunds."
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
