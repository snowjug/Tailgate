import heapq
import random

from tailgate.sim.events import Timeline
from tailgate.sim.observation import Observation

ORDERS = 10_000
SERVICE_SECONDS = 1
PATIENCE_SECONDS = 3.01


def payment_burst(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline(trace_limit=0)
    capacity = 4000 if "capacity_increase" in fixes else 1000
    workers = [0.0] * capacity
    timeout_orders: set[int] = set()
    milestones: set[str] = set()
    retries = 0

    def first(kind: str, now: float, message: str) -> None:
        if kind not in milestones:
            milestones.add(kind)
            timeline.note(now, message)

    def submit(order: int, now: float, retry: bool = False) -> None:
        nonlocal retries
        available = heapq.heappop(workers)
        if available > now and "waiting_queue" not in fixes:
            heapq.heappush(workers, available)
            timeout_orders.add(order)
            first("reject", now, f"all {capacity:,} workers busy: order {order} is rejected")
            if not retry:
                retries += 1
                timeline.at(now + 0.1, "customer retry", lambda: submit(order, now + 0.1, True))
            return
        finish = max(available, now) + SERVICE_SECONDS
        heapq.heappush(workers, finish)
        if finish > PATIENCE_SECONDS:
            timeout_orders.add(order)
            first(
                "late",
                now,
                f"order {order} queues until t={finish:.2f}s, past the {PATIENCE_SECONDS:.0f}s "
                "customer limit",
            )
            if not retry:
                retries += 1

    timeline.note(
        0.0,
        f"{ORDERS:,} payments arrive within 10 ms; {capacity:,} workers, {SERVICE_SECONDS}s each",
    )
    for order in range(ORDERS):
        arrival = rng.random() / 100
        timeline.at(arrival, "payment arrival", lambda o=order, t=arrival: submit(o, t))
    timeline.run()
    rate = len(timeout_orders) / ORDERS
    timeline.note(
        max(workers),
        f"{len(timeout_orders):,} of {ORDERS:,} payments timed out ({rate:.1%}); "
        f"{retries:,} retries re-entered the system",
    )
    return {
        "orders": ORDERS,
        "capacity": capacity,
        "timeout_rate": rate,
        "retries": retries,
    }, timeline.trace
