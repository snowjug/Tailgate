import hashlib
import json
import shutil
import sqlite3
import time

import pytest
from fastapi.testclient import TestClient
from groq_mock import FakeClock, MockGroq, QuotaServer, groq, rehearsal_backends, settings_in
from hindsight_fake import FakeHindsight, Unavailable

from tailgate.api import create_app
from tailgate.benchmark import BenchmarkRequest, run_benchmark
from tailgate.config import Settings
from tailgate.llm.pacer import Pacer
from tailgate.memory.hindsight import HindsightMemory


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


def test_api_runs_the_devops_domain_and_rejects_unknown_domains(client):
    body = {
        "decision": "Roll out a new release pipeline that deploys to a shared environment.",
        "domain": "devops",
    }
    response = client.post("/api/runs", json=body)
    assert response.status_code == 202
    record = wait_for(client, f"/api/runs/{response.json()['id']}")
    assert record["status"] == "completed" and record["request"]["domain"] == "devops"
    tests = [test for round_ in record["rounds"] for test in round_["attack"]["test_ids"]]
    assert tests and all(test.startswith("DO-") for test in tests)
    assert record["final_regression"] and all(r["passed"] for r in record["final_regression"])
    assert client.post("/api/runs", json={**body, "domain": "aviation"}).status_code == 422


def test_the_api_runs_at_most_three_rounds_and_leaves_five_to_the_v3_benchmark(client):
    body = {"decision": "Launch the festival flash sale", "domain": "ecommerce"}
    for rounds in (4, 5):
        over = client.post("/api/runs", json={**body, "max_rounds": rounds})
        assert over.status_code == 422 and "benchmark-only" in over.json()["detail"]
    assert client.post("/api/runs", json={**body, "max_rounds": 6}).status_code == 422
    allowed = client.post("/api/runs", json={**body, "max_rounds": 3})
    assert allowed.status_code == 202
    assert wait_for(client, f"/api/runs/{allowed.json()['id']}")["status"] == "completed"


def test_a_gemini_benchmark_cannot_be_started_from_the_api(client):
    request = {"provider": "gemini", "repetitions": 5, "seed": 242, "protocol": "v3"}
    refused = client.post("/api/benchmark", json=request)
    assert refused.status_code == 422 and "command line" in refused.json()["detail"]
    scripted = client.post("/api/benchmark", json={"provider": "scripted", "repetitions": 1})
    assert scripted.status_code == 202
    assert wait_for(client, f"/api/benchmark/{scripted.json()['id']}")["status"] == "completed"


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


def test_a_real_client_run_pauses_at_the_free_tier_wall_and_resumes_through_the_api(tmp_path):
    """The real Groq client, pacer, orchestrator and API against a stand-in for the free tier."""
    clock = FakeClock()
    server = QuotaServer(clock, remaining=4)
    pacer = Pacer(max_wait=90.0, clock=clock.time, sleep=clock.sleep)

    def factory(record):
        return groq(server, clock, seed=record.request.seed, pacer=pacer)

    body = {
        "decision": "Launch a ticket platform holding seats while customers pay.",
        "provider": "groq",
        "domain": "ticketing",
        "swarm": False,
    }
    with TestClient(create_app(settings_in(tmp_path), factory, pacer)) as client:
        run_id = client.post("/api/runs", json=body).json()["id"]
        paused = wait_for(client, f"/api/runs/{run_id}")
        assert paused["status"] == "interrupted" and paused["completed_at"] is None
        wall = paused["events"][-1]
        assert wall["kind"] == "paused" and wall["data"]["reason"] == "quota"
        assert 800 < wall["data"]["wait_seconds"] <= 864
        assert "free-tier quota is used up" in wall["data"]["message"] and paused["errors"] == []
        assert not any(event["kind"] == "completed" for event in paused["events"])

        too_soon = client.post(f"/api/runs/{run_id}/resume")
        assert too_soon.status_code == 429 and "resume then" in too_soon.json()["detail"]
        assert int(too_soon.headers["retry-after"]) > 90
        assert client.get(f"/api/runs/{run_id}").json()["status"] == "interrupted"

        clock.now += 8000
        assert client.post(f"/api/runs/{run_id}/resume").status_code == 202
        done = wait_for(client, f"/api/runs/{run_id}")
        kinds = [event["kind"] for event in done["events"]]
        assert done["status"] == "completed" and kinds[-1] == "completed"
        assert kinds.count("started") == kinds.count("paused") == kinds.count("resumed") == 1
        assert done["rounds"] and all(result["passed"] for result in done["final_regression"])
        assert client.post(f"/api/runs/{run_id}/resume").status_code == 409
        assert client.post("/api/runs/missing/resume").status_code == 404


def test_a_short_free_tier_wait_is_slept_through_and_shown_not_turned_into_a_pause(tmp_path):
    clock = FakeClock()
    server = QuotaServer(clock, remaining=100, tokens=2500)
    pacer = Pacer(max_wait=90.0, clock=clock.time, sleep=clock.sleep)

    def factory(record):
        return groq(server, clock, seed=record.request.seed, pacer=pacer)

    body = {
        "decision": "Launch a ticket platform holding seats while customers pay.",
        "provider": "groq",
        "domain": "ticketing",
        "swarm": False,
    }
    with TestClient(create_app(settings_in(tmp_path), factory, pacer)) as client:
        run_id = client.post("/api/runs", json=body).json()["id"]
        done = wait_for(client, f"/api/runs/{run_id}")
    waits = [event["data"] for event in done["events"] if event["kind"] == "waiting"]
    assert done["status"] == "completed" and waits, "a token-window wait must be visible"
    assert all(0 < wait["seconds"] <= 60 for wait in waits)
    assert not any(event["kind"] == "paused" for event in done["events"])
    assert sum(clock.sleeps) > 0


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
        "protocol_version": "v1",
    }
    assert body["benchmarks"] == [
        {
            "id": "groq-live",
            "state": "invalid",
            "reason": "README metrics require completed real-model Hindsight evidence",
            "manifest": None,
            "analysis": None,
        }
    ], "a stub that cannot pass the gate is reported as invalid, never analysed"


@pytest.fixture(scope="module")
def published(tmp_path_factory):
    """Labelled mock-transport evidence relabelled as real-model: it tests the endpoints and the
    gate, it is not evidence and no number from it is ever shown anywhere."""
    base = tmp_path_factory.mktemp("published")
    settings = settings_in(base)
    run_benchmark(
        BenchmarkRequest(provider="groq", repetitions=5),
        settings,
        "groq-published",
        rehearsal_backends(MockGroq(), FakeClock()),
    )
    folder = settings.results_dir / "groq-published"
    manifest = json.loads((folder / "manifest.json").read_text())
    manifest["evidence"], manifest["memory_backend"] = "real-model", "hindsight"
    (folder / "manifest.json").write_text(json.dumps(manifest))
    return settings.results_dir


def api_over(results, tmp_path, extra=""):
    settings = Settings(runs_dir=tmp_path / "runs", results_dir=results, evidence_dirs=extra)
    return TestClient(create_app(settings))


def test_the_evidence_endpoint_lists_every_benchmark_with_its_analysis(published, tmp_path):
    with api_over(published, tmp_path) as client:
        body = client.get("/api/evidence").json()
    assert body["available"] is True and body["benchmark"]["id"] == "groq-published"
    [entry] = body["benchmarks"]
    assert entry["id"] == "groq-published" and entry["state"] == "complete"
    assert entry["analysis"]["pairs"] == 5 and len(entry["analysis"]["metrics"]) == 7
    assert entry["analysis"]["verdict"]["total"] == 7
    assert entry["manifest"] == body["benchmark"]


def test_raw_records_are_served_only_if_the_manifest_lists_them(published, tmp_path):
    manifest = json.loads((published / "groq-published" / "manifest.json").read_text())
    with api_over(published, tmp_path) as client:
        name = next(iter(manifest["files"]))
        served = client.get(f"/api/evidence/groq-published/files/{name}")
        assert served.status_code == 200 and served.headers["content-type"] == "application/json"
        assert hashlib.sha256(served.content).hexdigest() == manifest["files"][name]
        assert client.get("/api/evidence/groq-published/files/manifest.json").status_code == 200
        for refused in ("secret.json", "..", "%2e%2e%2fmanifest.json", "0-on-ecommerce.txt"):
            assert client.get(f"/api/evidence/groq-published/files/{refused}").status_code == 404
        assert client.get(f"/api/evidence/nope/files/{name}").status_code == 404
        assert client.get("/api/evidence/..%2f/verify").status_code == 404


def test_the_verify_endpoint_recomputes_checksums_and_reports_a_corrupted_record(
    published, tmp_path
):
    copy = tmp_path / "results"
    shutil.copytree(published, copy)
    with api_over(copy, tmp_path / "a") as client:
        good = client.get("/api/evidence/groq-published/verify").json()
        assert good["ok"] and good["message"] is None and len(good["files"]) == 15
    victim = copy / "groq-published" / "2-on-ticketing.json"
    victim.write_text(victim.read_text().replace('"passed": false', '"passed": true', 1))
    with api_over(copy, tmp_path / "b") as client:
        body = client.get("/api/evidence").json()
        assert body["available"] is False and body["benchmarks"][0]["state"] == "invalid"
        assert "changed after the run" in body["benchmarks"][0]["reason"]
        for suffix in ("verify", "files/manifest.json"):
            assert client.get(f"/api/evidence/groq-published/{suffix}").status_code == 404


def test_extra_evidence_folders_show_a_frozen_checkouts_progress(published, tmp_path):
    frozen = tmp_path / "frozen"
    folder = frozen / "groq-frozen"
    folder.mkdir(parents=True)
    (folder / "manifest.json").write_text(
        json.dumps(
            {
                "id": "groq-frozen",
                "evidence": "real-model",
                "status": "running",
                "protocol_version": "v2",
                "request": {"repetitions": 5, "protocol": "v2"},
                "pairs": [],
                "requests_used": 3,
                "updated_at": "2026-12-17T10:00:00+00:00",
            }
        )
    )
    with api_over(published, tmp_path, extra=f"{frozen}, ") as client:
        body = client.get("/api/evidence").json()
    assert {e["id"]: e["state"] for e in body["benchmarks"]} == {
        "groq-published": "complete",
        "groq-frozen": "partial",
    }
    assert body["running"]["id"] == "groq-frozen" and body["running"]["protocol_version"] == "v2"


def keyed(tmp_path, monkeypatch, fake):
    """An app whose Memory ON runs and bank reads go to an in-memory fake, not to Hindsight."""
    monkeypatch.setattr(
        "tailgate.api.HindsightMemory",
        lambda bank, settings: HindsightMemory(bank, settings, client=fake),
    )
    settings = Settings(
        runs_dir=tmp_path / "runs",
        results_dir=tmp_path / "results",
        hindsight_api_key="k",
        hindsight_bank="tg-test-api",
    )
    return TestClient(create_app(settings))


def test_bank_endpoint_without_a_key_is_an_explicit_unavailable_state(client):
    response = client.get("/api/memory/bank")
    assert response.status_code == 200
    assert response.json() == {"available": False, "reason": "HINDSIGHT_API_KEY is absent."}


@pytest.mark.parametrize(
    "fake,expected",
    [
        (FakeHindsight(exists=False), (200, False)),
        (FakeHindsight(exists=True), (200, True)),
    ],
)
def test_bank_endpoint_tells_a_missing_bank_from_an_empty_one(
    tmp_path, monkeypatch, fake, expected
):
    with keyed(tmp_path, monkeypatch, fake) as app:
        response = app.get("/api/memory/bank")
    assert response.status_code == expected[0]
    body = response.json()
    assert body["available"] is True and body["source"] == "hindsight"
    assert body["bank"] == "tg-test-api" and body["bank_exists"] is expected[1]
    assert body["lessons"] == [] and body["observations"] == []
    assert body["reuse"] == {"runs_examined": 0, "by_document": {}}
    assert isinstance(body["fetched_ms"], int)


def test_bank_endpoint_reports_an_unreachable_service_without_inventing_data(tmp_path, monkeypatch):
    fake = FakeHindsight(exists=True)
    fake.failures["list_documents"] = Unavailable("secret detail")
    with keyed(tmp_path, monkeypatch, fake) as app:
        response = app.get("/api/memory/bank")
    assert response.status_code == 503
    assert "secret detail" not in response.text and "lessons" not in response.json()


def test_bank_endpoint_shows_the_stored_lessons_and_which_runs_reused_them(tmp_path, monkeypatch):
    fake = FakeHindsight()
    with keyed(tmp_path, monkeypatch, fake) as app:
        for domain in ("ecommerce", "ticketing"):
            created = app.post(
                "/api/runs",
                json={
                    "decision": "Launch a flash sale",
                    "domain": domain,
                    "provider": "scripted",
                    "memory": True,
                },
            )
            assert wait_for(app, f"/api/runs/{created.json()['id']}")["status"] == "completed"
        body = app.get("/api/memory/bank").json()
        old = app.get("/api/memory").json()
    assert body["bank_exists"] and body["counts"]["verified_lessons"] == 7
    assert [d["name"] for d in body["directives"]] == ["verified-only"]
    assert {lesson["domain"] for lesson in body["lessons"]} == {"ecommerce", "ticketing"}
    assert all(lesson["test_id"] and lesson["run_id"] for lesson in body["lessons"])
    assert body["reuse"]["runs_examined"] == 2
    expiry = next(x for x in body["lessons"] if x["test_id"] == "EC-RESERVATION-EXPIRY")
    [reuse] = body["reuse"]["by_document"][expiry["document_id"]]
    assert reuse["domain"] == "ticketing" and reuse["via"] == "recall"
    assert [t["test_id"] for t in reuse["tests"]] == ["TK-PAY-AFTER-EXPIRY"]
    assert all(op["op"] == "overview" and op["source"] == "hindsight" for op in body["operations"])
    assert set(old) == {"available", "bank", "source", "experiences"}


def test_the_bank_page_still_answers_when_a_stored_run_is_one_this_release_cannot_read(
    tmp_path, monkeypatch
):
    with keyed(tmp_path, monkeypatch, FakeHindsight()) as app:
        created = app.post(
            "/api/runs",
            json={"decision": "Launch a flash sale", "provider": "scripted", "memory": True},
        )
        record = wait_for(app, f"/api/runs/{created.json()['id']}")
        assert record["status"] == "completed"
        request = {**record["request"], "domain": "aviation"}  # a world only a newer release knows
        stranger = {**record, "id": "0" * 32, "request": request}
        with sqlite3.connect(tmp_path / "runs" / "tailgate.sqlite3") as db:
            db.execute(
                "INSERT INTO runs(id, record) VALUES (?, ?)", (stranger["id"], json.dumps(stranger))
            )
        response = app.get("/api/memory/bank")
    assert response.status_code == 200
    assert response.json()["reuse"]["runs_examined"] == 1
