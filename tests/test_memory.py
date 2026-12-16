from types import SimpleNamespace

import pytest

from tailgate.agents.historian import Historian
from tailgate.config import Settings
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.null import NullMemory
from tailgate.verifier.catalog import REQUIRED_FIXES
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
