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
