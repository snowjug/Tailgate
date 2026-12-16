import random

import pytest

from tailgate.verifier.catalog import REQUIRED_FIXES, catalog, countermeasures
from tailgate.verifier.engine import execute, run_regression


@pytest.mark.parametrize("test_id,fixes", REQUIRED_FIXES.items())
@pytest.mark.parametrize("seed", [0, 7, 42])
def test_scenario_has_real_minimal_fix_set(test_id, fixes, seed):
    before = execute(test_id, [], seed)
    assert not before.passed
    assert before.trace
    assert before.evidence["valid"] is False
    assert execute(test_id, sorted(fixes), seed).passed
    for missing in fixes:
        assert not execute(test_id, sorted(fixes - {missing}), seed).passed, missing


def test_results_are_seeded_and_order_independent():
    specs = catalog()
    expected = {s.id: execute(s.id, [], 81) for s in specs}
    random.Random(123).shuffle(specs)
    for spec in specs:
        assert execute(spec.id, [], 81) == expected[spec.id]
    assert execute("TK-DUP-ALLOCATION", [], 82).trace != expected["TK-DUP-ALLOCATION"].trace


def test_regression_reexecutes_old_scenarios_after_strategy_loses_a_guarantee():
    all_fixes = countermeasures("ecommerce")
    ids = [spec.id for spec in catalog("ecommerce")]
    assert all(result.passed for result in run_regression(all_fixes, ids))
    all_fixes.remove("waiting_queue")
    outcomes = run_regression(all_fixes, ids)
    assert not outcomes[0].passed
    assert all(result.passed for result in outcomes[1:])
    assert outcomes[0].countermeasures == sorted(all_fixes)


def test_engine_rejects_nonexecutable_inputs():
    with pytest.raises(ValueError, match="Unknown executable"):
        execute("imagined-test", [])
    with pytest.raises(ValueError, match="Unknown countermeasures"):
        execute("TK-PAID-NO-SEAT", ["wishful-thinking"])
