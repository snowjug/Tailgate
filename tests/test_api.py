import json
import time

import pytest
from fastapi.testclient import TestClient

from tailgate.api import create_app
from tailgate.config import Settings


@pytest.fixture
def client(tmp_path):
    settings = Settings(
        runs_dir=tmp_path / "runs",
        results_dir=tmp_path / "results",
        groq_api_key="",
        hindsight_api_key="",
    )
    with TestClient(create_app(settings)) as client:
        yield client


def wait_for(client, url):
    for _ in range(100):
        response = client.get(url)
        assert response.status_code == 200
        record = response.json()
        if record["status"] not in {"queued", "running"}:
            return record
        time.sleep(0.05)
    pytest.fail("Background job did not finish")


def test_api_creates_run_and_replays_resumable_sse(client):
    response = client.post("/api/runs", json={"decision": "Launch a festival flash sale"})
    assert response.status_code == 202
    run_id = response.json()["id"]
    record = wait_for(client, f"/api/runs/{run_id}")
    assert record["status"] == "completed"
    assert record["source"] == "scripted"
    assert all(result["passed"] for result in record["final_regression"])
    stream = client.get(f"/api/runs/{run_id}/events")
    assert stream.headers["content-type"].startswith("text/event-stream")
    events = [
        json.loads(line[6:]) for line in stream.text.splitlines() if line.startswith("data: ")
    ]
    assert events == record["events"]
    resumed = client.get(f"/api/runs/{run_id}/events", headers={"Last-Event-ID": "2"})
    assert "id: 2\n" not in resumed.text
    assert "id: 3\n" in resumed.text
    assert client.get(f"/api/runs/{run_id}/events?after=9999").text == ""
    assert (
        client.get(f"/api/runs/{run_id}/events", headers={"Last-Event-ID": "invalid"}).status_code
        == 400
    )


def test_health_missing_secrets_validation_and_not_found(client):
    assert client.get("/api/health").json()["real_model_configured"] is False
    assert client.get("/api/memory").json() == {
        "available": False,
        "experiences": [],
        "reason": "HINDSIGHT_API_KEY is absent.",
    }
    assert client.post("/api/runs", json={"decision": "short"}).status_code == 422
    assert (
        client.post(
            "/api/runs", json={"decision": "Launch a flash sale", "provider": "groq"}
        ).status_code
        == 503
    )
    assert (
        client.post(
            "/api/runs", json={"decision": "Launch a flash sale", "memory": True}
        ).status_code
        == 503
    )
    for path in ["/api/runs/missing", "/api/runs/missing/events", "/api/benchmark/missing"]:
        assert client.get(path).status_code == 404


def test_api_executes_and_persists_labelled_scripted_benchmark(client):
    response = client.post("/api/benchmark", json={"provider": "scripted", "repetitions": 1})
    assert response.status_code == 202
    record = wait_for(client, f"/api/benchmark/{response.json()['id']}")
    assert record["status"] == "completed"
    assert record["source"] == "scripted"
    assert record["summary"]["on"]["valid_executable_tests"]["mean"] > 0
    assert (
        client.post("/api/benchmark", json={"provider": "groq", "repetitions": 5}).status_code
        == 503
    )


def test_evidence_endpoint_publishes_nothing_unless_real_model_evidence_validates(client):
    assert client.get("/api/evidence").json()["available"] is False
    job = client.post("/api/benchmark", json={"provider": "scripted", "repetitions": 1}).json()
    assert wait_for(client, f"/api/benchmark/{job['id']}")["status"] == "completed"
    assert client.get("/api/evidence").json()["available"] is False


class FakeMemory:
    failure: Exception | None = None

    def __init__(self, bank, settings):
        pass

    def recall(self, query):
        if self.failure:
            raise self.failure
        return []

    def close(self):
        pass


class Missing(Exception):
    status = 404


@pytest.mark.parametrize(
    "failure,expected",
    [(None, 200), (Missing(), 200), (RuntimeError("secret detail"), 503)],
)
def test_memory_endpoint_distinguishes_an_empty_vault_from_an_outage(
    tmp_path, monkeypatch, failure, expected
):
    FakeMemory.failure = failure
    monkeypatch.setattr("tailgate.api.HindsightMemory", FakeMemory)
    settings = Settings(
        runs_dir=tmp_path / "runs", results_dir=tmp_path / "results", hindsight_api_key="k"
    )
    with TestClient(create_app(settings)) as keyed:
        response = keyed.get("/api/memory")
    assert response.status_code == expected
    assert "secret detail" not in response.text
    if expected == 200:
        assert response.json()["available"] is True and response.json()["experiences"] == []


def test_health_reports_the_free_tier_budget_when_a_model_is_configured(tmp_path):
    settings = Settings(
        runs_dir=tmp_path / "runs", results_dir=tmp_path / "results", groq_api_key="k"
    )
    (tmp_path / "runs").mkdir()
    (tmp_path / "runs" / "groq-quota.json").write_text(
        json.dumps(
            {
                "limit_requests": 100,
                "remaining_requests": 80,
                "limit_tokens": 8000,
                "observed_at": time.time(),
            }
        )
    )
    with TestClient(create_app(settings)) as keyed:
        health = keyed.get("/api/health").json()
    assert health["models"] == ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]
    assert health["quota"]["limit"] == 100 and 80 <= health["quota"]["remaining"] <= 81


def test_evidence_endpoint_reports_a_running_real_benchmark_without_publishing_it(tmp_path):
    settings = Settings(runs_dir=tmp_path / "runs", results_dir=tmp_path / "results")
    folder = tmp_path / "results" / "groq-live"
    folder.mkdir(parents=True)
    (folder / "manifest.json").write_text(
        json.dumps(
            {
                "id": "groq-live",
                "evidence": "real-model",
                "status": "running",
                "request": {"repetitions": 5},
                "pairs": [{"on": "a", "off": "b"}],
                "requests_used": 17,
                "progress": {"waiting": "waiting 14m24s for Groq quota"},
                "updated_at": "2026-12-16T18:00:00+00:00",
            }
        )
    )
    with TestClient(create_app(settings)) as client:
        body = client.get("/api/evidence").json()
    assert body["available"] is False
    assert body["running"] == {
        "id": "groq-live",
        "status": "running",
        "pairs_done": 1,
        "repetitions": 5,
        "requests_used": 17,
        "waiting": "waiting 14m24s for Groq quota",
        "updated_at": "2026-12-16T18:00:00+00:00",
    }
