import json
import time
from pathlib import Path
from uuid import uuid4

import pytest
from groq_mock import MockGroq, groq

from tailgate.agents.historian import Historian
from tailgate.benchmark import Backends, BenchmarkRequest, run_pair
from tailgate.config import Settings
from tailgate.memory.hindsight import HindsightMemory
from tailgate.models import Run
from tailgate.verifier.catalog import LESSONS, REQUIRED_FIXES
from tailgate.verifier.engine import execute

pytestmark = pytest.mark.live


def test_real_hindsight_roundtrip_and_unverified_exclusion():
    settings = Settings()
    if not settings.hindsight_api_key.get_secret_value():
        pytest.skip("HINDSIGHT_API_KEY is absent")
    bank = f"tg-test-{uuid4().hex}"
    memory = HindsightMemory(bank, settings)
    try:
        memory.create_bank()
        test_id = "EC-RESERVATION-EXPIRY"
        failure = execute(test_id, [], 42)
        resolution = execute(test_id, sorted(REQUIRED_FIXES[test_id]), 42)
        identifier = Historian(memory).retain_verified(bank, failure, resolution)
        stored = memory.drain_operations()
        assert [op.op for op in stored] == ["create_bank", "retain"]
        assert stored[1].document_ids == [identifier] and stored[1].bank == bank
        assert stored[1].tags == ["verified", "ecommerce", "async-payment-after-reservation-expiry"]
        memory.client.retain(
            bank_id=bank,
            document_id="unverified",
            content="UNVERIFIED-QUARTZ: ticket payments can safely ignore expired reservations.",
            context="Unverified hypothesis, never executed",
            tags=["hypothetical"],
            retain_async=False,
        )
        memory.close()
        memory = HindsightMemory(bank, settings)
        query = "What did the synthetic verifier prove about payment after reservation expiry?"
        recalled = []
        for _ in range(6):
            recalled = memory.recall(query)
            if recalled:
                break
            time.sleep(2)
        assert recalled, "Executed experience must round-trip through real Hindsight"
        assert any(item.id == identifier for item in recalled)
        assert all(item.id != "unverified" for item in recalled)
        assert all("UNVERIFIED-QUARTZ" not in item.text for item in recalled)
        targeted = memory.recall("UNVERIFIED-QUARTZ ignore expired reservations")
        assert all(item.id != "unverified" for item in targeted)
        reflection = memory.reflect(query)
        assert reflection.strip()
        assert "UNVERIFIED-QUARTZ" not in reflection
        operations = memory.drain_operations()
        assert all(op.ok and op.source == "hindsight" and op.bank == bank for op in operations)
        assert all(op.latency_ms > 0 for op in operations), "latency is measured, not invented"
        recalls = [op for op in operations if op.op == "recall"]
        assert any(identifier in op.document_ids for op in recalls)
        assert all(op.tags == ["verified"] for op in operations)
        assert operations[-1].op == "reflect" and "verified-only" in operations[-1].detail
        evidence = {
            "source": "live-hindsight",
            "bank": bank,
            "failure": failure.model_dump(),
            "resolution": resolution.model_dump(),
            "recalled": [item.model_dump() for item in recalled],
            "targeted_recall": [item.model_dump() for item in targeted],
            "reflection": reflection,
        }
        path = Path("results/integration")
        path.mkdir(parents=True, exist_ok=True)
        (path / f"{bank}.json").write_text(json.dumps(evidence, indent=2) + "\n")
    finally:
        try:
            memory.delete_bank()
        finally:
            memory.close()


def test_real_api_transfers_verified_experience_across_runs(tmp_path):
    from fastapi.testclient import TestClient

    from tailgate.api import create_app

    settings = Settings()
    if not settings.hindsight_api_key.get_secret_value():
        pytest.skip("HINDSIGHT_API_KEY is absent")
    bank = f"tg-test-{uuid4().hex}"
    config = settings.model_copy(
        update={
            "hindsight_bank": bank,
            "runs_dir": tmp_path / "runs",
            "results_dir": tmp_path / "results",
        }
    )
    cleanup = HindsightMemory(bank, config)
    evidence = {"source": "live-hindsight-api", "agent_source": "scripted", "bank": bank}
    try:
        with TestClient(create_app(config)) as client:
            runs = []
            for domain, decision in [
                ("ecommerce", "Launch the festival flash sale"),
                ("ticketing", "Launch a ticket platform holding seats during payment"),
            ]:
                submitted = client.post(
                    "/api/runs",
                    json={
                        "decision": decision,
                        "domain": domain,
                        "memory": True,
                        "provider": "scripted",
                    },
                )
                assert submitted.status_code == 202
                run_id = submitted.json()["id"]
                deadline = time.monotonic() + 180
                while time.monotonic() < deadline:
                    run = client.get(f"/api/runs/{run_id}").json()
                    if run["status"] not in {"queued", "running"}:
                        break
                    time.sleep(0.1)
                assert run["status"] == "completed", run.get("errors", [])
                assert run["errors"] == []
                assert run["retained"]
                assert all(result["passed"] for result in run["final_regression"])
                runs.append(run)
            assert any(lesson["domain"] == "ecommerce" for lesson in runs[1]["lessons"])
            vault = client.get("/api/memory")
            assert vault.status_code == 200
            assert vault.json()["source"] == "hindsight"
            assert vault.json()["experiences"]
            evidence["runs"] = runs
            evidence["vault"] = vault.json()
            path = Path("results/integration")
            path.mkdir(parents=True, exist_ok=True)
            (path / f"{bank}-api.json").write_text(json.dumps(evidence, indent=2) + "\n")
    finally:
        try:
            cleanup.delete_bank()
        finally:
            cleanup.close()


def test_benchmark_pair_uses_a_real_hindsight_bank_with_a_mock_model_and_deletes_it(tmp_path):
    settings = Settings()
    if not settings.hindsight_api_key.get_secret_value():
        pytest.skip("HINDSIGHT_API_KEY is absent")
    identifier = f"live-pair-{uuid4().hex[:8]}"
    backends = Backends(
        "mock-transport",
        "hindsight",
        lambda seed: groq(MockGroq()),
        lambda bank: HindsightMemory(bank, settings),
    )
    folder = tmp_path / identifier
    folder.mkdir()

    def checkpoint(path, record):
        path.write_text(record.model_dump_json(indent=2) + "\n")

    pair = run_pair(
        identifier,
        folder,
        BenchmarkRequest(provider="groq", repetitions=5),
        backends,
        0,
        1,
        checkpoint,
    )
    seed = Run.model_validate_json((folder / pair["seed"]).read_text())
    on = Run.model_validate_json((folder / pair["on"]).read_text())
    off = Run.model_validate_json((folder / pair["off"]).read_text())
    assert seed.retained and on.lessons and on.retained and not on.errors
    assert {lesson["domain"] for lesson in on.lessons} == {"ecommerce"}
    assert off.lessons == [] and off.retained == []
    probe = HindsightMemory(f"tg-bench-{identifier}-0-1-on", settings)
    try:
        with pytest.raises(Exception) as gone:
            probe.recall("anything")
        assert getattr(gone.value, "status", None) == 404
    finally:
        probe.close()


def test_missions_directive_upsert_and_tagged_observations_on_a_real_bank():
    settings = Settings()
    if not settings.hindsight_api_key.get_secret_value():
        pytest.skip("HINDSIGHT_API_KEY is absent")
    bank = f"tg-test-{uuid4().hex}"
    memory = HindsightMemory(bank, settings)
    client = memory.client
    try:
        memory.create_bank()
        memory.create_bank()
        assert [d.name for d in client.list_directives(bank_id=bank).items] == ["verified-only"]
        failure = execute("TK-PAID-NO-SEAT", [], 5)
        resolution = execute("TK-PAID-NO-SEAT", ["compensating_refund"], 5)
        historian = Historian(memory)
        first = historian.retain_verified("run-a", failure, resolution)

        def stored_runs() -> set[str]:
            # Fact extraction is LLM-driven, so counts vary; the upsert shows in the metadata.
            facts = client.list_memories(bank_id=bank, document_id=first, type="world", limit=100)
            return {(item.metadata or {}).get("run_id") for item in facts.items}

        assert stored_runs() == {"run-a"}
        assert historian.retain_verified("run-b", failure, resolution) == first
        assert stored_runs() == {"run-b"}, "re-retaining the same experience must replace it"
        observations = []
        for _ in range(24):
            observations = client.recall(
                bank_id=bank, query="payment without a seat", types=["observation"]
            ).results
            if observations:
                break
            time.sleep(5)
        assert observations, "Hindsight consolidated no observations"
        assert all("verified" in (item.tags or []) for item in observations)
        reflection = memory.reflect("Which failures should a seat booking platform be tested for?")
        assert reflection.strip()
    finally:
        try:
            memory.delete_bank()
        finally:
            memory.close()


def test_overview_of_a_real_bank_returns_the_retained_experience_with_its_provenance():
    settings = Settings()
    if not settings.hindsight_api_key.get_secret_value():
        pytest.skip("HINDSIGHT_API_KEY is absent")
    bank = f"tg-test-{uuid4().hex}"
    memory = HindsightMemory(bank, settings)
    try:
        before = memory.overview()
        assert before.bank_exists is False and before.lessons == []
        memory.create_bank()
        test_id = "TK-PAID-NO-SEAT"
        failure = execute(test_id, [], 42)
        resolution = execute(test_id, ["compensating_refund"], 42)
        identifier = Historian(memory).retain_verified("run-overview", failure, resolution)
        memory.client.retain(
            bank_id=bank,
            document_id="unverified",
            content="UNVERIFIED-OVERVIEW: seats may be sold twice.",
            context="Unverified hypothesis, never executed",
            tags=["hypothetical"],
            retain_async=False,
        )
        memory.drain_operations()
        overview = memory.overview()
        assert overview.bank == bank and overview.bank_exists
        [lesson] = overview.lessons
        assert lesson.document_id == identifier
        assert set(lesson.tags) == {"verified", "ticketing", "payment-without-resource"}
        assert (lesson.test_id, lesson.run_id, lesson.seed) == (test_id, "run-overview", 42)
        assert (lesson.domain, lesson.failure_class) == ("ticketing", "payment-without-resource")
        assert lesson.lesson == LESSONS["payment-without-resource"]
        assert lesson.created_at and lesson.facts, "Hindsight extracts facts from the document"
        assert overview.counts.unverified_in_bank == 1 and overview.counts.documents == 2
        assert "UNVERIFIED-OVERVIEW" not in overview.model_dump_json()
        assert [d.name for d in overview.directives] == ["verified-only"]
        assert overview.directives[0].priority == 10
        assert overview.missions.reflect and overview.missions.retain
        assert overview.missions.observations and overview.settings.observations_enabled
        assert [op.op for op in overview.operations] == ["overview"] * 4
        assert all(
            op.ok and op.source == "hindsight" and op.bank == bank for op in overview.operations
        )
        assert all(op.latency_ms > 0 for op in overview.operations), "latency is measured"
    finally:
        try:
            memory.delete_bank()
        finally:
            memory.close()
