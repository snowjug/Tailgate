"""Resilience proofs for the Groq client and the roles that depend on it.

Every scenario uses httpx mock transports (tests/groq_mock.py): no network, no model output."""

import json

import pytest
from groq_mock import (
    FAKE_KEY,
    FAULTS,
    SECRET_BODY,
    FakeClock,
    MockGroq,
    fenced,
    groq,
    status,
    tool_use_failed,
)

from tailgate.llm.base import ProviderError, StepError, ask
from tailgate.memory.null import NullMemory
from tailgate.models import Decision, Strategy
from tailgate.orchestrator import Orchestrator

TRANSIENT = {
    "429": status(429),
    "500": status(500),
    "502": status(502),
    "503": status(503),
    "504": status(504),
    "408": status(408),
    "timeout": FAULTS["timeout"],
    "connection": FAULTS["connection-refused"],
}


@pytest.mark.parametrize("fault", TRANSIENT.values(), ids=TRANSIENT.keys())
def test_complete_retries_transient_failures_with_backoff(fault):
    mock, clock = MockGroq({0: fault}), FakeClock()
    llm = groq(mock, clock)
    try:
        assert json.loads(llm.complete([{"role": "user", "content": '{"role": "Strategist"}'}]))
    finally:
        llm.close()
    assert len(mock.requests) == 2
    assert clock.sleeps == [1.0]


def test_retry_after_is_waited_out_in_full_and_bad_values_fall_back_to_backoff():
    for header, total in [("2", 2.0), ("900", 900.0), ("soon", 1.0)]:
        clock = FakeClock()
        llm = groq(MockGroq({0: status(429, **{"retry-after": header})}), clock)
        llm.complete([{"role": "user", "content": '{"role": "Strategist"}'}])
        llm.close()
        assert sum(clock.sleeps) == total, header
        assert max(clock.sleeps) <= 300.0


def test_a_rate_limit_wait_is_not_a_failed_attempt():
    mock, clock = (
        MockGroq({index: status(429, **{"retry-after": "1"}) for index in range(5)}),
        FakeClock(),
    )
    llm = groq(mock, clock)
    assert json.loads(llm.complete([{"role": "user", "content": '{"role": "Strategist"}'}]))
    llm.close()
    assert len(mock.requests) == 6 and sum(clock.sleeps) == 5.0


def test_endless_rate_limiting_ends_in_a_sanitized_provider_error():
    mock, clock = MockGroq(always=status(429, **{"retry-after": "1"})), FakeClock()
    llm = groq(mock, clock)
    with pytest.raises(ProviderError, match="rate limited") as caught:
        llm.complete([{"role": "user", "content": "{}"}])
    llm.close()
    assert len(mock.requests) == 7 and SECRET_BODY not in str(caught.value)


def test_retries_are_bounded_exponential_and_never_leak_the_response_body():
    mock, clock = MockGroq(always=status(503)), FakeClock()
    llm = groq(mock, clock)
    with pytest.raises(ProviderError) as caught:
        llm.complete([{"role": "user", "content": "{}"}])
    llm.close()
    assert len(mock.requests) == 4
    assert clock.sleeps == [1.0, 2.0, 4.0]
    assert SECRET_BODY not in str(caught.value) and FAKE_KEY not in str(caught.value)


@pytest.mark.parametrize("code", [401, 403, 404, 422])
def test_non_transient_client_errors_are_not_retried(code):
    mock, clock = MockGroq(always=status(code)), FakeClock()
    llm = groq(mock, clock)
    with pytest.raises(ProviderError, match=f"HTTP {code}"):
        llm.complete([{"role": "user", "content": "{}"}])
    llm.close()
    assert len(mock.requests) == 1 and clock.sleeps == []


def test_bad_request_without_a_rejected_generation_is_not_retried():
    mock = MockGroq(always=status(400))
    llm = groq(mock)
    with pytest.raises(ProviderError, match="HTTP 400"):
        llm.complete([{"role": "user", "content": "{}"}])
    llm.close()
    assert len(mock.requests) == 1


def test_tool_use_failed_surfaces_the_rejected_text_for_repair():
    llm = groq(MockGroq(always=tool_use_failed))
    assert llm.complete([{"role": "user", "content": "{}"}]) == (
        "<function=plan>{not valid json</function>"
    )
    llm.close()


def test_fenced_json_needs_no_repair_prompt():
    mock = MockGroq(always=fenced)
    llm = groq(mock)
    result, model = ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert model == "primary" and len(mock.requests) == 1
    assert result.plan_summary


@pytest.mark.parametrize("fault", FAULTS.values(), ids=FAULTS.keys())
def test_one_bad_completion_is_recovered_by_the_same_model(fault):
    mock = MockGroq({0: fault})
    llm = groq(mock)
    try:
        result, model = ask(llm, "Strategist", {}, Strategy)
    finally:
        llm.close()
    assert result.plan_summary and model == "primary"
    assert set(mock.models) == {"primary"} and len(mock.requests) <= 4


def test_repair_prompt_carries_the_validation_error():
    mock = MockGroq({0: FAULTS["schema-violation"]})
    llm = groq(mock)
    ask(llm, "Strategist", {}, Strategy)
    llm.close()
    repair = mock.requests[1]["messages"]
    assert repair[-2]["role"] == "assistant" and "not a list" in repair[-2]["content"]
    assert repair[-1]["content"].startswith("Repair the JSON. Validation error:")


def test_persistently_invalid_output_falls_back_to_the_secondary_model():
    mock = MockGroq(by_model={"primary": FAULTS["not-json"]})
    llm = groq(mock)
    result, model = ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert model == "secondary" and result.plan_summary
    assert mock.models == ["primary"] * 3 + ["secondary"]


def test_primary_outage_falls_back_after_its_retry_budget():
    mock, clock = MockGroq(by_model={"primary": status(503)}), FakeClock()
    llm = groq(mock, clock)
    result, model = ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert model == "secondary" and result.plan_summary
    assert mock.models == ["primary"] * 4 + ["secondary"] and clock.sleeps == [1.0, 2.0, 4.0]


def test_total_outage_raises_one_sanitized_step_error():
    mock = MockGroq(always=status(503))
    llm = groq(mock)
    with pytest.raises(StepError) as caught:
        ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert len(mock.requests) == 8
    assert SECRET_BODY not in str(caught.value) and FAKE_KEY not in str(caught.value)


def ticketing_run(mock):
    llm = groq(mock)
    try:
        decision = Decision(decision="Launch a ticket platform holding seats", domain="ticketing")
        return Orchestrator(llm, NullMemory()).run(decision)
    finally:
        llm.close()


def signature(run):
    return (
        [r.attack.test_ids for r in run.rounds],
        run.final_strategy.countermeasures,
        [(r.test_id, r.passed) for r in run.final_regression],
    )


def test_a_single_bad_completion_never_changes_or_crashes_a_run():
    baseline_mock = MockGroq()
    baseline = ticketing_run(baseline_mock)
    assert baseline.status == "completed" and baseline.errors == []
    assert all(result.passed for result in baseline.final_regression)
    steps = len(baseline_mock.requests)
    assert steps >= 10
    for name, fault in FAULTS.items():
        for index in range(steps):
            mock = MockGroq({index: fault})
            run = ticketing_run(mock)
            where = f"{name} at request {index}"
            assert run.status == "completed" and run.errors == [], where
            assert signature(run) == signature(baseline), where
            assert {e.data["model"] for e in run.events if "model" in e.data} == {"primary"}, where


def test_total_outage_ends_as_a_recorded_failed_run_without_leaking_secrets():
    run = ticketing_run(MockGroq(always=status(503)))
    assert run.status == "failed" and run.errors
    assert run.events[-1].kind == "completed"
    strategy = next(event for event in run.events if event.kind == "strategy")
    assert strategy.data["model"] == "degraded"
    exported = run.model_dump_json()
    assert SECRET_BODY not in exported and FAKE_KEY not in exported


def test_losing_the_swarm_role_costs_only_the_hypothetical_consequences():
    baseline = ticketing_run(MockGroq())
    run = ticketing_run(MockGroq(always=None, by_role={"Swarm": lambda call: status(503)}))
    assert run.status == "completed"
    assert signature(run) == signature(baseline)
    assert run.errors and all(error.startswith("Swarm") for error in run.errors)
    assert all(round_.consequences == [] for round_ in run.rounds)


def test_losing_strategist_revisions_is_reported_as_unresolved_not_hidden():
    mock = MockGroq(by_role={"Strategist": lambda call: status(503) if call > 1 else None})
    run = ticketing_run(mock)
    assert run.status == "completed"
    assert run.errors and all(error.startswith("Strategist revision") for error in run.errors)
    assert run.report["unresolved"]
    assert any(not result.passed for result in run.final_regression)
