from collections.abc import Callable, Mapping
from functools import partial

from pydantic import BaseModel, ConfigDict, Field

from tailgate.sim import banking, devops, ecommerce, lifecycle, logistics, ticketing
from tailgate.sim.observation import Observation
from tailgate.verifier.catalog import Domain, catalog, countermeasures
from tailgate.verifier.invariants import INVARIANTS
from tailgate.verifier.knobs import KnobValue, for_test

Simulator = Callable[..., tuple[Observation, list[str]]]

SIMULATORS: dict[str, Simulator] = {
    "EC-LOAD-TIMEOUT": ecommerce.payment_burst,
    "EC-RESERVATION-EXPIRY": partial(lifecycle.late_payment, words=lifecycle.STOCK),
    "EC-DUPLICATE-CALLBACK": partial(
        lifecycle.duplicate_deliveries, words=lifecycle.STOCK, allocates=True
    ),
    "TK-PAY-AFTER-EXPIRY": partial(lifecycle.late_payment, words=lifecycle.SEAT),
    "TK-DUP-ALLOCATION": ticketing.concurrent_allocation,
    "TK-REPEATED-CALLBACK": partial(
        lifecycle.duplicate_deliveries, words=lifecycle.SEAT, allocates=False
    ),
    "TK-PAID-NO-SEAT": ticketing.paid_without_seat,
    "TK-CANCEL-BOOK-RACE": ticketing.cancel_book_race,
    "DO-RETRIED-JOB": devops.retried_job,
    "DO-STALE-LEASE": devops.stale_lease,
    "DO-ENV-CLAIM": devops.environment_claim,
    "DO-ARTIFACT-NO-RECORD": devops.unrecorded_artifact,
    "DO-ROLLBACK-RACE": devops.rollback_race,
    "BK-DOUBLE-POSTING": banking.double_posting,
    "BK-LATE-SETTLEMENT": banking.late_settlement,
    "BK-DUPLICATE-TRANSFER": banking.duplicate_transfer,
    "BK-PARTIAL-FAILURE": banking.partial_transfer,
    "BK-OVERDRAFT-RACE": banking.overdraft_race,
    "LG-DUPLICATE-SHIPMENT": logistics.duplicate_shipment,
    "LG-LATE-PICKUP-NOTICE": logistics.late_pickup_notice,
    "LG-DOUBLE-ALLOCATION": logistics.double_allocation,
    "LG-STOCK-SYNC-LAG": logistics.stock_sync_lag,
    "LG-LOST-STOCK-UPDATE": logistics.lost_stock_update,
}


class TestResult(BaseModel):
    model_config = ConfigDict(frozen=True)
    test_id: str
    domain: Domain
    failure_class: str
    passed: bool
    invariant: str
    evidence: dict[str, str | int | float | bool]
    violations: list[str] = Field(default_factory=list)
    trace: list[str]
    seed: int
    countermeasures: list[str]
    executed: bool = True
    # The assumptions this result was executed under (tailgate/verifier/knobs.py): only those that
    # changed this test. A result at the simulator's own defaults is written exactly as it was
    # before assumptions existed (the key is left out when empty), so every recorded run, golden
    # file and request that holds one is unchanged.
    assumptions: dict[str, KnobValue] = Field(
        default_factory=dict, exclude_if=lambda assumed: not assumed
    )


def execute(
    test_id: str,
    strategy: list[str],
    seed: int = 0,
    assumptions: Mapping[str, KnobValue] | None = None,
) -> TestResult:
    spec = next((entry for entry in catalog() if entry.id == test_id), None)
    if spec is None:
        raise ValueError(f"Unknown executable test: {test_id}")
    if unknown := set(strategy) - set(countermeasures(spec.domain)):
        raise ValueError(f"Unknown countermeasures: {sorted(unknown)}")
    fixes = set(strategy)
    # Only the assumptions that change this test reach its simulator, each checked on its range.
    applied = for_test(assumptions or {}, test_id)
    observed, trace = SIMULATORS[test_id](fixes, seed, **applied)
    violations = INVARIANTS[test_id](observed)
    return TestResult(
        test_id=test_id,
        domain=spec.domain,
        failure_class=spec.failure_class,
        passed=not violations,
        invariant=spec.invariant,
        evidence={**observed, "valid": not violations},
        violations=violations,
        trace=trace,
        seed=seed,
        countermeasures=sorted(fixes),
        assumptions=applied,
    )


def run_regression(
    strategy: list[str],
    tests: list[str],
    seed: int = 0,
    assumptions: Mapping[str, KnobValue] | None = None,
) -> list[TestResult]:
    return [execute(test_id, strategy, seed, assumptions) for test_id in dict.fromkeys(tests)]
