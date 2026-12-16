import json
import time
from pathlib import Path
from uuid import uuid4

import pytest

from tailgate.agents.historian import Historian
from tailgate.config import Settings
from tailgate.memory.hindsight import HindsightMemory
from tailgate.verifier.catalog import REQUIRED_FIXES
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
