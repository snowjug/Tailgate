"""The API in public mode: the limits, the refusals, the access code and the memory isolation.

Every test runs the real application with stand-ins only where a provider would be called (a
scripted LLM, a labelled Gemini endpoint, an in-memory Hindsight with one fake per bank)."""

import json
import logging
import re
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from gemini_mock import FAKE_GEMINI_KEY, MockGemini, gemini
from groq_mock import FakeClock
from hindsight_fake import FakeHindsight
from pydantic import ValidationError

from tailgate import logs
from tailgate.api import create_app, kind_of
from tailgate.config import Settings
from tailgate.llm.limiter import RequestLimiter
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.models import VerifiedExperience
from tailgate.models import Decision, Run
from tailgate.public import visitor_key
from tailgate.verifier.engine import execute

CODE = "a-made-up-owner-code-for-tests"
CURATED = "tg-test-curated"
DECISION = "Launch a festival flash sale with limited stock and a payment processor."
BODY = {"decision": DECISION}
REAL = {**BODY, "provider": "gemini"}
MEMORY = {**BODY, "memory": True}
SECRETS = (CODE, "hindsight-secret-key", FAKE_GEMINI_KEY, "groq-secret-key")


class Banks(defaultdict):
    """One in-memory Hindsight per bank id, so what lands in which bank can be told apart."""

    def __init__(self):
        super().__init__(FakeHindsight)


def settings_for(tmp_path, **options):
    return Settings(
        **{
            "runs_dir": tmp_path / "runs",
            "results_dir": tmp_path / "results",
            "gemini_state_dir": tmp_path / "state",
            "tailgate_public": True,
            "tailgate_version": "abc1234",
            "tailgate_access_code": CODE,
            "gemini_api_key": FAKE_GEMINI_KEY,
            "groq_api_key": "groq-secret-key",
            "hindsight_api_key": "hindsight-secret-key",
            "hindsight_bank": CURATED,
            **options,
        }
    )


def seed_curated(banks):
    """The curated bank holds the lesson of one verified ticketing failure, which no scripted
    e-commerce run proves itself, so a lesson that was recalled can be told from one that was
    stored by the run."""
    failure = execute("TK-DUP-ALLOCATION", [], 42)
    fixed = execute("TK-DUP-ALLOCATION", ["atomic_seat_updates"], 42)
    lesson = VerifiedExperience.of("curated-run", failure, fixed)
    memory = HindsightMemory(CURATED, Settings(), client=banks[CURATED])
    memory.create_bank()
    memory.retain(lesson)
    banks[CURATED].calls.clear()
    return lesson


SCRIPTED = "scripted stand-in"


def app_for(tmp_path, monkeypatch, *, banks=None, factory=SCRIPTED, limiter=None, **options):
    """A public-mode app over fakes. `peer` is the address it sees: nginx's or a stranger's."""
    peer = options.pop("peer", ("203.0.113.5", 50000))
    if banks is not None:
        monkeypatch.setattr(
            "tailgate.api.HindsightMemory",
            lambda bank, settings: HindsightMemory(bank, settings, client=banks[bank]),
        )
    app = create_app(
        settings_for(tmp_path, **options),
        (lambda record: ScriptedLLM()) if factory is SCRIPTED else factory,
        limiter=limiter,
    )
    return TestClient(app, base_url="https://testserver", client=peer)


def wait_for(client, run_id, headers=None):
    for _ in range(400):
        record = client.get(f"/api/runs/{run_id}", headers=headers).json()
        if record["status"] not in {"queued", "running"}:
            return record
        time.sleep(0.05)
    pytest.fail("the run did not finish")


def launch(client, body, headers=None):
    return client.post("/api/runs", json=body, headers=headers)


def finished(client, body, headers=None):
    created = launch(client, body, headers)
    assert created.status_code == 202, created.text
    return wait_for(client, created.json()["id"], headers)


# -- the shape of every refusal ---------------------------------------------------------------


def test_a_scripted_flood_is_refused_with_the_stable_json_and_a_retry_header(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, tailgate_scripted_per_hour=3) as client:
        for _ in range(3):
            assert launch(client, BODY).status_code == 202
        refusal = launch(client, BODY)
    assert refusal.status_code == 429
    body = refusal.json()
    assert body["code"] == "scripted_hourly_limit" and body["retry_after"] > 0
    assert body["detail"].startswith("You have started 3 scripted runs in the last hour")
    assert refusal.headers["retry-after"] == str(body["retry_after"])
    assert set(body) == {"detail", "code", "retry_after"}


def test_every_error_has_a_code_and_a_retry_field_not_only_the_limits(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        missing = client.get("/api/runs/" + "0" * 32)
        invalid = client.post("/api/runs", json={"decision": "short"})
        nowhere = client.get("/api/nothing")
    assert missing.status_code == 404
    assert missing.json() == {"detail": "Run not found", "code": "not_found", "retry_after": None}
    assert invalid.status_code == 422
    assert invalid.json()["code"] == "invalid_request" and isinstance(
        invalid.json()["detail"], list
    )
    assert nowhere.status_code == 404 and nowhere.json()["code"] == "not_found"


def test_local_mode_keeps_the_error_bodies_it_always_had_plus_the_new_fields(tmp_path):
    settings = Settings(runs_dir=tmp_path / "runs", results_dir=tmp_path / "results")
    with TestClient(create_app(settings)) as client:
        missing = client.get("/api/runs/missing")
    assert missing.status_code == 404 and missing.json()["detail"] == "Run not found"


def test_real_runs_are_limited_per_hour_and_say_so_in_words(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        for _ in range(3):
            assert launch(client, REAL).status_code == 202
        refusal = launch(client, REAL)
        scripted_still_open = launch(client, BODY)
    assert refusal.status_code == 429 and refusal.json()["code"] == "real_hourly_limit"
    assert "recorded demo are still open" in refusal.json()["detail"]
    assert refusal.headers["retry-after"] == str(refusal.json()["retry_after"])
    assert scripted_still_open.status_code == 202


def test_the_limits_can_be_changed_by_the_environment_settings(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, tailgate_real_per_hour=1, tailgate_ip_factor=1) as client:
        assert launch(client, REAL).status_code == 202
        assert launch(client, REAL).json()["code"] == "real_hourly_limit"


def test_zero_real_runs_closes_the_real_model_to_the_public_only(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, tailgate_real_per_hour=0) as client:
        assert launch(client, REAL).json()["code"] == "real_hourly_limit"
        assert launch(client, REAL, {"X-Tailgate-Access": CODE}).status_code == 202


def test_a_visitor_cannot_start_runs_faster_by_clearing_cookies(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, tailgate_scripted_per_hour=1) as client:
        statuses = []
        for _ in range(4):
            client.cookies.clear()
            statuses.append(launch(client, BODY).status_code)
    # One visitor per request, so the cookie limit never binds; the address's does, at 3 x 1.
    assert statuses == [202, 202, 202, 429]


def test_the_shared_budget_keeps_a_reserve_for_the_owner(tmp_path, monkeypatch):
    clock = FakeClock()
    limiter = RequestLimiter(
        daily_cap=105, clock=clock.time, sleep=clock.sleep, state_path=tmp_path / "state" / "q.json"
    )
    with app_for(tmp_path, monkeypatch, limiter=limiter) as client:
        refusal = launch(client, REAL)
        owner = launch(client, REAL, {"X-Tailgate-Access": CODE})
    assert refusal.status_code == 503 and refusal.json()["code"] == "real_budget_used"
    assert (
        refusal.json()["retry_after"] >= 1 and "recording of a real run" in refusal.json()["detail"]
    )
    assert owner.status_code == 202, "the owner may spend what is held in reserve"


def test_a_burst_cannot_spend_the_reserve_while_admitted_runs_have_not_spent_yet(
    tmp_path, monkeypatch
):
    release = threading.Event()

    class Stuck(ScriptedLLM):
        def complete(self, messages, json_schema=None):
            release.wait(10)
            return super().complete(messages, json_schema)

    clock = FakeClock()
    # Exactly one run's worth above the reserve: a second run admitted while the first has spent
    # nothing yet would be paid for out of the owner's last 100 requests.
    limiter = RequestLimiter(
        daily_cap=110, clock=clock.time, sleep=clock.sleep, state_path=tmp_path / "state" / "q.json"
    )
    with app_for(tmp_path, monkeypatch, factory=lambda r: Stuck(), limiter=limiter) as client:
        first = launch(client, REAL)
        second = launch(another_visitor(client), REAL)
        assert first.status_code == 202
        assert second.status_code == 503 and second.json()["code"] == "real_budget_used"
        release.set()
        wait_for(client, first.json()["id"])
        for _ in range(100):
            if launch(client, REAL).status_code == 202:
                break
            time.sleep(0.05)
        else:
            pytest.fail("the budget never freed up when the first run ended")


def test_a_full_queue_says_busy_and_frees_up_when_a_run_ends(tmp_path, monkeypatch):
    release = threading.Event()

    class Stuck(ScriptedLLM):
        def complete(self, messages, json_schema=None):
            release.wait(10)
            return super().complete(messages, json_schema)

    options = {"tailgate_real_running": 1, "tailgate_real_waiting": 0}
    with app_for(tmp_path, monkeypatch, factory=lambda r: Stuck(), **options) as client:
        first = launch(client, REAL)
        refusal = launch(client, REAL, {"X-Tailgate-Access": CODE})
        assert refusal.status_code == 503 and refusal.json()["code"] == "busy"
        assert refusal.headers["retry-after"] == "30"
        release.set()
        wait_for(client, first.json()["id"])
        for _ in range(100):
            if launch(client, REAL, {"X-Tailgate-Access": CODE}).status_code == 202:
                break
            time.sleep(0.05)
        else:
            pytest.fail("the queue never freed up")


def test_a_body_over_the_limit_is_refused_in_public_mode_only(tmp_path, monkeypatch):
    big = {**BODY, "objectives": "x" * 70_000}
    with app_for(tmp_path, monkeypatch) as client:
        refusal = client.post("/api/runs", json=big)
    assert refusal.status_code == 413 and refusal.json()["code"] == "body_too_large"
    settings = Settings(runs_dir=tmp_path / "local", results_dir=tmp_path / "results")
    with TestClient(create_app(settings)) as local:
        assert local.post("/api/runs", json=big).status_code == 422


# -- who is asking ----------------------------------------------------------------------------


def test_a_new_visitor_gets_one_opaque_http_only_cookie_and_keeps_it(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        first = client.get("/api/health")
        cookie = first.headers["set-cookie"]
        second = client.get("/api/health")
    assert cookie.startswith("tg_visitor=") and len(cookie.split(";")[0]) > 30
    for attribute in ("HttpOnly", "Secure", "SameSite=lax", "Path=/", "Max-Age=1209600"):
        assert attribute.lower() in cookie.lower()
    assert "set-cookie" not in second.headers, "a known visitor is not given another cookie"


def test_the_forwarded_address_counts_only_when_it_comes_from_the_local_proxy(
    tmp_path, monkeypatch
):
    options = {"tailgate_scripted_per_hour": 1, "tailgate_ip_factor": 1}

    def launches(client, addresses):
        statuses = []
        for address in addresses:
            client.cookies.clear()  # a fresh visitor each time: only the address can tell them
            statuses.append(launch(client, BODY, {"X-Forwarded-For": address}).status_code)
        return statuses

    # Behind nginx (peer 127.0.0.1): the addresses in X-Forwarded-For are the clients.
    with app_for(tmp_path, monkeypatch, peer=("127.0.0.1", 40000), **options) as nginx:
        assert launches(nginx, ["198.51.100.1", "198.51.100.2", "198.51.100.1"]) == [202, 202, 429]
    # From a stranger the header is ignored: one address, however many it claims.
    with app_for(tmp_path / "x", monkeypatch, **options) as stranger:
        assert launches(stranger, ["198.51.100.1", "198.51.100.2"]) == [202, 429]


def test_health_tells_a_visitor_what_they_may_do_and_never_prints_a_secret(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, banks=Banks()) as client:
        visitor = client.get("/api/health")
        owner = client.get("/api/health", headers={"X-Tailgate-Access": CODE})
    body = visitor.json()
    assert body["public_mode"] is True and body["version"] == "abc1234"
    assert body["memory_mode"] == "per-visitor"
    assert body["limits"]["real_per_hour"] == 3 and body["limits"]["real_per_day"] == 8
    assert body["limits"]["scripted_per_hour"] == 30 and body["limits"]["retention_days"] == 14
    assert body["limits"]["real_run_requests"] == 10
    assert body["limits"]["real_reserve_requests"] == 100
    assert body["real_provider"] == "gemini" and body["providers"]["groq"]["configured"] is False
    assert body["access"] == {"enabled": True, "valid": False}
    assert body["can"] == {
        "real_runs": True,
        "scripted_runs": True,
        "benchmarks": False,
        "groq": False,
        "write_curated_bank": False,
    }
    assert body["visitor"]["real"]["hour_left"] == 3
    boss = owner.json()
    assert boss["memory_mode"] == "curated-write" and boss["access"]["valid"] is True
    assert boss["can"]["benchmarks"] and boss["can"]["groq"] and boss["can"]["write_curated_bank"]
    for text in (visitor.text, owner.text):
        assert not any(secret in text for secret in SECRETS)


def test_health_says_memory_is_off_when_there_is_no_memory_service(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, hindsight_api_key="") as client:
        body = client.get("/api/health").json()
    assert body["memory_mode"] == "off" and body["memory_configured"] is False


def test_a_local_server_reports_no_limits_and_everything_open(tmp_path):
    settings = Settings(runs_dir=tmp_path / "runs", results_dir=tmp_path / "results")
    with TestClient(create_app(settings)) as client:
        body = client.get("/api/health").json()
    assert body["public_mode"] is False and body["limits"] is None and body["visitor"] is None
    assert body["can"]["benchmarks"] is True and body["access"] == {
        "enabled": False,
        "valid": False,
    }


def test_wrong_access_codes_are_counted_and_stop_after_ten_an_hour(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        codes = [
            client.get("/api/health", headers={"X-Tailgate-Access": "nope"}) for _ in range(11)
        ]
        fine = client.get("/api/health")
    assert [r.status_code for r in codes[:10]] == [200] * 10
    assert codes[10].status_code == 429 and codes[10].json()["code"] == "too_many_attempts"
    assert fine.status_code == 200, "an address with no code header is not punished"


def test_once_out_of_guesses_even_the_right_code_is_refused_unread_and_no_row_is_written(
    tmp_path, monkeypatch
):
    owner = {"X-Tailgate-Access": CODE}
    with app_for(tmp_path, monkeypatch) as client:
        for _ in range(10):
            client.get("/api/health", headers={"X-Tailgate-Access": "nope"})
        refused = client.get("/api/health", headers=owner)
        started = launch(client, BODY, owner)
        elsewhere = another_visitor(client).get("/api/health", headers=owner)
        rows = client.app.state.gate.ledger.times("guess", "ip", "203.0.113.5", 0)
        for _ in range(500):
            client.get("/api/health", headers={"X-Tailgate-Access": "nope"})
        rows_after_a_flood = client.app.state.gate.ledger.times("guess", "ip", "203.0.113.5", 0)
    assert refused.status_code == 429 and refused.json()["code"] == "too_many_attempts"
    assert refused.json()["retry_after"] > 0 and "minutes" in refused.json()["detail"]
    assert started.status_code == 429, "and so is a launch that carries the right code"
    assert elsewhere.status_code == 200 and elsewhere.json()["access"]["valid"] is True
    assert rows == rows_after_a_flood == [], "guesses are counted in memory, not in the ledger"


def test_a_public_server_does_not_start_with_a_short_access_code(tmp_path):
    for short in ("owner", "x" * 23):
        with pytest.raises(ValidationError, match="at least 24 characters"):
            settings_for(tmp_path, tailgate_access_code=short)
    assert settings_for(tmp_path, tailgate_access_code="x" * 24)
    assert settings_for(tmp_path, tailgate_access_code="")


# -- the memory search: bounded, and each different one counted --------------------------------


def searches(client, *queries, headers=None):
    return [client.get("/api/memory", params={"query": q}, headers=headers) for q in queries]


def same_address_fresh_cookie(client):
    """Cookies cleared, same network: the address the default test client comes from."""
    return TestClient(client.app, base_url="https://testserver", client=("203.0.113.5", 50000))


def test_a_visitor_gets_a_few_different_memory_searches_an_hour_and_each_one_costs_a_recall(
    tmp_path, monkeypatch
):
    banks = Banks()
    seed_curated(banks)
    options = {"tailgate_memory_queries_per_hour": 2, "tailgate_ip_factor": 1}
    with app_for(tmp_path, monkeypatch, banks=banks, **options) as client:
        first, second, third = searches(client, "alpha", "beta", "gamma")
        again = searches(client, "  ALPHA ")[0]
        default = [client.get("/api/memory") for _ in range(3)]
        owner = searches(client, "delta", "epsilon", "zeta", headers={"X-Tailgate-Access": CODE})
        cleared = searches(same_address_fresh_cookie(client), "gamma")[0]
        elsewhere = searches(another_visitor(client), "gamma")[0]
        recalls = banks[CURATED].calls.count("recall")
    assert (first.status_code, second.status_code) == (200, 200)
    assert third.status_code == 429 and third.json()["code"] == "memory_query_limit"
    assert third.json()["retry_after"] > 0 and third.headers["retry-after"]
    assert set(third.json()) == {"detail", "code", "retry_after"}
    assert again.status_code == 200, "the same search with other spacing and case is free"
    assert [r.status_code for r in default] == [200] * 3, "the default search is never refused"
    assert [r.status_code for r in owner] == [200] * 3, "the owner is not limited"
    assert cleared.status_code == 429, "clearing cookies does not give the network more searches"
    assert elsewhere.status_code == 200, "another network has its own"
    # alpha and beta, the default one once (cached), the owner's three and the other network's one:
    # the refused searches never reached Hindsight.
    assert recalls == 2 + 1 + 3 + 1


def test_a_flood_of_different_searches_cannot_grow_the_cache_or_push_out_the_default(
    tmp_path, monkeypatch
):
    banks = Banks()
    seed_curated(banks)
    owner = {"X-Tailgate-Access": CODE}
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        client.get("/api/memory")
        for number in range(300):
            sent = client.get("/api/memory", params={"query": f"q {number}"}, headers=owner)
            assert sent.status_code == 200
        client.get("/api/memory")
        client.get("/api/memory/bank")
        cached = len(client.app.state.search_cache.entries)
        locks = len(client.app.state.search_cache.flights)
        recalls = banks[CURATED].calls.count("recall")
    assert cached == 64 and locks == 0
    assert recalls == 300 + 1, "the default search stayed cached through the flood"


def test_a_memory_search_is_short_plain_text(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        refused = searches(client, "x" * 201, "bell\x07", "   ", "zero\u200bwidth")
        fine = searches(client, "x" * 200)[0]
        recalls = banks[CURATED].calls.count("recall")
    assert [r.status_code for r in refused] == [422] * 4
    assert all(r.json()["code"] == "invalid_request" for r in refused)
    assert fine.status_code == 200 and recalls == 1, "nothing refused reached Hindsight"


# -- what the public may not do ---------------------------------------------------------------


def test_benchmarks_are_closed_to_the_public_both_ways_and_open_to_the_owner(tmp_path, monkeypatch):
    started = {"provider": "scripted", "repetitions": 1}
    with app_for(tmp_path, monkeypatch) as client:
        post = client.post("/api/benchmark", json=started)
        read = client.get("/api/benchmark/anything")
        owner = client.post("/api/benchmark", json=started, headers={"X-Tailgate-Access": CODE})
        assert owner.status_code == 202
        for _ in range(200):
            done = client.get(
                f"/api/benchmark/{owner.json()['id']}", headers={"X-Tailgate-Access": CODE}
            ).json()
            if done["status"] not in {"queued", "running"}:
                break
            time.sleep(0.05)
    assert post.status_code == read.status_code == 403
    assert post.json()["code"] == read.json()["code"] == "benchmark_disabled"
    assert done["status"] == "completed"


def test_groq_is_for_the_owner_the_public_sees_gemini_only(tmp_path, monkeypatch):
    groq = {**BODY, "provider": "groq"}
    with app_for(tmp_path, monkeypatch) as client:
        refusal = launch(client, groq)
        owner = launch(client, groq, {"X-Tailgate-Access": CODE})
    assert refusal.status_code == 403 and refusal.json()["code"] == "provider_disabled"
    assert owner.status_code == 202


def test_unknown_providers_and_models_are_422_and_the_server_picks_the_model(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        assert launch(client, {**BODY, "provider": "openai"}).status_code == 422
        created = launch(client, {**REAL, "model": "gemini-3.1-pro-preview"})
    assert created.status_code == 202 and created.json()["model"] == "gemini-3.5-flash-lite"


@pytest.mark.parametrize(
    "path",
    [
        "/api/runs/short",
        "/api/runs/" + "G" * 32,
        "/api/runs/" + "a" * 400,
        "/api/runs/..%2f..%2fetc%2fpasswd",
        "/api/runs/" + "0" * 31 + "'/events",
        "/api/benchmark/..%2f..%2fsecret",
    ],
)
def test_ids_that_are_not_ids_find_nothing(tmp_path, monkeypatch, path):
    with app_for(tmp_path, monkeypatch) as client:
        response = client.get(path, headers={"X-Tailgate-Access": CODE})
    assert response.status_code == 404 and response.json()["code"] == "not_found"


def test_a_benchmark_id_cannot_reach_a_file_outside_the_results_folder(tmp_path, monkeypatch):
    (tmp_path / "manifest.json").write_text(json.dumps({"leak": "from outside results/"}))
    (tmp_path / "results").mkdir()
    with app_for(tmp_path, monkeypatch) as client:
        for job in ("%2e%2e", "..", "a.b", "A" * 90, "x/y"):
            response = client.get(f"/api/benchmark/{job}", headers={"X-Tailgate-Access": CODE})
            assert response.status_code == 404 and "leak" not in response.text, job


def test_evidence_files_cannot_be_walked_out_of_their_folder(tmp_path, monkeypatch):
    folder = tmp_path / "results" / "groq-x"
    folder.mkdir(parents=True)
    # Even a manifest that lists a path that climbs out of its folder serves nothing outside it.
    listed = {"../../secret.txt": "0", "..": "0", "a/b": "0", "ok.json": "0"}
    (folder / "manifest.json").write_text(json.dumps({"files": listed}))
    (folder / "ok.json").write_text('{"fine": true}')
    (tmp_path / "secret.txt").write_text("secret")

    class PublishedFolder:
        """Stands in for a validated benchmark folder, so the file route is what is under test."""

        def __init__(self, folders):
            self.folders = folders

        def entries(self):
            return [SimpleNamespace(id="groq-x", state="complete", manifest={})]

        def folder_of(self, identifier):
            return folder

    monkeypatch.setattr("tailgate.api.EvidenceIndex", PublishedFolder)
    with app_for(tmp_path, monkeypatch) as client:
        assert client.get("/api/evidence/groq-x/files/ok.json").json() == {"fine": True}
        for path in (
            "/api/evidence/groq-x/files/..%2F..%2Fsecret.txt",
            "/api/evidence/groq-x/files/../../secret.txt",
            "/api/evidence/..%2Fgroq-x/files/manifest.json",
            "/api/evidence/groq-x/files/%2e%2e%2fsecret.txt",
            "/api/evidence/groq-x/files/%2e%2e",
        ):
            response = client.get(path)
            assert response.status_code in {404, 405} and "secret" not in response.text, path


def another_visitor(client):
    """A second browser on the same running app: its own cookie jar, no second startup."""
    return TestClient(client.app, base_url="https://testserver", client=("203.0.113.6", 50000))


def test_a_stranger_cannot_read_somebody_elses_run_even_with_its_id(tmp_path, monkeypatch):
    private = "A private plan nobody else may read"
    with app_for(tmp_path, monkeypatch) as mine:
        created = launch(mine, {**BODY, "decision": private}).json()["id"]
        wait_for(mine, created)
        stranger = another_visitor(mine)
        for path in (f"/api/runs/{created}", f"/api/runs/{created}/events"):
            refused = stranger.get(path)
            assert refused.status_code == 404 and private not in refused.text, path
            assert refused.json() == mine.get("/api/runs/unknown").json(), "as an unknown id"
            assert private in mine.get(path).text, path
            assert private in stranger.get(path, headers={"X-Tailgate-Access": CODE}).text, path


def test_a_stranger_cannot_resume_somebody_elses_run_but_the_owner_can(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as mine:
        created = launch(mine, BODY).json()["id"]
        wait_for(mine, created)
        store = mine.app.state.store
        record = store.get(created)
        record.status = "interrupted"
        store.save(record)
        stranger = another_visitor(mine)
        refusal = stranger.post(f"/api/runs/{created}/resume")
        by_owner = stranger.post(f"/api/runs/{created}/resume", headers={"X-Tailgate-Access": CODE})
        assert refusal.status_code == 403 and refusal.json()["code"] == "not_your_run"
        assert by_owner.status_code == 202
        wait_for(mine, created)
        record = store.get(created)
        record.status = "interrupted"
        store.save(record)
        assert mine.post(f"/api/runs/{created}/resume").status_code == 202
        wait_for(mine, created)


def interrupt(client, run_id, source=None):
    """Put a finished run back in the state a restart or a quota pause leaves it in."""
    store = client.app.state.store
    record = store.get(run_id)
    record.status = "interrupted"
    record.source = source or record.source
    store.save(record)


def test_concurrent_resumes_of_one_run_start_exactly_one_execution(tmp_path, monkeypatch):
    started: list[str] = []

    def counting(record):
        started.append(record.id)
        return ScriptedLLM()

    with app_for(tmp_path, monkeypatch, factory=counting) as client:
        created = launch(client, BODY).json()["id"]
        wait_for(client, created)
        interrupt(client, created)
        started.clear()
        real_kind_of = kind_of

        def slow_kind_of(provider):
            time.sleep(0.3)  # keeps every resume between its status check and its claim at once
            return real_kind_of(provider)

        monkeypatch.setattr("tailgate.api.kind_of", slow_kind_of)
        barrier = threading.Barrier(8)

        def resume(_):
            barrier.wait(10)
            return client.post(f"/api/runs/{created}/resume")

        with ThreadPoolExecutor(8) as pool:
            answers = list(pool.map(resume, range(8)))
        wait_for(client, created)
        in_flight = dict(client.app.state.gate.in_flight)
    assert sorted(answer.status_code for answer in answers) == [202] + [409] * 7
    assert len(started) == 1, "one execution for one resume"
    assert in_flight == {"real": 0, "scripted": 0}, "the losers held no place in the queue"


def test_a_resume_needs_the_shared_budget_and_a_refused_one_leaves_the_run_interrupted(
    tmp_path, monkeypatch
):
    clock = FakeClock()
    limiter = RequestLimiter(
        daily_cap=105, clock=clock.time, sleep=clock.sleep, state_path=tmp_path / "state" / "q.json"
    )
    with app_for(tmp_path, monkeypatch, limiter=limiter) as client:
        created = launch(client, BODY).json()["id"]
        wait_for(client, created)
        interrupt(client, created, source="gemini")
        refused = client.post(f"/api/runs/{created}/resume")
        after = client.app.state.store.get(created).status
        by_owner = client.post(f"/api/runs/{created}/resume", headers={"X-Tailgate-Access": CODE})
        wait_for(client, created)
    assert refused.status_code == 503 and refused.json()["code"] == "real_budget_used"
    assert after == "interrupted", "a refusal does not use up the run's chance to be resumed"
    assert by_owner.status_code == 202, "the owner may spend what is held in reserve"


@pytest.mark.parametrize("public", [True, False], ids=["public", "local"])
def test_a_lone_surrogate_in_a_text_field_is_the_stable_422_never_a_plain_text_500(
    tmp_path, monkeypatch, public
):
    raw = b'{"decision": "\\ud800\\ud800 launch a flash sale with limited stock"}'
    if public:
        app = app_for(tmp_path, monkeypatch)
    else:
        settings = Settings(runs_dir=tmp_path / "runs", results_dir=tmp_path / "results")
        app = TestClient(create_app(settings))
    with app as client:
        response = client.post(
            "/api/runs", content=raw, headers={"Content-Type": "application/json"}
        )
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "invalid_request" and body["retry_after"] is None
    assert body["detail"] and all(set(item) <= {"type", "loc", "msg"} for item in body["detail"])
    assert "flash sale" not in response.text, "what was sent is not echoed back"


def test_the_interactive_docs_exist_locally_and_are_not_served_in_public_mode(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert client.get(path).status_code == 404, path
    settings = Settings(runs_dir=tmp_path / "runs", results_dir=tmp_path / "results")
    with TestClient(create_app(settings)) as local:
        assert local.get("/docs").status_code == 200
        assert local.get("/openapi.json").json()["info"]["title"] == "Tailgate"


def test_public_mode_allows_no_cross_origin_browser_while_local_mode_allows_the_dev_server(
    tmp_path, monkeypatch
):
    origin = {"Origin": "http://localhost:5173"}
    with app_for(tmp_path, monkeypatch) as client:
        assert (
            "access-control-allow-origin" not in client.get("/api/health", headers=origin).headers
        )
    settings = Settings(runs_dir=tmp_path / "runs", results_dir=tmp_path / "results")
    with TestClient(create_app(settings)) as local:
        allowed = local.get("/api/health", headers=origin).headers
    assert allowed["access-control-allow-origin"] == "http://localhost:5173"


# -- the wall-clock cap -----------------------------------------------------------------------


def test_a_run_that_outlives_its_wall_clock_cap_stops_with_what_it_proved_saved(
    tmp_path, monkeypatch
):
    class SlowAfterTheFirstRound(ScriptedLLM):
        calls = 0

        def complete(self, messages, json_schema=None):
            self.calls += 1
            if self.calls > 2:  # the first round's attack and revision are quick
                time.sleep(1.2)
            return super().complete(messages, json_schema)

    options = {"tailgate_run_seconds": 1}
    with app_for(tmp_path, monkeypatch, factory=lambda r: SlowAfterTheFirstRound(), **options) as c:
        record = finished(c, {**BODY, "swarm": False})
    assert record["status"] == "failed" and len(record["rounds"]) == 1
    assert any("time limit" in error for error in record["errors"])
    assert record["events"][-1]["kind"] == "completed"
    assert record["events"][-1]["data"]["status"] == "failed"


def test_without_a_cap_a_slow_run_completes(tmp_path, monkeypatch):
    class Slow(ScriptedLLM):
        def complete(self, messages, json_schema=None):
            time.sleep(0.05)
            return super().complete(messages, json_schema)

    with app_for(tmp_path, monkeypatch, factory=lambda r: Slow()) as client:
        assert finished(client, {**BODY, "swarm": False})["status"] == "completed"


# -- memory: a visitor reads the curated bank and writes only to their own --------------------


def written(fake):
    return [call for call in fake.calls if call in {"create_bank", "create_directive", "retain"}]


def visitor_of(client):
    """The key the limits ledger holds for this browser: a hash of its cookie."""
    return visitor_key(client.cookies.get("tg_visitor"))


def test_a_visitors_memory_run_never_writes_to_the_curated_bank(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        record = finished(client, MEMORY)
    assert record["status"] == "completed" and record["retained"]
    assert written(banks[CURATED]) == [], "the curated bank was changed by a visitor"
    assert "recall" in banks[CURATED].calls and "reflect" in banks[CURATED].calls
    [own] = [name for name in banks if name.startswith("tg-visit-")]
    assert "create_bank" in banks[own].calls and "retain" in banks[own].calls
    operations = [e["data"] for e in record["events"] if e["kind"] == "memory_op"]
    assert {op["bank"] for op in operations} == {CURATED, own}
    assert all(op["source"] == "hindsight" for op in operations)
    assert any(op["op"] == "retain" and op["bank"] == own for op in operations)
    assert not any(op["op"] == "retain" and op["bank"] == CURATED for op in operations)


def test_a_visitors_second_run_recalls_what_their_first_run_proved(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        first = finished(client, MEMORY)
        second = finished(client, MEMORY)
        bank = client.get("/api/memory/bank").json()
    stored = set(first["retained"])
    assert stored and stored <= {lesson["id"] for lesson in second["lessons"]}
    assert not stored & {lesson["id"] for lesson in first["lessons"]}
    assert bank["scope"] == "curated"
    assert bank["visitor"]["has_bank"] is True and bank["visitor"]["lessons"] == len(stored)
    assert bank["visitor"]["mode"] == "per-visitor" and bank["visitor"]["idle_hours"] == 24


def test_another_visitor_does_not_see_the_first_visitors_lessons(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as one:
        first = finished(one, MEMORY)
        other = finished(another_visitor(one), MEMORY)
    assert set(first["retained"]) and not set(first["retained"]) & {
        lesson["id"] for lesson in other["lessons"]
    }
    assert len([name for name in banks if name.startswith("tg-visit-")]) == 2


def test_the_owner_writes_to_the_curated_bank_as_before(tmp_path, monkeypatch):
    banks = Banks()
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        record = finished(client, MEMORY, {"X-Tailgate-Access": CODE})
    assert record["retained"] and "retain" in banks[CURATED].calls
    assert not [name for name in banks if name.startswith("tg-visit-")]


# -- a pair of runs: the same decision with Memory OFF and Memory ON ("Both") ------------------


def test_a_pair_is_two_runs_of_one_decision_that_differ_only_in_memory(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        created = client.post("/api/pairs", json={**BODY, "memory": True, "seed": 7})
        assert created.status_code == 202
        pair = created.json()
        off, on = wait_for(client, pair["off"]["id"]), wait_for(client, pair["on"]["id"])
    assert re.fullmatch(r"[0-9a-f]{32}", pair["pair_id"])
    assert off["pair_id"] == on["pair_id"] == pair["pair_id"] and off["id"] != on["id"]
    assert (off["request"]["memory"], on["request"]["memory"]) == (False, True)
    same = {key for key in off["request"] if key != "memory"}
    assert all(off["request"][key] == on["request"][key] for key in same)
    assert off["request"]["seed"] == on["request"]["seed"] == 7
    assert off["status"] == on["status"] == "completed"
    assert not [e for e in off["events"] if e["kind"] in {"memory_op", "recalled", "retained"}]
    assert on["lessons"] and on["retained"], "only the Memory ON run recalls and stores"
    assert written(banks[CURATED]) == [], "a visitor's pair never writes the curated bank"


def test_a_pair_needs_the_memory_service_and_a_known_provider(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, hindsight_api_key="") as client:
        refused = client.post("/api/pairs", json=BODY)
        assert refused.status_code == 503 and refused.json()["code"] == "memory_unconfigured"
        assert client.post("/api/pairs", json={**BODY, "provider": "openai"}).status_code == 422
        assert client.post("/api/pairs", json={"decision": "short"}).status_code == 422


def test_a_pair_counts_as_two_runs_and_is_refused_whole_when_two_do_not_fit(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, banks=Banks()) as client:
        first = client.post("/api/pairs", json=REAL)
        assert first.status_code == 202
        refused = client.post("/api/pairs", json=REAL)
        assert (refused.status_code, refused.json()["code"]) == (429, "real_hourly_limit")
        store = client.app.state.store
        assert (
            len(client.app.state.gate.ledger.times("real", "visitor", visitor_of(client), 0)) == 2
        )
        # One real run is still left in the hour; the refused pair left nothing behind.
        assert launch(client, REAL).status_code == 202
        assert launch(client, REAL).status_code == 429
        wait_for(client, first.json()["off"]["id"])
        wait_for(client, first.json()["on"]["id"])
        assert store.get(first.json()["on"]["id"]).pair_id == first.json()["pair_id"]


def test_a_pair_beyond_the_shared_budget_is_refused_whole_but_not_for_the_owner(
    tmp_path, monkeypatch
):
    clock = FakeClock()
    limiter = RequestLimiter(
        daily_cap=115, clock=clock.time, sleep=clock.sleep, state_path=tmp_path / "state" / "q.json"
    )
    with app_for(tmp_path, monkeypatch, banks=Banks(), limiter=limiter) as client:
        # 115 left, a reserve of 100 and 10 per run: one run fits (110), two do not (120).
        refused = client.post("/api/pairs", json=REAL)
        assert (refused.status_code, refused.json()["code"]) == (503, "real_budget_used")
        assert launch(client, REAL).status_code == 202
        owner = client.post("/api/pairs", json=REAL, headers={"X-Tailgate-Access": CODE})
        assert owner.status_code == 202


def test_a_pair_is_available_locally_with_no_limits(tmp_path, monkeypatch):
    banks = Banks()
    monkeypatch.setattr(
        "tailgate.api.HindsightMemory",
        lambda bank, settings: HindsightMemory(bank, settings, client=banks[bank]),
    )
    settings = Settings(
        runs_dir=tmp_path / "runs",
        results_dir=tmp_path / "results",
        hindsight_api_key="k",
        hindsight_bank=CURATED,
    )
    with TestClient(create_app(settings)) as local:
        for _ in range(4):
            pair = local.post("/api/pairs", json=BODY)
            assert pair.status_code == 202
        done = [wait_for(local, pair.json()[side]["id"]) for side in ("off", "on")]
    assert [run["status"] for run in done] == ["completed", "completed"]
    assert "retain" in banks[CURATED].calls, "locally a Memory ON run writes the bank as before"


def test_a_run_that_is_not_a_pair_has_no_pair_id(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        assert finished(client, BODY)["pair_id"] is None


def test_a_pair_id_that_is_not_hex_is_not_a_record():
    request = Decision(decision=DECISION)
    with pytest.raises(ValidationError):
        Run(request=request, source="scripted", model="scripted", pair_id="not-a-pair")
    assert Run(request=request, source="scripted", model="scripted").pair_id is None


def test_past_the_bank_cap_a_visitor_still_recalls_but_nothing_is_stored(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks, tailgate_visitor_banks_max=1) as one:
        assert finished(one, MEMORY)["retained"]
        two = another_visitor(one)
        assert two.get("/api/health").json()["memory_mode"] == "curated-readonly"
        record = finished(two, MEMORY)
    assert record["status"] == "completed" and record["retained"] == []
    assert not any(e["kind"] == "retained" for e in record["events"])
    assert [e for e in record["events"] if e["kind"] == "memory_readonly"]
    assert record["lessons"], "the curated lessons are still recalled"
    assert len([name for name in banks if name.startswith("tg-visit-")]) == 1


def test_no_bank_of_their_own_is_made_when_per_visitor_banks_are_switched_off(
    tmp_path, monkeypatch
):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks, tailgate_visitor_banks_max=0) as client:
        assert client.get("/api/health").json()["memory_mode"] == "curated-readonly"
        record = finished(client, MEMORY)
    assert record["retained"] == [] and written(banks[CURATED]) == []
    assert not [name for name in banks if name.startswith("tg-visit-")]


def test_a_bank_that_cannot_be_made_leaves_a_read_only_run_and_nothing_registered(
    tmp_path, monkeypatch
):
    class Refuses(FakeHindsight):
        def create_bank(self, bank_id, **config):
            raise ConnectionError("down")

    banks = Banks()
    seed_curated(banks)
    monkeypatch.setattr(
        "tailgate.api.HindsightMemory",
        lambda bank, settings: HindsightMemory(
            bank, settings, client=banks[bank] if bank == CURATED else Refuses()
        ),
    )
    app = create_app(settings_for(tmp_path), lambda record: ScriptedLLM())
    with TestClient(app, base_url="https://testserver") as client:
        record = finished(client, MEMORY)
        assert app.state.visitor_banks.count() == 0
    assert record["status"] == "completed" and record["retained"] == []


def test_the_curated_bank_is_never_deletable_by_the_sweep(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        janitor = client.app.state.janitor
        janitor.clock = lambda: time.time() + 25 * 3600
        swept, _ = janitor.sweep_once()
    [own] = [name for name in banks if name.startswith("tg-visit-")]
    assert swept == 1 and "delete_bank" in banks[own].calls
    assert "delete_bank" not in banks[CURATED].calls
    assert client.app.state.visitor_banks.count() == 0


def test_a_bank_used_within_a_day_is_kept(tmp_path, monkeypatch):
    banks = Banks()
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        janitor = client.app.state.janitor
        janitor.clock = lambda: time.time() + 23 * 3600
        assert janitor.sweep_once()[0] == 0
    assert client.app.state.visitor_banks.count() == 1


def test_a_bank_that_will_not_delete_stays_registered_for_the_next_sweep(tmp_path, monkeypatch):
    banks = Banks()
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        [own] = [name for name in banks if name.startswith("tg-visit-")]

        def broken(bank_id):
            raise ConnectionError("Hindsight is down")

        banks[own].delete_bank = broken
        janitor = client.app.state.janitor
        janitor.clock = lambda: time.time() + 25 * 3600
        assert janitor.sweep_once()[0] == 0 and client.app.state.visitor_banks.count() == 1
        del banks[own].delete_bank
        assert janitor.sweep_once()[0] == 1


# -- caching, retention, observability --------------------------------------------------------


def test_the_bank_reads_are_cached_in_public_mode_and_not_locally(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        for _ in range(3):
            assert client.get("/api/memory/bank").status_code == 200
            assert client.get("/api/memory").status_code == 200
    assert banks[CURATED].calls.count("get_bank_config") == 1
    assert banks[CURATED].calls.count("recall") == 1
    local_banks = Banks()
    seed_curated(local_banks)
    monkeypatch.setattr(
        "tailgate.api.HindsightMemory",
        lambda bank, settings: HindsightMemory(bank, settings, client=local_banks[bank]),
    )
    settings = Settings(
        runs_dir=tmp_path / "local",
        results_dir=tmp_path / "results",
        hindsight_api_key="k",
        hindsight_bank=CURATED,
    )
    with TestClient(create_app(settings)) as local:
        for _ in range(3):
            local.get("/api/memory/bank")
    assert local_banks[CURATED].calls.count("get_bank_config") == 3


def test_the_cache_lifetime_is_a_setting_and_a_failure_is_not_remembered(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks, tailgate_memory_cache_seconds=0) as client:
        client.get("/api/memory/bank")
        client.get("/api/memory/bank")
    assert banks[CURATED].calls.count("get_bank_config") == 2


def old_run(created):
    return Run(
        request=Decision(decision=DECISION), source="scripted", model="scripted", created_at=created
    )


def test_runs_older_than_the_retention_are_pruned_and_the_recent_ones_stay(tmp_path, monkeypatch):
    now = datetime.now(UTC)
    old, recent = old_run((now - timedelta(days=15)).isoformat()), old_run(now.isoformat())
    with app_for(tmp_path, monkeypatch) as client:
        janitor = client.app.state.janitor
        # The janitor sweeps once on its own thread as the app starts. Stopped first, that sweep
        # cannot land between the saves and the sweep below and prune the old run before it.
        janitor.stop()
        store = client.app.state.store
        store.save(old)
        store.save(recent)
        pruned = janitor.sweep_once()[1]
        assert pruned == 1
        # Runs put in the store directly belong to no visitor, so only the owner can read them.
        owner = {"X-Tailgate-Access": CODE}
        assert client.get(f"/api/runs/{old.id}", headers=owner).status_code == 404
        assert client.get(f"/api/runs/{recent.id}", headers=owner).status_code == 200


def test_a_retention_of_zero_keeps_every_run(tmp_path, monkeypatch):
    old = old_run((datetime.now(UTC) - timedelta(days=400)).isoformat())
    with app_for(tmp_path, monkeypatch, tailgate_prune_days=0) as client:
        client.app.state.store.save(old)
        assert client.app.state.janitor.sweep_once()[1] == 0
        kept = client.get(f"/api/runs/{old.id}", headers={"X-Tailgate-Access": CODE})
        assert kept.status_code == 200


class Captured(logging.Handler):
    def __init__(self):
        super().__init__()
        self.lines: list[dict] = []

    def emit(self, record):
        self.lines.append(json.loads(record.getMessage()))


def test_every_request_and_run_leaves_one_structured_line_without_secrets_or_text(
    tmp_path, monkeypatch
):
    capture = Captured()
    logs.LOGGER.addHandler(capture)
    logs.LOGGER.setLevel(logging.INFO)
    try:
        mock, clock = MockGemini(), FakeClock()
        monkeypatch.setattr(
            "tailgate.api.GeminiLLM",
            lambda config, temperature, pacer: gemini(mock, clock, limiter=pacer),
        )
        private = "A very private plan about quietly acquiring our competitor"
        options = {"peer": ("127.0.0.1", 40000)}
        with app_for(tmp_path, monkeypatch, factory=None, banks=Banks(), **options) as client:
            headers = {"X-Forwarded-For": "198.51.100.77", "X-Tailgate-Access": "wrong"}
            # The wrong code is sent once: every request that carries one is counted as a guess.
            created = launch(client, {**REAL, "decision": private, "swarm": False}, headers)
            assert created.status_code == 202, created.text
            record = wait_for(client, created.json()["id"], {"X-Forwarded-For": "198.51.100.77"})
    finally:
        logs.LOGGER.removeHandler(capture)
    text = json.dumps(capture.lines)
    assert record["status"] == "completed"
    assert "198.51.100.77" not in text and "wrong" not in text and private not in text
    assert not any(secret in text for secret in SECRETS)
    requests = [line for line in capture.lines if line["event"] == "request"]
    assert requests and all(
        {"ts", "client", "visitor", "route", "status", "ms", "method"} <= set(line)
        for line in requests
    )
    assert any(line["route"] == "/api/runs" and line["status"] == 202 for line in requests)
    assert any(line["route"] == "/api/runs/{run_id}" for line in requests)
    assert all(len(line["client"]) == 12 for line in requests)
    [started] = [line for line in capture.lines if line["event"] == "run_started"]
    assert started["run_id"] == record["id"] and started["provider"] == "gemini"
    [done] = [line for line in capture.lines if line["event"] == "run_finished"]
    assert done["run_id"] == record["id"] and done["outcome"] == "completed"
    assert done["memory"] is False and done["rounds"] == len(record["rounds"])
    assert done["requests"] == len(mock.requests) > 0, "the run's own requests are counted"
    # The same count is in the record, on its `completed` event, for the page to show.
    completed = record["events"][-1]
    assert completed["kind"] == "completed" and completed["data"]["requests"] == done["requests"]
    assert isinstance(done["seconds"], float)
