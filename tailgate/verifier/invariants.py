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


def double_posting(observed: Observation) -> list[str]:
    if observed["postings"] != observed["instructions"]:
        return [
            f"{observed['postings']} ledger postings were made for {observed['instructions']} "
            f"transfer instruction (expected {observed['instructions']})"
        ]
    return []


def late_settlement(observed: Observation) -> list[str]:
    if observed.get("in_time"):
        # The settlement came before the hold expired: there was no late settlement to mishandle.
        return []
    violations = []
    if observed["spenders"] > 1:
        violations.append(f"{observed['spenders']} payments spent the same funds (limit 1)")
    if observed["expired_hold_spends_funds"]:
        violations.append("the late settlement spent the funds again after its hold expired")
    if not observed["reversed"]:
        violations.append("the settlement of an expired funds hold was never reversed")
    if observed["payment_state"] != "reversed":
        violations.append(
            f"payment state is '{observed['payment_state']}' but its funds hold expired "
            "(expected 'reversed')"
        )
    return violations


def duplicate_transfer(observed: Observation) -> list[str]:
    if observed["transfers"] > 1:
        return [
            f"{observed['transfers']} transfers were executed for one payment reference (limit 1)"
        ]
    if observed["transfers"] < 1:
        return ["no transfer was executed for the payment reference"]
    return []


def partial_transfer(observed: Observation) -> list[str]:
    stranded = observed["debited"] - observed["credited"] - observed["reversals"]
    if stranded > 0:
        return [f"{stranded} of {observed['debited']} debits remain without a credit or a reversal"]
    return []


def overdraft_race(observed: Observation) -> list[str]:
    violations = []
    if observed["balance"] != observed["ledger_balance"]:
        violations.append(
            f"the account balance is {observed['balance']} but its ledger adds up to "
            f"{observed['ledger_balance']}"
        )
    if observed["ledger_balance"] < 0:
        violations.append(
            f"{observed['approved']} withdrawals of {observed['withdrawal_amount']} were "
            f"approved against an opening balance of {observed['opening_balance']}"
        )
    if observed["declined_reopened"]:
        violations.append("a declined withdrawal was posted after a late confirmation")
    return violations


def duplicate_shipment(observed: Observation) -> list[str]:
    if observed["shipments"] != observed["dispatches"]:
        return [
            f"{observed['shipments']} shipments were created for {observed['dispatches']} "
            f"carrier dispatch (expected {observed['dispatches']})"
        ]
    return []


def late_pickup_notice(observed: Observation) -> list[str]:
    violations = []
    if observed["slot_users"] > 1:
        violations.append(f"{observed['slot_users']} carriers use the same dock slot (limit 1)")
    if observed["expired_carrier_uses_slot"]:
        violations.append(
            "the late pickup notice re-claimed the dock slot after its reservation expired"
        )
    if not observed["rebooked"]:
        violations.append("the shipment of an expired dock slot reservation was never rebooked")
    if observed["shipment_state"] != "rebooked":
        violations.append(
            f"shipment state is '{observed['shipment_state']}' but its dock slot reservation "
            "expired (expected 'rebooked')"
        )
    return violations


def double_allocation(observed: Observation) -> list[str]:
    if observed["allocations"] > 1:
        return [f"{observed['allocations']} warehouses allocated the last unit (limit 1)"]
    if observed["allocations"] < 1:
        return ["no warehouse allocated the last unit"]
    return []


def stock_sync_lag(observed: Observation) -> list[str]:
    stranded = observed["confirmed"] - observed["picked"] - observed["backordered"]
    if stranded > 0:
        return [
            f"{stranded} of {observed['confirmed']} confirmed orders were neither picked nor "
            "backordered"
        ]
    return []


def lost_stock_update(observed: Observation) -> list[str]:
    violations = []
    if observed["stock_recorded"] != observed["stock_expected"]:
        violations.append(
            f"the stock record shows {observed['stock_recorded']} units although "
            f"{observed['units_removed']} were removed from {observed['opening_stock']} "
            f"(expected {observed['stock_expected']})"
        )
    if observed["cancelled_pick_reopened"]:
        violations.append("a cancelled pick was confirmed again by a late scan")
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
    "BK-DOUBLE-POSTING": double_posting,
    "BK-LATE-SETTLEMENT": late_settlement,
    "BK-DUPLICATE-TRANSFER": duplicate_transfer,
    "BK-PARTIAL-FAILURE": partial_transfer,
    "BK-OVERDRAFT-RACE": overdraft_race,
    "LG-DUPLICATE-SHIPMENT": duplicate_shipment,
    "LG-LATE-PICKUP-NOTICE": late_pickup_notice,
    "LG-DOUBLE-ALLOCATION": double_allocation,
    "LG-STOCK-SYNC-LAG": stock_sync_lag,
    "LG-LOST-STOCK-UPDATE": lost_stock_update,
}
