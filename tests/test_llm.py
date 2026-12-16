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
    model_not_found,
    status,
    tool_use_failed,
    wrong_text,
)

from tailgate.agents.strategist import normalizer
from tailgate.config import Settings
from tailgate.llm.base import ProviderError, StepError, ask
from tailgate.memory.null import NullMemory
from tailgate.models import Decision, Strategy
from tailgate.orchestrator import Orchestrator
from tailgate.verifier.catalog import countermeasures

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


def ticketing_run(mock, **overrides):
    llm = groq(mock)
    try:
        decision = Decision(
            decision="Launch a ticket platform holding seats", domain="ticketing", **overrides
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


def test_a_single_bad_completion_never_changes_or_crashes_a_run():
    baseline_mock = MockGroq()
    baseline = ticketing_run(baseline_mock)
    assert baseline.status == "completed" and baseline.errors == []
    assert all(result.passed for result in baseline.final_regression)
    steps = len(baseline_mock.requests)
    assert steps >= 8
    for name, fault in FAULTS.items():
        for index in range(steps):
            mock = MockGroq({index: fault})
            run = ticketing_run(mock)
            where = f"{name} at request {index}"
            assert run.status == "completed" and run.errors == [], where
            assert signature(run) == signature(baseline), where
            assert {e.data["model"] for e in run.events if "model" in e.data} == {"primary"}, where


def test_total_outage_ends_as_a_recorded_failed_run_without_leaking_secrets():
    run = ticketing_run(MockGroq(always=status(503)), initial_plan="strategist")
    assert run.status == "failed" and run.errors
    assert run.events[-1].kind == "completed"
    strategy = next(event for event in run.events if event.kind == "strategy")
    assert strategy.data["model"] == "degraded"
    exported = run.model_dump_json()
    assert SECRET_BODY not in exported and FAKE_KEY not in exported
    baseline = ticketing_run(MockGroq(always=status(503)))
    assert baseline.status == "failed" and baseline.errors
    assert next(e for e in baseline.events if e.kind == "strategy").data["source"] == "baseline"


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


def test_a_model_the_key_cannot_use_is_skipped_for_good_without_wasting_requests():
    mock = MockGroq(by_model={"primary": model_not_found})
    llm = groq(mock)
    _, first = ask(llm, "Strategist", {}, Strategy)
    _, second = ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert first == second == "secondary"
    assert mock.models == ["primary", "secondary", "secondary"]
    assert llm.pacer.unusable == {"primary"}


def test_every_model_unusable_ends_in_one_clear_step_error_not_a_retry_storm():
    mock = MockGroq(always=model_not_found)
    llm = groq(mock)
    with pytest.raises(StepError, match="not available to this key"):
        ask(llm, "Strategist", {}, Strategy)
    llm.close()
    assert len(mock.requests) == 2


def test_the_fallback_chain_is_configurable_and_deduplicated():
    settings = Settings(
        groq_api_key=FAKE_KEY,
        groq_model="a",
        groq_fallback_model="x",
        groq_fallback_models="b, c,a",
    )
    assert settings.groq_models == ["a", "b", "c"]
    assert Settings(groq_api_key=FAKE_KEY).groq_models == [
        "openai/gpt-oss-120b",
        "openai/gpt-oss-20b",
    ]


def test_fixable_slips_cost_no_extra_request_but_unusable_output_is_still_repaired():
    spelled = wrong_text(
        '{"plan_summary": "p", "countermeasures": ["Waiting Queue", "made_up"], "rationale": "r"}'
    )
    mock, notes = MockGroq({0: spelled}), []
    llm = groq(mock)
    result, _ = ask(
        llm, "Strategist", {"countermeasure_catalog": []}, Strategy, **plan_hooks(notes)
    )
    assert result.countermeasures == ["waiting_queue"] and len(mock.requests) == 1
    assert "made_up" in notes[0]
    hopeless = MockGroq({0: FAULTS["unsupported-ids"]})
    llm = groq(hopeless)
    fixed, _ = ask(llm, "Strategist", {}, Strategy, **plan_hooks([]))
    assert fixed.plan_summary.startswith("Scripted") and len(hopeless.requests) == 2
    llm.close()


def plan_hooks(notes):
    allowed = countermeasures("ecommerce")

    def validate(strategy):
        if set(strategy.countermeasures) - set(allowed):
            raise ValueError("Use only countermeasure IDs from the supplied catalog")

    return {"validate": validate, "normalize": normalizer(allowed), "notes": notes}


def test_a_repaired_step_says_so_in_its_notes():
    mock, notes = MockGroq({0: FAULTS["schema-violation"]}), []
    llm = groq(mock)
    ask(llm, "Strategist", {}, Strategy, notes=notes)
    llm.close()
    assert len(mock.requests) == 2 and notes[0].startswith("1 repair request(s) needed:")


def test_provider_trouble_is_counted_by_kind_for_the_record():
    mock = MockGroq({0: status(429), 1: FAULTS["timeout"], 2: status(503)})
    llm = groq(mock)
    llm.complete([{"role": "user", "content": '{"role": "Strategist"}'}])
    llm.close()
    assert llm.pacer.incidents == {"rate_limited": 1, "network_error": 1, "server_error": 1}
    assert llm.pacer.requests == 4
