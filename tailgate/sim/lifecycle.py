"""Scenarios shared by several business domains.

The same failure class (late payment after expiry, duplicate delivery) runs on one model;
only the vocabulary changes. That shared mechanism is what lets a lesson transfer across domains.
The devops domain keeps its own scenarios but stops repeated deliveries with the same guard.
"""

import random
from dataclasses import dataclass

from tailgate.sim.events import Timeline
from tailgate.sim.observation import Observation


@dataclass(frozen=True)
class Vocabulary:
    unit: str
    claim: str
    hold: str


STOCK = Vocabulary(unit="stock unit", claim="order", hold="inventory hold")
SEAT = Vocabulary(unit="seat", claim="booking", hold="seat hold")
# How long a hold lasts, in the scenario's own time unit: a confirmation ratio is a multiple of it.
HOLD_TIME = 1


class DeliveryGuard:
    """Where a repeated delivery can be stopped: by event id and by the operation it carries.

    Delivery identity and business identity are different deduplication boundaries, so each is
    a countermeasure of its own. Every domain whose failure class is a repeated delivery uses it.
    """

    def __init__(self, fixes: set[str]) -> None:
        self.fixes = fixes
        self.seen_events: set[str] = set()
        self.seen_operations: set[str] = set()

    def should_apply(self, event_id: str, operation: str) -> bool:
        if event_id in self.seen_events:
            return "dedupe_events" not in self.fixes
        self.seen_events.add(event_id)
        if operation in self.seen_operations and "idempotency_keys" in self.fixes:
            return False
        self.seen_operations.add(operation)
        return True


def late_payment(
    fixes: set[str],
    seed: int,
    words: Vocabulary,
    *,
    confirmation_ratio: float | None = None,
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    holders = ["payer"]
    payment = {"state": "pending", "hold": True, "refunded": False}
    # Without an assumption the confirmation arrives two to three time units after the hold expired.
    arrives = 3 + rng.random() if confirmation_ratio is None else confirmation_ratio * HOLD_TIME

    def expire() -> None:
        holders.remove("payer")
        payment["hold"] = False

    def resell() -> None:
        holders.append("next customer")

    def confirm() -> None:
        stale = not payment["hold"]
        if stale and "reservation_validation" not in fixes:
            holders.append("payer")
        if stale and "payment_reconciliation" in fixes:
            payment["refunded"] = True
            payment["state"] = "refunded"
        if "state_transition_rules" not in fixes or payment["state"] != "refunded":
            payment["state"] = "paid"

    if arrives < HOLD_TIME:
        # The confirmation is in time: the payer still holds the unit and nothing goes wrong.
        timeline.at(
            arrives,
            f"the payer's payment confirmation arrives while the {words.hold} is still valid",
            confirm,
        )
        timeline.run()
        return {
            "holders": len(holders),
            "expired_payer_holds_unit": False,
            "refunded": False,
            "payment_state": str(payment["state"]),
            "in_time": True,
        }, timeline.trace
    timeline.at(HOLD_TIME, f"{words.hold} expires and the {words.unit} returns to sale", expire)
    timeline.at(HOLD_TIME + 1, f"another customer takes the returned {words.unit}", resell)
    timeline.at(arrives, "the payer's payment confirmation arrives late", confirm)
    timeline.run()
    return {
        "holders": len(holders),
        "expired_payer_holds_unit": "payer" in holders,
        "refunded": bool(payment["refunded"]),
        "payment_state": str(payment["state"]),
    }, timeline.trace


def duplicate_deliveries(
    fixes: set[str],
    seed: int,
    words: Vocabulary,
    *,
    allocates: bool,
    redeliveries: int | None = None,
    concurrency: int | None = None,
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    guard = DeliveryGuard(fixes)
    claims: list[str] = []
    holders: list[str] = []
    drawn = 1 + rng.randrange(3)
    resends = drawn if redeliveries is None else redeliveries
    variants = 1 + rng.randrange(2)

    def deliver(event_id: str) -> None:
        if guard.should_apply(event_id, "payment-a"):
            claims.append("payment-a")

    def allocate(worker: int) -> None:
        # Every worker read the unit as free before any of them committed.
        if not holders or "atomic_reservation_updates" not in fixes:
            holders.append(f"worker {worker}")

    start = rng.random()
    timeline.at(start, "provider confirms the payment", lambda: deliver("event-0"))
    if resends > 3:
        # More than a seed ever draws, so a stated number: one line for the redeliveries, so that
        # the trace's sixteen lines still reach the allocations.
        def redeliver_all() -> None:
            for _ in range(resends):
                deliver("event-0")

        timeline.at(
            start, f"provider redelivers the identical event ({resends} times)", redeliver_all
        )
    else:
        for index in range(resends):
            timeline.at(
                start,
                f"provider redelivers the identical event ({index + 1})",
                lambda: deliver("event-0"),
            )
    for index in range(variants):
        timeline.at(
            start,
            f"provider sends a new event id for the same payment ({index + 1})",
            lambda index=index: deliver(f"event-{index + 1}"),
        )
    drawn_workers = 2 + rng.randrange(2) if allocates else 0
    workers = drawn_workers if concurrency is None or not allocates else concurrency
    for worker in range(workers):
        timeline.at(
            start + 1,
            f"allocation worker {worker + 1} commits against a stale snapshot",
            lambda worker=worker: allocate(worker + 1),
        )
    timeline.run()
    observed: Observation = {"payments": 1, "claims": len(claims)}
    if allocates:
        observed["holders"] = len(holders)
    return observed, timeline.trace
