import heapq
import random

from tailgate.sim.events import Timeline


def payment_burst(fixes: set[str], seed: int) -> tuple[dict[str, int | float | bool], list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    capacity = 4000 if "capacity_increase" in fixes else 1000
    workers = [0.0] * capacity
    timeout_orders: set[int] = set()
    retries = 0

    def submit(order: int, now: float, retry: bool = False) -> None:
        nonlocal retries
        available = heapq.heappop(workers)
        if available > now and "waiting_queue" not in fixes:
            heapq.heappush(workers, available)
            timeout_orders.add(order)
            if not retry:
                retries += 1
                timeline.at(now + 0.1, "customer retry", lambda: submit(order, now + 0.1, True))
            return
        finish = max(available, now) + 1
        heapq.heappush(workers, finish)
        if finish > 3.01:
            timeout_orders.add(order)
            if not retry:
                retries += 1

    for order in range(10_000):
        arrival = rng.random() / 100
        timeline.at(arrival, "payment arrival", lambda o=order, t=arrival: submit(o, t))
    timeline.run()
    return {
        "orders": 10_000,
        "capacity": capacity,
        "timeout_rate": len(timeout_orders) / 10_000,
        "retries": retries,
        "valid": len(timeout_orders) / 10_000 <= 0.01 and retries == 0,
    }, timeline.trace


def reservation_expiry(fixes: set[str], seed: int) -> tuple[dict[str, int | bool], list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    allocations = ["customer-a"]
    payment = {"state": "pending", "hold": True, "refunded": False}

    def expire() -> None:
        allocations.remove("customer-a")
        payment["hold"] = False

    def sell_again() -> None:
        allocations.append("customer-b")

    def callback() -> None:
        stale = not payment["hold"]
        if not ("reservation_validation" in fixes and stale):
            allocations.append("customer-a")
        if stale and "payment_reconciliation" in fixes:
            payment["refunded"] = True
            payment["state"] = "refunded"
        if "state_transition_rules" not in fixes or payment["state"] != "refunded":
            payment["state"] = "paid"

    timeline.at(1, "hold expires and stock returns", expire)
    timeline.at(2, "another customer buys returned stock", sell_again)
    timeline.at(3 + rng.random(), "late payment confirmation", callback)
    timeline.run()
    consistent = (
        len(allocations) <= 1
        and payment["refunded"]
        and payment["state"] == "refunded"
        and "customer-a" not in allocations
    )
    return {
        "allocations": len(allocations),
        "refunded": bool(payment["refunded"]),
        "payment_state_consistent": payment["state"] == "refunded",
        "valid": bool(consistent),
    }, timeline.trace


def duplicate_callbacks(
    fixes: set[str], seed: int, *, inventory: bool
) -> tuple[dict[str, int | bool], list[str]]:
    timeline = Timeline()
    rng = random.Random(seed)
    seen_events: set[str] = set()
    seen_payments: set[str] = set()
    orders: list[str] = []
    allocations: list[str] = []

    def callback(event_id: str, payment_id: str) -> None:
        # Delivery identity and business identity are different deduplication boundaries.
        if event_id in seen_events:
            if "dedupe_events" not in fixes:
                orders.append(payment_id)
            return
        seen_events.add(event_id)
        if payment_id in seen_payments and "idempotency_keys" in fixes:
            return
        seen_payments.add(payment_id)
        orders.append(payment_id)

    def allocate(snapshot_empty: bool) -> None:
        can_write = not allocations if "atomic_reservation_updates" in fixes else snapshot_empty
        if can_write:
            allocations.append("payment-a")

    start = rng.random()
    timeline.at(start, "provider confirmation", lambda: callback("event-a", "payment-a"))
    timeline.at(start, "redelivery of identical event", lambda: callback("event-a", "payment-a"))
    timeline.at(start, "new event for same payment", lambda: callback("event-b", "payment-a"))
    if inventory:
        timeline.at(start + 1, "allocation worker A commits snapshot", lambda: allocate(True))
        timeline.at(start + 1, "allocation worker B commits snapshot", lambda: allocate(True))
    timeline.run()
    return {
        "orders": len(orders),
        "allocations": len(allocations),
        "valid": len(orders) == 1 and (not inventory or len(allocations) == 1),
    }, timeline.trace
