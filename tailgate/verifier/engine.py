from pydantic import BaseModel, ConfigDict

from tailgate.sim import ecommerce, ticketing
from tailgate.verifier.catalog import Domain, catalog, countermeasures


class TestResult(BaseModel):
    model_config = ConfigDict(frozen=True)
    test_id: str
    domain: Domain
    failure_class: str
    passed: bool
    invariant: str
    evidence: dict[str, str | int | float | bool]
    trace: list[str]
    seed: int
    countermeasures: list[str]
    executed: bool = True


def execute(test_id: str, strategy: list[str], seed: int = 0) -> TestResult:
    spec = next((entry for entry in catalog() if entry.id == test_id), None)
    if spec is None:
        raise ValueError(f"Unknown executable test: {test_id}")
    if unknown := set(strategy) - set(countermeasures(spec.domain)):
        raise ValueError(f"Unknown countermeasures: {sorted(unknown)}")
    fixes = set(strategy)
    match test_id:
        case "EC-LOAD-TIMEOUT":
            evidence, trace = ecommerce.payment_burst(fixes, seed)
        case "EC-RESERVATION-EXPIRY" | "TK-PAY-AFTER-EXPIRY":
            evidence, trace = ecommerce.reservation_expiry(fixes, seed)
        case "EC-DUPLICATE-CALLBACK" | "TK-REPEATED-CALLBACK":
            evidence, trace = ecommerce.duplicate_callbacks(
                fixes, seed, inventory=spec.domain == "ecommerce"
            )
        case "TK-DUP-ALLOCATION":
            evidence, trace = ticketing.concurrent_allocation(fixes, seed)
        case "TK-PAID-NO-SEAT":
            evidence, trace = ticketing.paid_without_seat(fixes, seed)
        case "TK-CANCEL-BOOK-RACE":
            evidence, trace = ticketing.cancel_book_race(fixes, seed)
        case _:
            raise ValueError(f"Unimplemented test: {test_id}")
    return TestResult(
        test_id=test_id,
        domain=spec.domain,
        failure_class=spec.failure_class,
        passed=bool(evidence["valid"]),
        invariant=spec.invariant,
        evidence=evidence,
        trace=trace,
        seed=seed,
        countermeasures=sorted(fixes),
    )


def run_regression(strategy: list[str], tests: list[str], seed: int = 0) -> list[TestResult]:
    return [execute(test_id, strategy, seed) for test_id in dict.fromkeys(tests)]
