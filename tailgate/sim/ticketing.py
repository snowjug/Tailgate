import random

from tailgate.sim.events import Timeline
from tailgate.sim.observation import Observation


def concurrent_allocation(
    fixes: set[str], seed: int, *, concurrency: int | None = None
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    bookings: list[int] = []
    drawn = 2 + rng.randrange(3)
    customers = drawn if concurrency is None else concurrency

    def commit(customer: int) -> None:
        # Without an atomic update every customer commits against the snapshot they read.
        if not bookings or "atomic_seat_updates" not in fixes:
            bookings.append(customer)

    start = rng.random()
    if customers > 4:
        # More than a seed ever draws, so a stated number: one line for the reads, so that the
        # trace's sixteen lines still reach the commits.
        timeline.at(start, f"{customers} customers read the seat as free", lambda: None)
    else:
        for customer in range(1, customers + 1):
            timeline.at(start, f"customer {customer} reads the seat as free", lambda: None)
    for customer in range(1, customers + 1):
        timeline.at(
            start + 1,
            f"customer {customer} commits a booking for the seat",
            lambda customer=customer: commit(customer),
        )
    timeline.run()
    return {"customers": customers, "bookings": len(bookings)}, timeline.trace


def paid_without_seat(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    timeline = Timeline()
    payment = {"paid": False, "refunded": False}
    seat = {"available": False, "booked": False}

    def confirm() -> None:
        payment["paid"] = True
        if seat["available"]:
            seat["booked"] = True
        elif "compensating_refund" in fixes:
            payment["refunded"] = True

    timeline.at(
        random.Random(seed).random(), "payment succeeds although the reservation failed", confirm
    )
    timeline.run()
    return {
        "paid": payment["paid"],
        "booked": seat["booked"],
        "refunded": payment["refunded"],
    }, timeline.trace


def cancel_book_race(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    timeline = Timeline()
    state = {"seat": "a", "booking_a": "confirmed", "booking_b": "pending"}

    def cancel() -> None:
        state["booking_a"] = "cancelled"
        state["seat"] = ""

    def book() -> None:
        state["booking_b"] = "confirmed"
        state["seat"] = "b"

    def stale_cancel_write() -> None:
        if "atomic_seat_updates" not in fixes:
            state["seat"] = ""

    def stale_confirm() -> None:
        if "state_transition_rules" not in fixes:
            state["booking_a"] = "confirmed"

    start = random.Random(seed).random()
    timeline.at(start, "cancel A reads ownership", lambda: None)
    timeline.at(start + 1, "cancel A commits", cancel)
    timeline.at(start + 2, "book B commits", book)
    timeline.at(start + 3, "delayed cancellation write lands", stale_cancel_write)
    timeline.at(start + 4, "late confirmation for the cancelled booking", stale_confirm)
    timeline.run()
    return dict(state), timeline.trace
