import json

import pytest

from tailgate.benchmark import (
    BenchmarkRequest,
    aggregate,
    metrics,
    run_benchmark,
    update_readme,
    validate_pair,
)
from tailgate.config import Settings
from tailgate.models import Attack, Decision, Round, Run, Strategy
from tailgate.verifier.engine import execute


def handmade_run():
    plan = Strategy(plan_summary="Baseline", countermeasures=[], rationale="Existing system")
    failure = execute("TK-PAY-AFTER-EXPIRY", [])
    run = Run(
        request=Decision(decision="Launch ticket platform", domain="ticketing"),
        source="scripted",
        model="scripted",
        lessons=[
            {"domain": "ecommerce", "failure_class": "async-payment-after-reservation-expiry"}
        ],
    )
    for number in [1, 2]:
        run.rounds.append(
            Round(
                number=number,
                strategy=plan,
                revised_strategy=plan,
                attack=Attack(
                    test_ids=[failure.test_id], hypothesis="Late pay", rationale="Lifecycle"
                ),
                results=[failure],
                regression=[failure],
            )
        )
    return run


def test_metrics_on_handmade_records_and_censored_rounds():
    run = handmade_run()
    assert metrics(run) == {
        "known_failure_modes": 1,
        "failure_detection_rate": 1,
        "repeated_failed_approaches": 1,
        "valid_executable_tests": 2,
        "regression_tests_passed": 0,
        "rounds_required": None,
        "cross_domain_transfer": 1,
    }
    run2 = handmade_run()
    run2.rounds[1].results = [
        execute(
            "TK-PAY-AFTER-EXPIRY",
            ["reservation_validation", "payment_reconciliation", "state_transition_rules"],
        )
    ]
    summary = aggregate([run, run2])
    assert summary["failure_detection_rate"] == {"mean": 0.75, "min": 0.5, "max": 1}
    assert summary["rounds_required"] is None


def test_scripted_harness_records_both_arms_without_claiming_real_evidence(tmp_path):
    settings = Settings(results_dir=tmp_path)
    manifest = run_benchmark(BenchmarkRequest(repetitions=1), settings, "scripted-test")
    assert manifest["status"] == "completed"
    assert manifest["source"] == manifest["memory_backend"] == "scripted"
    assert manifest["summary"]["off"]["rounds_required"]["mean"] == 3
    for arm in ("off", "on"):
        record = Run.model_validate_json(
            (tmp_path / "scripted-test" / f"0-{arm}-ticketing.json").read_text()
        )
        assert record.source == "scripted"
        assert bool(record.lessons) == (arm == "on")
    readme = tmp_path / "README.md"
    readme.write_text("unchanged")
    with pytest.raises(ValueError, match="real-model"):
        update_readme(tmp_path / "scripted-test", readme)
    assert readme.read_text() == "unchanged"
    saved = json.loads((tmp_path / "scripted-test/manifest.json").read_text())
    assert saved == manifest


def test_fairness_rejects_mismatched_budget_and_scripted_real_claims():
    off = handmade_run()
    on = handmade_run()
    on.request.memory = True
    validate_pair(off, on)
    on.request.seed += 1
    with pytest.raises(ValueError, match="paired settings"):
        validate_pair(off, on)
    on.request.seed = off.request.seed
    with pytest.raises(ValueError, match="Real benchmark"):
        validate_pair(off, on, real=True)


def test_a_live_profile_run_is_never_benchmark_evidence():
    off, on = handmade_run(), handmade_run()
    on.request.memory = True
    validate_pair(off, on)
    for run in (off, on):
        run.request.live = ["fresh_tests"]
    with pytest.raises(ValueError, match="live-profile"):
        validate_pair(off, on)


def test_real_benchmark_refuses_insufficient_repetitions_and_missing_keys(tmp_path):
    settings = Settings(results_dir=tmp_path, groq_api_key="", hindsight_api_key="")
    with pytest.raises(ValueError, match="five"):
        run_benchmark(BenchmarkRequest(provider="groq", repetitions=1), settings)
    with pytest.raises(ValueError, match="GROQ_API_KEY"):
        run_benchmark(BenchmarkRequest(provider="groq"), settings)
    assert list(tmp_path.iterdir()) == []
