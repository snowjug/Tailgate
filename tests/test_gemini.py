"""Resilience proofs for the Gemini client and the roles that depend on it.

Every scenario uses httpx mock transports (tests/gemini_mock.py): no network, no real key, no
model output."""

import json

import httpx
import pytest
from gemini_mock import (
    FAKE_GEMINI_KEY,
    HIGH_DEMAND_503,
    INVALID_KEY,
    LEAKY_BODY,
    NOT_FOUND,
    PER_DAY,
    PER_MINUTE,
    MockGemini,
    failure,
    gemini,
    leaky,
)
from groq_mock import FAULTS, FakeClock, status

from tailgate.config import Settings
from tailgate.llm.base import CredentialsRejected, ProviderError, QuotaPaused, StepError, ask
from tailgate.llm.gemini import GeminiLLM
from tailgate.llm.limiter import RequestLimiter
from tailgate.memory.null import NullMemory
from tailgate.models import Decision, Strategy
from tailgate.orchestrator import Orchestrator

STRATEGIST = [{"role": "user", "content": '{"role": "Strategist"}'}]
# Faults that must cost a retry or a repair on the same model and nothing else.
SWEEP = {
    "high-demand": HIGH_DEMAND_503,
    "per-minute-quota": PER_MINUTE,
    "timeout": FAULTS["timeout"],
    "connection-refused": FAULTS["connection-refused"],
    "not-json": FAULTS["not-json"],
    "html-body": FAULTS["html-body"],
    "empty-choices": FAULTS["empty-choices"],
    "empty-content": FAULTS["empty-content"],
    "schema-violation": FAULTS["schema-violation"],
    "unsupported-ids": FAULTS["unsupported-ids"],
}


def complete(mock, **options):
    llm = gemini(mock, **options)
    try:
        return json.loads(llm.complete(STRATEGIST))
    finally:
        llm.close()


def ticketing_run(mock, **overrides):
    llm = gemini(mock)
    try:
        decision = Decision(
            decision="Launch a ticket platform holding seats",
            domain="ticketing",
            provider="gemini",
            **overrides,
        )
        return Orchestrator(llm, NullMemory()).run(decision)
    finally:
        llm.close()


def signature(run):
    return (
        [r.attack.test_ids for r in run.rounds],
        run.final_strategy.countermeasures,
        [(r.test_id, r.passed) for r in run.final_regression],
    )


def test_the_request_is_what_the_real_endpoint_accepts():
    mock = MockGemini()
    llm = gemini(mock)
    result, model = ask(llm, "Strategist", {"countermeasure_catalog": ["waiting_queue"]}, Strategy)
    llm.close()
    assert model == "primary" and result.plan_summary and len(mock.requests) == 1
    body = mock.requests[0]
    assert set(body) == {
        "model",
        "messages",
        "temperature",
        "max_completion_tokens",
        "response_format",
    }, "no seed (a 400 on the real endpoint) and no reasoning_effort (it cut no latency)"
    assert body["response_format"] == {"type": "json_object"}
    roles = [message["role"] for message in body["messages"]]
    assert roles == ["system", "user"], "the endpoint reads only one system message"
    system = body["messages"][0]["content"]
    assert system.startswith("JSON schema: ") and "You are Tailgate's Strategist" in system
    assert system.index("JSON schema: ") < system.index("You are Tailgate's Strategist")
    assert mock.headers[0]["authorization"] == f"Bearer {FAKE_GEMINI_KEY}"


def test_the_stand_in_really_does_read_only_one_system_message():
    """Without this, the merge above could be removed and every other test would still pass."""
    client = httpx.Client(transport=httpx.MockTransport(MockGemini()))
    body = {
        "model": "primary",
        "messages": [
            {"role": "system", "content": "JSON schema: {}"},
            {"role": "system", "content": "You are Tailgate's Strategist."},
            {"role": "user", "content": '{"role": "Strategist"}'},
        ],
    }
    answer = client.post(
        "https://stand-in.invalid/chat/completions",
        json=body,
        headers={"Authorization": f"Bearer {FAKE_GEMINI_KEY}"},
    )
    assert "hypotheses" in answer.json()["choices"][0]["message"]["content"]
    seeded = client.post(
        "https://stand-in.invalid/chat/completions",
        json={**body, "seed": 42},
        headers={"Authorization": f"Bearer {FAKE_GEMINI_KEY}"},
    )
    assert seeded.status_code == 400 and seeded.json()[0]["error"]["status"] == "INVALID_ARGUMENT"


def test_a_full_run_takes_one_request_per_step_and_is_labelled_gemini():
    mock = MockGemini()
    run = ticketing_run(mock)
    assert run.status == "completed" and run.errors == [] and run.source == "gemini"
    assert all(result.passed for result in run.final_regression)
    assert {event.data["model"] for event in run.events if "model" in event.data} == {"primary"}
    steps = [e for e in run.events if "model" in e.data and e.kind != "started"]
    assert len(mock.requests) == len(steps) > 0


@pytest.mark.parametrize(
    "fault",
    [
        HIGH_DEMAND_503,
        failure(500, "INTERNAL"),
        status(408),
        FAULTS["timeout"],
        FAULTS["connection-refused"],
    ],
    ids=["503-high-demand", "500", "408", "timeout", "connection"],
)
def test_complete_retries_a_transient_failure_once_after_a_second(fault):
    mock, clock = MockGemini({0: fault}), FakeClock()
    assert complete(mock, clock=clock)
    assert len(mock.requests) == 2 and clock.sleeps == [1.0]


def test_a_503_is_answered_with_a_retry_after_pause_when_google_gives_one():
    mock, clock = MockGemini({0: status(503, **{"retry-after": "5"})}), FakeClock()
    assert complete(mock, clock=clock) and clock.sleeps == [5.0]


def test_high_demand_is_retried_once_and_then_the_next_model_answers():
    """It is per model, so a second failure hands over rather than hammering the same model."""
    mock, clock = MockGemini(by_model={"primary": HIGH_DEMAND_503}), FakeClock()
    llm = gemini(mock, clock)
    result, model = ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert model == "secondary" and result.plan_summary
    assert mock.models == ["primary"] * 2 + ["secondary"] and clock.sleeps == [1.0]
    assert llm.limiter.incidents == {"server_error": 2}


def test_a_stalled_request_is_cut_off_after_thirty_seconds_not_sixty():
    llm = gemini(MockGemini())
    try:
        assert llm.client.timeout == httpx.Timeout(30)
        assert llm.fallback is not None and llm.fallback.client is llm.client
    finally:
        llm.close()


def test_a_total_outage_raises_one_sanitized_step_error_and_counts_every_attempt():
    mock = MockGemini(always=leaky(503, "UNAVAILABLE"))
    llm = gemini(mock)
    with pytest.raises(StepError) as caught:
        ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert len(mock.requests) == 4 and llm.limiter.requests == 4
    assert "retries exhausted after 2 attempts (HTTP 503)" in str(caught.value)
    assert FAKE_GEMINI_KEY not in str(caught.value) and "provider-secret-body" not in str(
        caught.value
    )


def test_a_per_minute_quota_waits_for_the_delay_google_asks_for():
    mock, clock = MockGemini({0: PER_MINUTE}), FakeClock()
    llm = gemini(mock, clock)
    assert json.loads(llm.complete(STRATEGIST))
    llm.close()
    assert len(mock.requests) == 2 and sum(clock.sleeps) == pytest.approx(20.0)
    assert llm.limiter.incidents == {"rate_limited": 1}


def test_a_rate_limit_wait_is_not_a_failed_attempt_and_endless_ones_end_in_an_error():
    mock, clock = (
        MockGemini({i: status(429, **{"retry-after": "1"}) for i in range(5)}),
        FakeClock(),
    )
    assert complete(mock, clock=clock) and len(mock.requests) == 6
    endless = MockGemini(always=leaky(429, "RESOURCE_EXHAUSTED"))
    llm = gemini(endless, FakeClock())
    with pytest.raises(ProviderError, match="rate limited") as caught:
        llm.complete(STRATEGIST)
    llm.close()
    assert len(endless.requests) == 7 and "provider-secret-body" not in str(caught.value)


def test_a_per_day_quota_is_a_wall_until_midnight_pacific_and_never_a_silent_fallback():
    clock = FakeClock()
    limiter = RequestLimiter(clock=clock.time, sleep=clock.sleep, max_wait=90)
    mock = MockGemini(always=PER_DAY)
    llm = gemini(mock, clock, limiter=limiter)
    with pytest.raises(QuotaPaused, match="Gemini request limit reached") as wall:
        ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert mock.models == ["primary"], "no other model, and no other provider, is tried"
    assert wall.value.wait_seconds == pytest.approx(35_200, abs=2), "09:46:40 to midnight Pacific"
    assert "asked to pause by the provider" in str(wall.value)
    assert clock.sleeps == []


def test_a_caller_that_may_wait_sleeps_through_a_daily_quota_until_it_resets():
    clock = FakeClock()
    mock = MockGemini({0: PER_DAY})
    llm = gemini(mock, clock)
    assert json.loads(llm.complete(STRATEGIST))
    llm.close()
    assert sum(clock.sleeps) == pytest.approx(35_200, abs=2) and max(clock.sleeps) <= 300.0


def test_a_model_the_key_cannot_use_is_skipped_for_good_without_wasting_requests():
    mock = MockGemini(by_model={"primary": NOT_FOUND})
    llm = gemini(mock)
    _, first = ask(llm, "Strategist", {}, Strategy)
    _, second = ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert first == second == "secondary"
    assert mock.models == ["primary", "secondary", "secondary"]
    assert llm.limiter.unusable == {"primary"}


def test_every_model_unusable_ends_in_one_clear_step_error_not_a_retry_storm():
    mock = MockGemini(always=NOT_FOUND)
    llm = gemini(mock)
    with pytest.raises(StepError, match="not available to this key"):
        ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert len(mock.requests) == 2


@pytest.mark.parametrize("code", [401, 403])
def test_a_refused_key_stops_everything_at_once_with_a_message_that_says_what_to_check(code):
    mock = MockGemini(always=failure(code, "PERMISSION_DENIED"))
    llm = gemini(mock)
    with pytest.raises(CredentialsRejected, match="GEMINI_API_KEY") as caught:
        ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert len(mock.requests) == 1, "no fallback model, no retry: the key is the problem"
    assert f"HTTP {code}" in str(caught.value)


def test_an_invalid_key_is_the_400_google_answers_and_is_told_apart_from_a_bad_request():
    llm = GeminiLLM(
        Settings(gemini_api_key="not-the-key", gemini_models="primary,secondary"),
        transport=httpx.MockTransport(MockGemini()),
        pacer=RequestLimiter(),
    )
    with pytest.raises(CredentialsRejected, match="HTTP 400"):
        ask(llm, "Strategist", {}, Strategy)
    llm.close()
    unrelated = MockGemini(
        always=failure(400, "INVALID_ARGUMENT", "Request contains an invalid argument")
    )
    llm = gemini(unrelated)
    with pytest.raises(StepError, match="HTTP 400 INVALID_ARGUMENT") as caught:
        ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert len(unrelated.requests) == 2, "an ordinary bad request still tries the next model"
    assert not isinstance(caught.value, CredentialsRejected)


def test_a_run_with_a_refused_key_ends_failed_with_one_clear_message_and_no_crash():
    mock = MockGemini(always=INVALID_KEY)
    run = ticketing_run(mock)
    assert run.status == "failed" and len(mock.requests) == 1
    assert run.errors == [
        "run: Gemini rejected the API key (HTTP 400); check GEMINI_API_KEY and restart the backend"
    ]
    assert run.events[-1].kind == "completed" and run.events[-1].data["status"] == "failed"
    assert run.rounds == [] and run.completed_at is not None


@pytest.mark.parametrize(
    "fault",
    [
        leaky(400, "INVALID_ARGUMENT"),
        leaky(401, "UNAUTHENTICATED"),
        leaky(403, "PERMISSION_DENIED"),
        leaky(404, "NOT_FOUND"),
        leaky(429, "RESOURCE_EXHAUSTED"),
        leaky(500, "INTERNAL"),
        leaky(503, "UNAVAILABLE"),
    ],
    ids=["400", "401", "403", "404", "429", "500", "503"],
)
def test_the_key_and_the_body_of_an_error_never_reach_a_record_a_message_or_the_ledger(
    fault, tmp_path
):
    clock = FakeClock()
    limiter = RequestLimiter(
        clock=clock.time, sleep=clock.sleep, max_wait=90, state_path=tmp_path / "gemini-quota.json"
    )
    mock = MockGemini(always=fault)
    run = ticketing_run_with(mock, clock, limiter)
    shown = [
        run.model_dump_json(),
        limiter.ledger_path.read_text(),
        (tmp_path / "gemini-quota.json").read_text(),
    ]
    for text in shown:
        assert FAKE_GEMINI_KEY not in text and "provider-secret-body" not in text
    llm = gemini(MockGemini(always=fault), clock, limiter=limiter)
    try:
        ask(llm, "Strategist", {}, Strategy)
    except (StepError, ProviderError) as exc:
        assert FAKE_GEMINI_KEY not in str(exc) and "provider-secret-body" not in str(exc)
    llm.close()
    assert LEAKY_BODY not in "".join(shown)


def ticketing_run_with(mock, clock, limiter):
    llm = gemini(mock, clock, limiter=limiter)
    try:
        decision = Decision(
            decision="Launch a ticket platform holding seats",
            domain="ticketing",
            provider="gemini",
            initial_plan="strategist",
        )
        return Orchestrator(llm, NullMemory()).run(decision)
    finally:
        llm.close()


def test_a_single_bad_completion_never_changes_or_crashes_a_run():
    baseline_mock = MockGemini()
    baseline = ticketing_run(baseline_mock)
    assert baseline.status == "completed" and baseline.errors == []
    steps = len(baseline_mock.requests)
    assert steps >= 8
    for name, fault in SWEEP.items():
        for index in range(steps):
            mock = MockGemini({index: fault})
            run = ticketing_run(mock)
            where = f"{name} at request {index}"
            assert run.status == "completed" and run.errors == [], where
            assert signature(run) == signature(baseline), where
            assert {e.data["model"] for e in run.events if "model" in e.data} == {"primary"}, where


def test_a_repair_prompt_carries_the_validation_error_and_still_has_one_system_message():
    mock = MockGemini({0: FAULTS["schema-violation"]})
    llm = gemini(mock)
    ask(llm, "Strategist", {}, Strategy)
    llm.close()
    repair = mock.requests[1]["messages"]
    assert [m["role"] for m in repair] == ["system", "user", "assistant", "user"]
    assert "not a list" in repair[-2]["content"]
    assert repair[-1]["content"].startswith("Repair the JSON. Validation error:")


def test_every_attempt_is_in_the_ledger_with_its_status_and_the_model_that_was_asked(tmp_path):
    clock = FakeClock()
    limiter = RequestLimiter(clock=clock.time, sleep=clock.sleep, state_path=tmp_path / "q.json")
    mock = MockGemini({0: HIGH_DEMAND_503, 2: FAULTS["timeout"]})
    llm = gemini(mock, clock, limiter=limiter)
    assert json.loads(llm.complete(STRATEGIST)) and json.loads(llm.complete(STRATEGIST))
    llm.close()
    lines = [json.loads(line) for line in limiter.ledger_path.read_text().splitlines()]
    assert [line["outcome"] for line in lines] == [503, 200, "ReadTimeout", 200]
    assert {line["model"] for line in lines} == {"primary"}
    assert all(line["seconds"] >= 0 for line in lines)
    assert json.loads((tmp_path / "q.json").read_text())["total"] == 4 == limiter.requests


def test_a_client_made_without_a_limiter_still_spends_from_the_shared_budget(tmp_path):
    settings = Settings(
        gemini_api_key=FAKE_GEMINI_KEY, runs_dir=tmp_path / "runs", gemini_rpm=7, gemini_daily_cap=9
    )
    llm = GeminiLLM(settings, transport=httpx.MockTransport(MockGemini()))
    assert json.loads(llm.complete(STRATEGIST))
    llm.close()
    assert (llm.limiter.rpm, llm.limiter.daily_cap) == (7, 9)
    stored = json.loads((tmp_path / "runs" / "gemini-quota.json").read_text())
    assert stored["total"] == 1 and len(stored["sent"]) == 1


def test_a_backend_with_its_own_run_store_still_spends_from_the_budget_of_the_key(tmp_path):
    """A throwaway test stack keeps its own RUNS_DIR but names the folder that holds the count."""
    shared = tmp_path / "runs"
    settings = Settings(
        gemini_api_key=FAKE_GEMINI_KEY, runs_dir=tmp_path / "scratch", gemini_state_dir=shared
    )
    assert settings.gemini_state_path == shared / "gemini-quota.json"
    for _ in range(2):
        llm = GeminiLLM(settings, transport=httpx.MockTransport(MockGemini()))
        assert json.loads(llm.complete(STRATEGIST))
        llm.close()
    assert json.loads((shared / "gemini-quota.json").read_text())["total"] == 2
    assert len((shared / "gemini-quota.jsonl").read_text().splitlines()) == 2
    assert not (tmp_path / "scratch").exists(), "nothing is written beside the run store"
    assert (
        Settings(runs_dir=tmp_path / "r").gemini_state_path == tmp_path / "r" / "gemini-quota.json"
    )
    assert Settings(gemini_state_dir="").gemini_state_dir is None


def test_a_key_is_required():
    with pytest.raises(ValueError, match="GEMINI_API_KEY"):
        GeminiLLM(Settings(gemini_api_key=""))


def test_the_daily_cap_stops_a_real_client_before_it_sends_another_request():
    clock = FakeClock()
    limiter = RequestLimiter(rpm=100, daily_cap=2, max_wait=90, clock=clock.time, sleep=clock.sleep)
    mock = MockGemini()
    llm = gemini(mock, clock, limiter=limiter)
    llm.complete(STRATEGIST)
    llm.complete(STRATEGIST)
    with pytest.raises(QuotaPaused, match=r"daily cap of 2 requests"):
        ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert len(mock.requests) == 2, "the third request was never sent"
