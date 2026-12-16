"""Scenarios shared by several business domains.

The same failure class (late payment after expiry, duplicate delivery) runs on one model;
only the vocabulary changes. That shared mechanism is what lets a lesson transfer across domains.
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


def late_payment(fixes: set[str], seed: int, words: Vocabulary) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    holders = ["payer"]
    payment = {"state": "pending", "hold": True, "refunded": False}

    def expire() -> None:
        holders.remove("payer")
        payment["hold"] = False

    def resell() -> None:
        holders.append("next customer")

    def confirm() -> None:
        stale = not payment["hold"]
        if not ("reservation_validation" in fixes and stale):
            holders.append("payer")
        if stale and "payment_reconciliation" in fixes:
            payment["refunded"] = True
            payment["state"] = "refunded"
        if "state_transition_rules" not in fixes or payment["state"] != "refunded":
            payment["state"] = "paid"

    timeline.at(1, f"{words.hold} expires and the {words.unit} returns to sale", expire)
    timeline.at(2, f"another customer takes the returned {words.unit}", resell)
    timeline.at(3 + rng.random(), "the payer's payment confirmation arrives late", confirm)
    timeline.run()
    return {
        "holders": len(holders),
        "expired_payer_holds_unit": "payer" in holders,
        "refunded": bool(payment["refunded"]),
        "payment_state": str(payment["state"]),
    }, timeline.trace


def duplicate_deliveries(
    fixes: set[str], seed: int, words: Vocabulary, *, allocates: bool
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    seen_events: set[str] = set()
    seen_payments: set[str] = set()
    claims: list[str] = []
    holders: list[str] = []
    resends = 1 + rng.randrange(3)
    variants = 1 + rng.randrange(2)

    def deliver(event_id: str) -> None:
        # Delivery identity and business identity are different deduplication boundaries.
        if event_id in seen_events:
            if "dedupe_events" not in fixes:
                claims.append("payment-a")
            return
        seen_events.add(event_id)
        if "payment-a" in seen_payments and "idempotency_keys" in fixes:
            return
        seen_payments.add("payment-a")
        claims.append("payment-a")

    def allocate(worker: int) -> None:
        # Every worker read the unit as free before any of them committed.
        if not holders or "atomic_reservation_updates" not in fixes:
            holders.append(f"worker {worker}")

    start = rng.random()
    timeline.at(start, "provider confirms the payment", lambda: deliver("event-0"))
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
    workers = 2 + rng.randrange(2) if allocates else 0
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
