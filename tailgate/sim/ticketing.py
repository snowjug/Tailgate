import random

from tailgate.sim.events import Timeline


def concurrent_allocation(fixes: set[str], seed: int) -> tuple[dict[str, int | bool], list[str]]:
    timeline = Timeline()
    bookings: list[str] = []

    def commit(customer: str, snapshot_available: bool) -> None:
        available = not bookings if "atomic_seat_updates" in fixes else snapshot_available
        if available:
            bookings.append(customer)

    start = random.Random(seed).random()
    timeline.at(start, "customer A reads free seat", lambda: None)
    timeline.at(start, "customer B reads free seat", lambda: None)
    timeline.at(start + 1, "A conditional booking commit", lambda: commit("a", True))
    timeline.at(start + 1, "B conditional booking commit", lambda: commit("b", True))
    timeline.run()
    return {"bookings": len(bookings), "valid": len(bookings) == 1}, timeline.trace


def paid_without_seat(fixes: set[str], seed: int) -> tuple[dict[str, bool], list[str]]:
    timeline = Timeline()
    payment = {"paid": False, "refunded": False}
    seat = {"available": False, "booked": False}

    def confirm() -> None:
        payment["paid"] = True
        if seat["available"]:
            seat["booked"] = True
        elif "compensating_refund" in fixes:
            payment["refunded"] = True

    timeline.at(random.Random(seed).random(), "payment succeeds after failed reservation", confirm)
    timeline.run()
    return {
        "paid": payment["paid"],
        "booked": seat["booked"],
        "refunded": payment["refunded"],
        "valid": not payment["paid"] or seat["booked"] or payment["refunded"],
    }, timeline.trace


def cancel_book_race(fixes: set[str], seed: int) -> tuple[dict[str, str | bool], list[str]]:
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
    timeline.at(start + 3, "delayed cancellation writer", stale_cancel_write)
    timeline.at(start + 4, "late confirmation for cancelled booking", stale_confirm)
    timeline.run()
    return {
        **state,
        "valid": state["seat"] == "b" and state["booking_a"] == "cancelled",
    }, timeline.trace
