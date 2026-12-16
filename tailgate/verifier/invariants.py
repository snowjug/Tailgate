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


INVARIANTS: dict[str, Invariant] = {
    "EC-LOAD-TIMEOUT": load_timeout,
    "EC-RESERVATION-EXPIRY": partial(late_payment, words=STOCK),
    "EC-DUPLICATE-CALLBACK": partial(duplicate_deliveries, words=STOCK),
    "TK-PAY-AFTER-EXPIRY": partial(late_payment, words=SEAT),
    "TK-DUP-ALLOCATION": seat_booking,
    "TK-REPEATED-CALLBACK": partial(duplicate_deliveries, words=SEAT),
    "TK-PAID-NO-SEAT": paid_customer,
    "TK-CANCEL-BOOK-RACE": cancel_race,
}
