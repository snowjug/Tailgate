"""The API with Gemini as the real provider: labelled runs, a daily-cap pause that resumes, health.

The real client, limiter, orchestrator and API run against a labelled stand-in for the endpoint."""

import time

import pytest
from fastapi.testclient import TestClient
from gemini_mock import FAKE_GEMINI_KEY, MockGemini, gemini
from groq_mock import FakeClock

from tailgate.api import create_app
from tailgate.config import Settings
from tailgate.llm.limiter import RequestLimiter

BODY = {
    "decision": "Launch a ticket platform holding seats while customers pay.",
    "provider": "gemini",
    "domain": "ticketing",
    "swarm": False,
}


def settings_for(folder, **options):
    return Settings(
        runs_dir=folder / "runs",
        results_dir=folder / "results",
        gemini_api_key=FAKE_GEMINI_KEY,
        gemini_models="primary,secondary",
        **options,
    )


def wait_for(client, url):
    for _ in range(200):
        record = client.get(url).json()
        if record["status"] not in {"queued", "running"}:
            return record
        time.sleep(0.05)
    pytest.fail("Background job did not finish")


def test_a_gemini_run_is_labelled_with_its_provider_and_the_model_that_answered(tmp_path):
    clock, mock = FakeClock(), MockGemini()
    limiter = RequestLimiter(clock=clock.time, sleep=clock.sleep, max_wait=90.0)
    app = create_app(
        settings_for(tmp_path),
        lambda record: gemini(mock, clock, limiter=limiter),
        limiter=limiter,
    )
    with TestClient(app) as client:
        created = client.post("/api/runs", json=BODY)
        assert created.status_code == 202
        assert created.json()["source"] == "gemini" and created.json()["model"] == "primary"
        done = wait_for(client, f"/api/runs/{created.json()['id']}")
    assert done["status"] == "completed" and done["request"]["provider"] == "gemini"
    models = {e["data"]["model"] for e in done["events"] if e["kind"] in {"attack", "revision"}}
    assert models == {"primary"} and limiter.requests == len(mock.requests) > 0


def test_a_gemini_run_without_a_key_is_refused_and_names_the_variable(tmp_path):
    settings = Settings(runs_dir=tmp_path / "runs", results_dir=tmp_path / "results")
    with TestClient(create_app(settings)) as client:
        refused = client.post("/api/runs", json=BODY)
        assert refused.status_code == 503
        assert refused.json()["detail"] == (
            "GEMINI_API_KEY is absent; choose the labelled scripted provider."
        )
        # Benchmarks stay with Groq: Gemini is not a benchmark provider.
        assert client.post("/api/benchmark", json={"provider": "gemini"}).status_code == 422


def test_a_run_pauses_at_the_daily_cap_and_resumes_through_the_api(tmp_path):
    """Hitting the cap is a visible, resumable pause: never a silent fallback, never a crash."""
    clock, mock = FakeClock(), MockGemini()
    limiter = RequestLimiter(
        rpm=1000,
        daily_cap=5,
        max_wait=90.0,
        clock=clock.time,
        sleep=clock.sleep,
        state_path=tmp_path / "runs" / "gemini-quota.json",
    )
    app = create_app(
        settings_for(tmp_path),
        lambda record: gemini(mock, clock, limiter=limiter),
        limiter=limiter,
    )
    with TestClient(app) as client:
        # With the Swarm narrating consequences the run takes nine requests: five, then four.
        run_id = client.post("/api/runs", json={**BODY, "swarm": True}).json()["id"]
        paused = wait_for(client, f"/api/runs/{run_id}")
        assert paused["status"] == "interrupted" and paused["completed_at"] is None
        assert paused["source"] == "gemini" and paused["errors"] == []
        wall = paused["events"][-1]
        assert wall["kind"] == "paused" and wall["data"]["reason"] == "quota"
        assert 86_000 < wall["data"]["wait_seconds"] <= 86_400
        assert "Gemini request limit reached (daily cap of 5 requests)" in wall["data"]["message"]
        assert len(mock.requests) == 5 == limiter.requests, "the cap, and not one request more"
        assert not any(event["kind"] == "completed" for event in paused["events"])

        too_soon = client.post(f"/api/runs/{run_id}/resume")
        assert too_soon.status_code == 429
        assert "The Gemini request limit needs about 24h0m0s" in too_soon.json()["detail"]
        assert too_soon.json()["detail"].endswith("Nothing was lost: resume then.")
        assert int(too_soon.headers["retry-after"]) > 90
        assert client.get(f"/api/runs/{run_id}").json()["status"] == "interrupted"
        assert len(mock.requests) == 5, "a refused resume sends nothing"

        clock.now += 86_400 + 1
        assert client.post(f"/api/runs/{run_id}/resume").status_code == 202
        done = wait_for(client, f"/api/runs/{run_id}")
    kinds = [event["kind"] for event in done["events"]]
    assert done["status"] == "completed" and kinds[-1] == "completed"
    assert kinds.count("started") == kinds.count("paused") == kinds.count("resumed") == 1
    assert done["rounds"] and all(result["passed"] for result in done["final_regression"])
    assert done["source"] == "gemini" and set(mock.models) == {"primary"}
    # The round that was in flight when the wall came is asked again; finished rounds are not.
    assert 9 <= len(mock.requests) <= 10, "the resumed run continued; it did not start over"
    assert [e["data"]["round"] for e in done["events"] if e["kind"] == "regression"] == [1, 2, 3]


def test_a_short_per_minute_wait_is_slept_through_shown_and_named_for_gemini(tmp_path):
    clock, mock = FakeClock(), MockGemini()
    limiter = RequestLimiter(rpm=3, max_wait=90.0, clock=clock.time, sleep=clock.sleep)
    app = create_app(
        settings_for(tmp_path),
        lambda record: gemini(mock, clock, limiter=limiter),
        limiter=limiter,
    )
    with TestClient(app) as client:
        run_id = client.post("/api/runs", json=BODY).json()["id"]
        done = wait_for(client, f"/api/runs/{run_id}")
    waits = [event["data"] for event in done["events"] if event["kind"] == "waiting"]
    assert done["status"] == "completed" and waits, "a per-minute wait must be visible"
    assert all(wait["reason"] == "Gemini request limits" for wait in waits)
    assert all(0 < wait["seconds"] <= 60 for wait in waits)
    assert not any(event["kind"] == "paused" for event in done["events"])


def test_a_refused_key_ends_a_run_through_the_api_with_a_clear_message(tmp_path):
    clock, mock = FakeClock(), MockGemini(key="the-key-google-knows")
    limiter = RequestLimiter(clock=clock.time, sleep=clock.sleep, max_wait=90.0)
    app = create_app(
        settings_for(tmp_path),
        lambda record: gemini(mock, clock, limiter=limiter),
        limiter=limiter,
    )
    with TestClient(app) as client:
        run_id = client.post("/api/runs", json=BODY).json()["id"]
        done = wait_for(client, f"/api/runs/{run_id}")
    assert done["status"] == "failed" and len(mock.requests) == 1
    assert done["errors"] == [
        "run: Gemini rejected the API key (HTTP 400); check GEMINI_API_KEY and restart the backend"
    ]
    assert FAKE_GEMINI_KEY not in str(done)


@pytest.mark.parametrize(
    "keys,real",
    [
        ({}, None),
        ({"gemini_api_key": "k"}, "gemini"),
        ({"groq_api_key": "k"}, "groq"),
        ({"gemini_api_key": "k", "groq_api_key": "k"}, "gemini"),
    ],
    ids=["none", "gemini", "groq", "both"],
)
def test_health_names_the_real_provider_and_every_field_it_always_had(tmp_path, keys, real):
    settings = Settings(
        runs_dir=tmp_path / "runs", results_dir=tmp_path / "results", gemini_models="g1,g2", **keys
    )
    with TestClient(create_app(settings)) as client:
        health = client.get("/api/health").json()
    assert {"status", "real_model_configured", "models", "quota", "memory_configured"} <= set(
        health
    )
    assert health["default_provider"] == "scripted"
    assert health["real_provider"] == real and health["real_model_configured"] is (real is not None)
    assert set(health["providers"]) == {"gemini", "groq"}
    for name, provider in health["providers"].items():
        assert provider["configured"] is (name in {"gemini", "groq"} and f"{name}_api_key" in keys)
        assert bool(provider["models"]) is provider["configured"]
    expected = {"gemini": ["g1", "g2"], "groq": ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]}
    assert health["models"] == (expected[real] if real else [])


def test_health_reports_what_gemini_has_spent_against_its_own_caps(tmp_path):
    clock = FakeClock()
    limiter = RequestLimiter(
        rpm=12,
        daily_cap=300,
        clock=clock.time,
        sleep=clock.sleep,
        state_path=tmp_path / "runs" / "gemini-quota.json",
    )
    for _ in range(7):
        limiter.acquire(1)
    app = create_app(
        settings_for(tmp_path, gemini_rpm=12, gemini_daily_cap=300),
        limiter=limiter,
    )
    with TestClient(app) as client:
        health = client.get("/api/health").json()
    quota = health["quota"]
    assert quota == {
        "provider": "gemini",
        "limit": 300,
        "used": 7,
        "remaining": 293,
        "per_minute": 12,
        "tokens_per_minute": None,
        "wait_seconds": 0,
        "as_of": clock.now,
    }
    assert health["providers"]["gemini"]["quota"] == quota
    assert health["providers"]["groq"] == {"configured": False, "models": [], "quota": None}
