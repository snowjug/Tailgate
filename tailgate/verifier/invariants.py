"""Invariants, applied by the engine to raw simulator observations.

Simulators only observe; they never decide pass or fail. Each checker returns the violated
clauses, so a test passes if and only if nothing is violated. Clauses state what broke,
never which countermeasure would repair it.
"""

from collections.abc import Callable
from functools import partial

from tailgate.sim.lifecycle import SEAT, STOCK, Vocabulary
from tailgate.sim.observation import Observation

Invariant = Callable[[Observation], list[str]]


def load_timeout(observed: Observation) -> list[str]:
    violations = []
    if observed["timeout_rate"] > 0.01:
        violations.append(
            f"{observed['timeout_rate']:.1%} of {observed['orders']:,} payments timed out "
            "(limit 1%)"
        )
    if observed["retries"] > 0:
        violations.append(f"{observed['retries']:,} customer retries re-entered the system")
    return violations


def late_payment(observed: Observation, words: Vocabulary) -> list[str]:
    if observed.get("in_time"):
        # The confirmation came before the hold expired: there was no late payment to mishandle.
        return []
    violations = []
    if observed["holders"] > 1:
        violations.append(f"{observed['holders']} customers hold the same {words.unit} (limit 1)")
    if observed["expired_payer_holds_unit"]:
        violations.append(
            f"the late payment re-claimed a {words.unit} after its {words.hold} expired"
        )
    if not observed["refunded"]:
        violations.append(f"the payment for an expired {words.hold} was never refunded")
    if observed["payment_state"] != "refunded":
        violations.append(
            f"payment state is '{observed['payment_state']}' but its reservation expired "
            "(expected 'refunded')"
        )
    return violations


def duplicate_deliveries(observed: Observation, words: Vocabulary) -> list[str]:
    violations = []
    if observed["claims"] != observed["payments"]:
        violations.append(
            f"{observed['claims']} {words.claim}s were created for {observed['payments']} payment"
        )
    if "holders" in observed and observed["holders"] != 1:
        violations.append(
            f"{observed['holders']} {words.unit} allocations were made for one payment (expected 1)"
        )
    return violations


def seat_booking(observed: Observation) -> list[str]:
    if observed["bookings"] > 1:
        return [f"{observed['bookings']} bookings were committed for one seat (limit 1)"]
    if observed["bookings"] < 1:
        return ["no customer obtained the available seat"]
    return []


def paid_customer(observed: Observation) -> list[str]:
    if observed["paid"] and not observed["booked"] and not observed["refunded"]:
        return ["the customer paid but received neither a seat nor a refund"]
    return []


def cancel_race(observed: Observation) -> list[str]:
    violations = []
    if observed["seat"] != "b":
        violations.append(
            f"seat ownership is '{observed['seat'] or 'nobody'}' although booking B was confirmed"
        )
    if observed["booking_a"] != "cancelled":
        violations.append(
            f"cancelled booking A is '{observed['booking_a']}' after a late confirmation"
        )
    return violations


def retried_job(observed: Observation) -> list[str]:
    if observed["deployments"] != observed["jobs"]:
        return [
            f"{observed['deployments']} deployments were applied for {observed['jobs']} "
            f"pipeline job (expected {observed['jobs']})"
        ]
    return []


def stale_lease(observed: Observation) -> list[str]:
    violations = []
    if observed["environment_owners"] > 1:
        violations.append(
            f"{observed['environment_owners']} pipelines deploy to the same environment (limit 1)"
        )
    if observed["stale_deploy_applied"]:
        violations.append("the deploy applied its release after its lock lease expired")
    if not observed["rolled_back"]:
        violations.append("the deploy that outlived its lock lease was never rolled back")
    if observed["release_state"] != "rolled back":
        violations.append(
            f"release state is '{observed['release_state']}' but its lock lease expired "
            "(expected 'rolled back')"
        )
    return violations


def environment_claim(observed: Observation) -> list[str]:
    if observed["lock_holders"] > 1:
        return [f"{observed['lock_holders']} pipelines hold the same environment lock (limit 1)"]
    if observed["lock_holders"] < 1:
        return ["no pipeline obtained the free environment"]
    return []


def unrecorded_artifact(observed: Observation) -> list[str]:
    stranded = observed["published"] - observed["recorded"] - observed["unpublished"]
    if stranded > 0:
        return [
            f"{stranded} of {observed['published']} published artifacts remain available "
            "without a release record"
        ]
    return []


def rollback_race(observed: Observation) -> list[str]:
    violations = []
    if observed["live_release"] != observed["latest_deployed"]:
        violations.append(
            f"the environment runs '{observed['live_release'] or 'no release'}' although the "
            f"deploy of '{observed['latest_deployed']}' was confirmed"
        )
    if observed["faulty_release_state"] != "rolled back":
        violations.append(
            f"the rolled-back release is '{observed['faulty_release_state']}' "
            "after a late completion"
        )
    return violations


INVARIANTS: dict[str, Invariant] = {
    "EC-LOAD-TIMEOUT": load_timeout,
    "EC-RESERVATION-EXPIRY": partial(late_payment, words=STOCK),
    "EC-DUPLICATE-CALLBACK": partial(duplicate_deliveries, words=STOCK),
    "TK-PAY-AFTER-EXPIRY": partial(late_payment, words=SEAT),
    "TK-DUP-ALLOCATION": seat_booking,
    "TK-REPEATED-CALLBACK": partial(duplicate_deliveries, words=SEAT),
    "TK-PAID-NO-SEAT": paid_customer,
    "TK-CANCEL-BOOK-RACE": cancel_race,
    "DO-RETRIED-JOB": retried_job,
    "DO-STALE-LEASE": stale_lease,
    "DO-ENV-CLAIM": environment_claim,
    "DO-ARTIFACT-NO-RECORD": unrecorded_artifact,
    "DO-ROLLBACK-RACE": rollback_race,
}
