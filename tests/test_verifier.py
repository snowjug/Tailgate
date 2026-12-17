import json
import random
from concurrent.futures import ThreadPoolExecutor
from itertools import chain, combinations

import pytest

from tailgate.sim.lifecycle import DeliveryGuard
from tailgate.verifier.catalog import LESSONS, REQUIRED_FIXES, catalog, countermeasures
from tailgate.verifier.engine import SIMULATORS, execute, run_regression
from tailgate.verifier.invariants import INVARIANTS

SEEDS = [0, 1, 2, 3, 7, 42, 99, 1234, 2**31 - 1]
LOAD = "EC-LOAD-TIMEOUT"  # 10,000 simulated payments: sampled instead of exhausted
FAST = [spec for spec in catalog() if spec.id != LOAD]
DEVOPS = [spec.id for spec in catalog("devops")]
OTHER_DOMAINS_WORDS = ("seat", "stock", "payment", "order", "booking", "customer")


def subsets(items):
    return chain.from_iterable(combinations(items, size) for size in range(len(items) + 1))


def test_every_catalog_entry_has_one_simulator_invariant_and_fix_set():
    ids = {spec.id for spec in catalog()}
    assert ids == set(SIMULATORS) == set(INVARIANTS) == set(REQUIRED_FIXES)
    for spec in catalog():
        assert REQUIRED_FIXES[spec.id] <= set(countermeasures(spec.domain))


def test_llm_facing_text_never_reveals_which_countermeasure_fixes_a_test():
    leaks = {fix for spec in catalog() for fix in countermeasures(spec.domain)}
    for spec in catalog():
        text = f"{spec.description} {spec.invariant}".lower()
        assert not [fix for fix in leaks if fix in text or fix.replace("_", " ") in text]


@pytest.mark.parametrize("spec", FAST, ids=lambda spec: spec.id)
def test_a_test_passes_exactly_when_every_required_countermeasure_is_present(spec):
    required = REQUIRED_FIXES[spec.id]
    for seed in SEEDS:
        for chosen in subsets(countermeasures(spec.domain)):
            result = execute(spec.id, list(chosen), seed)
            assert result.passed == (required <= set(chosen)), (spec.id, seed, chosen)


@pytest.mark.parametrize("seed", [0, 42])
def test_load_test_needs_both_admission_control_and_capacity(seed):
    noise = [fix for fix in countermeasures("ecommerce") if fix not in REQUIRED_FIXES[LOAD]]
    for chosen in subsets(sorted(REQUIRED_FIXES[LOAD])):
        for extra in ([], noise):
            result = execute(LOAD, [*chosen, *extra], seed)
            assert result.passed == (set(chosen) == REQUIRED_FIXES[LOAD]), (seed, chosen, extra)
    assert execute(LOAD, [], seed).evidence["timeout_rate"] > 0.5


def test_every_test_fails_without_fixes_and_passes_with_its_fix_set_for_each_seed():
    for spec in FAST:
        for seed in SEEDS:
            failing = execute(spec.id, [], seed)
            assert not failing.passed and failing.violations and failing.trace
            assert execute(spec.id, sorted(REQUIRED_FIXES[spec.id]), seed).passed


def test_seed_changes_the_adversarial_schedule_not_just_the_timestamps():
    for test_id in [
        "EC-DUPLICATE-CALLBACK",
        "TK-REPEATED-CALLBACK",
        "TK-DUP-ALLOCATION",
        "DO-RETRIED-JOB",
        "DO-STALE-LEASE",
        "DO-ENV-CLAIM",
        "DO-ARTIFACT-NO-RECORD",
        "DO-ROLLBACK-RACE",
    ]:
        shapes = {json.dumps(execute(test_id, [], seed).evidence) for seed in range(30)}
        assert len(shapes) > 1, test_id


@pytest.mark.parametrize("test_id", DEVOPS)
def test_seed_changes_which_events_the_devops_schedule_contains(test_id):
    def events(seed):
        return tuple(line.split(": ", 1)[1] for line in execute(test_id, [], seed).trace)

    assert len({events(seed) for seed in range(30)}) > 1
    assert all(not execute(test_id, [], seed).passed for seed in range(30))


@pytest.mark.parametrize("test_id", DEVOPS)
def test_the_devops_adversary_does_not_adapt_to_the_defences(test_id):
    for seed in SEEDS:
        traces = {
            tuple(execute(test_id, list(chosen), seed).trace)
            for chosen in subsets(countermeasures("devops"))
        }
        assert len(traces) == 1, (test_id, seed)


def test_verdict_is_derived_from_observations_never_set_by_the_simulator():
    phrases = {
        fix.replace("_", " ") for spec in catalog() for fix in countermeasures(spec.domain)
    } | {fix for spec in catalog() for fix in countermeasures(spec.domain)}
    for spec in catalog():
        for fixes in ([], sorted(REQUIRED_FIXES[spec.id]), countermeasures(spec.domain)):
            result = execute(spec.id, fixes, 5)
            assert result.passed == (not result.violations) == result.evidence["valid"]
            assert INVARIANTS[spec.id](result.evidence) == result.violations
            assert not [p for p in phrases if p in " ".join(result.violations).lower()]


def test_invariants_judge_handmade_observations():
    check = INVARIANTS
    assert check["TK-DUP-ALLOCATION"]({"customers": 3, "bookings": 1}) == []
    assert "3 bookings" in check["TK-DUP-ALLOCATION"]({"customers": 3, "bookings": 3})[0]
    assert check["TK-DUP-ALLOCATION"]({"customers": 3, "bookings": 0}) == [
        "no customer obtained the available seat"
    ]
    edge = {"orders": 10_000, "retries": 0}
    assert check[LOAD]({**edge, "timeout_rate": 0.01}) == []
    assert check[LOAD]({**edge, "timeout_rate": 0.0101})
    assert check[LOAD]({**edge, "timeout_rate": 0.0, "retries": 1})
    assert check["TK-PAID-NO-SEAT"]({"paid": False, "booked": False, "refunded": False}) == []
    assert check["TK-PAID-NO-SEAT"]({"paid": True, "booked": True, "refunded": False}) == []
    assert check["TK-PAID-NO-SEAT"]({"paid": True, "booked": False, "refunded": False})
    settled = {"holders": 1, "expired_payer_holds_unit": False, "refunded": True}
    assert check["TK-PAY-AFTER-EXPIRY"]({**settled, "payment_state": "refunded"}) == []
    assert check["TK-PAY-AFTER-EXPIRY"]({**settled, "payment_state": "paid"})
    assert check["TK-PAY-AFTER-EXPIRY"]({**settled, "payment_state": "refunded", "holders": 2})


def test_devops_invariants_judge_handmade_observations():
    check = INVARIANTS
    job = {"jobs": 1}
    assert check["DO-RETRIED-JOB"]({**job, "deployments": 1}) == []
    assert "2 deployments" in check["DO-RETRIED-JOB"]({**job, "deployments": 2})[0]
    assert check["DO-RETRIED-JOB"]({**job, "deployments": 0}), "a job that never applied is wrong"
    claim = {"pipelines": 3}
    assert check["DO-ENV-CLAIM"]({**claim, "lock_holders": 1}) == []
    assert "3 pipelines hold" in check["DO-ENV-CLAIM"]({**claim, "lock_holders": 3})[0]
    assert check["DO-ENV-CLAIM"]({**claim, "lock_holders": 2})
    assert check["DO-ENV-CLAIM"]({**claim, "lock_holders": 0}) == [
        "no pipeline obtained the free environment"
    ]

    def artifacts(published, recorded, unpublished):
        observed = {"published": published, "recorded": recorded, "unpublished": unpublished}
        return check["DO-ARTIFACT-NO-RECORD"](observed)

    assert artifacts(0, 0, 0) == []
    assert artifacts(3, 3, 0) == []
    assert artifacts(3, 1, 2) == []
    assert artifacts(1, 0, 1) == []
    assert "1 of 3 published artifacts" in artifacts(3, 1, 1)[0]
    assert "3 of 3 published artifacts" in artifacts(3, 0, 0)[0]
    settled = {
        "environment_owners": 1,
        "stale_deploy_applied": False,
        "rolled_back": True,
        "release_state": "rolled back",
    }
    assert check["DO-STALE-LEASE"](settled) == []
    for flaw, clause in [
        ({"environment_owners": 2}, "2 pipelines deploy"),
        ({"stale_deploy_applied": True}, "applied its release"),
        ({"rolled_back": False}, "never rolled back"),
        ({"release_state": "deployed"}, "release state is 'deployed'"),
        ({"release_state": "deploying"}, "release state is 'deploying'"),
    ]:
        [violation] = check["DO-STALE-LEASE"]({**settled, **flaw})
        assert clause in violation, flaw
    assert (
        len(check["DO-STALE-LEASE"]({**settled, "rolled_back": False, "release_state": "x"})) == 2
    )
    race = {
        "live_release": "release 3",
        "latest_deployed": "release 3",
        "faulty_release_state": "rolled back",
    }
    assert check["DO-ROLLBACK-RACE"](race) == []
    [lost] = check["DO-ROLLBACK-RACE"]({**race, "live_release": "release 1"})
    assert "runs 'release 1' although the deploy of 'release 3'" in lost
    assert "'no release'" in check["DO-ROLLBACK-RACE"]({**race, "live_release": ""})[0]
    [reopened] = check["DO-ROLLBACK-RACE"]({**race, "faulty_release_state": "deployed"})
    assert "'deployed' after a late completion" in reopened
    assert (
        len(check["DO-ROLLBACK-RACE"]({**race, "live_release": "x", "faulty_release_state": "x"}))
        == 2
    )


def test_results_are_seeded_order_independent_and_thread_safe():
    jobs = [
        (spec.id, tuple(sorted(fixes)), seed)
        for spec in catalog()
        for fixes in ([], REQUIRED_FIXES[spec.id])
        for seed in (0, 81)
    ]
    expected = {job: execute(job[0], list(job[1]), job[2]) for job in jobs}
    shuffled = jobs[:]
    random.Random(123).shuffle(shuffled)
    with ThreadPoolExecutor(4) as pool:
        concurrent = list(pool.map(lambda job: execute(job[0], list(job[1]), job[2]), shuffled))
    assert dict(zip(shuffled, concurrent, strict=True)) == expected
    assert (
        execute("TK-DUP-ALLOCATION", [], 82).trace != expected[("TK-DUP-ALLOCATION", (), 81)].trace
    )


def test_strategy_order_and_duplicates_do_not_change_the_result():
    assert execute(
        "TK-REPEATED-CALLBACK", ["dedupe_events", "idempotency_keys", "dedupe_events"]
    ) == (execute("TK-REPEATED-CALLBACK", ["idempotency_keys", "dedupe_events"]))


def test_regression_reexecutes_old_scenarios_after_strategy_loses_a_guarantee():
    all_fixes = countermeasures("ecommerce")
    ids = [spec.id for spec in catalog("ecommerce")]
    assert all(result.passed for result in run_regression(all_fixes, ids))
    all_fixes.remove("waiting_queue")
    outcomes = run_regression(all_fixes, ids)
    assert not outcomes[0].passed
    assert all(result.passed for result in outcomes[1:])
    assert outcomes[0].countermeasures == sorted(all_fixes)


def test_the_same_failure_class_uses_domain_vocabulary_in_each_domain():
    stock = execute("EC-RESERVATION-EXPIRY", [], 3)
    seat = execute("TK-PAY-AFTER-EXPIRY", [], 3)
    assert stock.failure_class == seat.failure_class
    assert "seat" not in " ".join(stock.trace + stock.violations)
    assert "stock unit" in " ".join(stock.trace)
    assert "seat hold" in " ".join(seat.trace + seat.violations)
    assert "stock" not in " ".join(seat.trace + seat.violations)


def test_the_same_failure_class_uses_devops_vocabulary_in_the_devops_domain():
    stock = execute("EC-RESERVATION-EXPIRY", [], 3)
    seat = execute("TK-PAY-AFTER-EXPIRY", [], 3)
    lease = execute("DO-STALE-LEASE", [], 3)
    assert stock.failure_class == seat.failure_class == lease.failure_class
    devops = " ".join(lease.trace + lease.violations)
    assert "pipeline" in devops and "lock lease" in devops and "release" in devops
    assert not [word for word in OTHER_DOMAINS_WORDS if word in devops.lower()]
    for other in (stock, seat):
        text = " ".join(other.trace + other.violations)
        assert not [word for word in ("pipeline", "lease", "release") if word in text]


@pytest.mark.parametrize("test_id", DEVOPS)
def test_devops_text_speaks_pipelines_leases_and_releases_never_payments_or_seats(test_id):
    spec = next(entry for entry in catalog("devops") if entry.id == test_id)
    facing = f"{spec.description} {spec.invariant}".lower()
    assert not [word for word in OTHER_DOMAINS_WORDS if word in facing]
    for fixes in ([], sorted(REQUIRED_FIXES[test_id]), countermeasures("devops")):
        result = execute(test_id, fixes, 3)
        words = [*result.trace, *result.violations, *result.evidence]
        produced = " ".join([*words, *map(str, result.evidence.values())]).lower()
        assert not [word for word in OTHER_DOMAINS_WORDS if word in produced], (test_id, fixes)
    failing = execute(test_id, [], 3)
    for text in (failing.trace, failing.violations):
        assert any(word in " ".join(text) for word in ("pipeline", "lease", "release")), test_id


SIBLINGS = {
    "DO-RETRIED-JOB": ["EC-DUPLICATE-CALLBACK", "TK-REPEATED-CALLBACK"],
    "DO-STALE-LEASE": ["EC-RESERVATION-EXPIRY", "TK-PAY-AFTER-EXPIRY"],
    "DO-ENV-CLAIM": ["TK-DUP-ALLOCATION"],
    "DO-ARTIFACT-NO-RECORD": ["TK-PAID-NO-SEAT"],
    "DO-ROLLBACK-RACE": ["TK-CANCEL-BOOK-RACE"],
}


@pytest.mark.parametrize("test_id", DEVOPS)
def test_each_devops_test_fails_and_passes_like_its_siblings_of_the_same_failure_class(test_id):
    assert set(SIBLINGS) == set(DEVOPS)
    for seed in SEEDS:
        mine = execute(test_id, [], seed)
        assert not mine.passed
        assert execute(test_id, sorted(REQUIRED_FIXES[test_id]), seed).passed
        for sibling_id in SIBLINGS[test_id]:
            sibling = execute(sibling_id, [], seed)
            assert sibling.failure_class == mine.failure_class and not sibling.passed
            assert execute(sibling_id, sorted(REQUIRED_FIXES[sibling_id]), seed).passed
    assert mine.failure_class in LESSONS, "one lesson text serves every domain of the class"


def test_the_delivery_guard_stops_repeats_at_two_independent_boundaries():
    def applied(fixes):
        guard = DeliveryGuard(set(fixes))
        # first delivery, identical redelivery, new event id for the same operation, other operation
        return [
            guard.should_apply("e0", "job"),
            guard.should_apply("e0", "job"),
            guard.should_apply("e1", "job"),
            guard.should_apply("e2", "other"),
        ]

    assert applied([]) == [True, True, True, True]
    assert applied(["dedupe_events"]) == [True, False, True, True]
    assert applied(["idempotency_keys"]) == [True, True, False, True]
    assert applied(["dedupe_events", "idempotency_keys"]) == [True, False, False, True]


def test_load_trace_summarises_the_burst_instead_of_listing_arrivals():
    trace = execute(LOAD, [], 4).trace
    assert 2 <= len(trace) <= 6
    assert "payments arrive within 10 ms" in trace[0] and "timed out" in trace[-1]


def test_engine_rejects_nonexecutable_inputs():
    with pytest.raises(ValueError, match="Unknown executable"):
        execute("imagined-test", [])
    with pytest.raises(ValueError, match="Unknown countermeasures"):
        execute("TK-PAID-NO-SEAT", ["wishful-thinking"])
    with pytest.raises(ValueError, match="Unknown countermeasures"):
        execute("TK-PAID-NO-SEAT", ["waiting_queue"])
