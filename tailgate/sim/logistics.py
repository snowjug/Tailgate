"""Scenarios of the logistics domain: warehouses, stock records, dock slots, carriers and shipments.

Each scenario is the logistics counterpart of one in another domain and keeps its failure class:
a repeated delivery, a pickup notice that arrives after its dock slot lapsed, a concurrent claim,
an order promised without its stock, and a late scan racing a newer write. Simulators only
observe what the schedule did; the invariants judge it.
"""

import random

from tailgate.sim.events import Timeline
from tailgate.sim.lifecycle import HOLD_TIME, DeliveryGuard
from tailgate.sim.observation import Observation
from tailgate.sim.records import StateRecord, VersionedRecord

# A rebooked shipment and a cancelled pick are final: a late message cannot reopen them.
SHIPMENT_MOVES: dict[str, frozenset[str]] = {
    "booked": frozenset({"picked up", "rebooked"}),
    "picked up": frozenset({"rebooked"}),
    "rebooked": frozenset(),
}
PICK_MOVES: dict[str, frozenset[str]] = {
    "open": frozenset({"confirmed", "cancelled"}),
    "confirmed": frozenset({"cancelled"}),
    "cancelled": frozenset(),
}
PRODUCTS = ("pallet of tyres", "crate of filters", "box of sensors")
SHELF_STOCK = 10


def duplicate_shipment(
    fixes: set[str], seed: int, *, redeliveries: int | None = None
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    guard = DeliveryGuard(fixes)
    shipments: list[str] = []
    drawn = 1 + rng.randrange(3)
    redeliveries = drawn if redeliveries is None else redeliveries
    retries = 1 + rng.randrange(2)

    def deliver(message: str) -> None:
        # A warehouse system retry is a new message, but it carries the same dispatch.
        if guard.should_apply(message, "create-shipment"):
            shipments.append(message)

    clock = rng.random()
    timeline.at(
        clock,
        "the carrier reports the parcel as dispatched",
        lambda: deliver("message-0"),
    )
    for index in range(redeliveries):
        clock += rng.random()
        timeline.at(
            clock,
            f"the carrier redelivers the identical dispatch event ({index + 1})",
            lambda: deliver("message-0"),
        )
    for index in range(retries):
        clock += rng.random()
        timeline.at(
            clock,
            f"a warehouse system retry resubmits the dispatch under a new attempt id ({index + 1})",
            lambda index=index: deliver(f"message-{index + 1}"),
        )
    timeline.run()
    return {"dispatches": 1, "shipments": len(shipments)}, timeline.trace


def late_pickup_notice(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    users = ["carrier 1"]
    shipment = StateRecord(SHIPMENT_MOVES, "booked", checked="shipment_state_machine" in fixes)
    reservation = {"valid": True}
    rebooked = {"done": False}
    # The notice arrives two to three time units after the reservation lapsed.
    arrives = 3 + rng.random()
    missed = 1 + rng.randrange(3)

    def expire() -> None:
        users.remove("carrier 1")
        reservation["valid"] = False

    def take() -> None:
        users.append("carrier 2")

    def notify() -> None:
        stale = not reservation["valid"]
        if stale and "slot_validation" not in fixes:
            users.append("carrier 1")
        if stale and "pickup_reconciliation" in fixes:
            rebooked["done"] = shipment.move("rebooked")
        # The notice carries its own status, which is applied last.
        shipment.move("picked up")

    timeline.at(0.0, "carrier 1 reserves a dock slot for its pickup", lambda: None)
    for count in range(1, missed + 1):
        timeline.at(
            HOLD_TIME * count / (missed + 1),
            f"carrier 1 misses a check-in at the dock ({count})",
            lambda: None,
        )
    timeline.at(
        HOLD_TIME,
        "the dock slot reservation of carrier 1 expires and the slot returns to the schedule",
        expire,
    )
    timeline.at(HOLD_TIME + 1, "carrier 2 takes the returned dock slot", take)
    timeline.at(
        arrives, "the pickup notice of carrier 1 arrives after its reservation expired", notify
    )
    timeline.run()
    return {
        "slot_users": len(users),
        "expired_carrier_uses_slot": "carrier 1" in users,
        "rebooked": rebooked["done"],
        "shipment_state": shipment.state,
    }, timeline.trace


def double_allocation(
    fixes: set[str], seed: int, *, concurrency: int | None = None
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    stock = VersionedRecord(atomic="atomic_stock_update" in fixes)
    drawn = 2 + rng.randrange(3)
    warehouses = drawn if concurrency is None else concurrency
    reads: dict[int, int] = {}
    allocated: list[int] = []

    def read(warehouse: int) -> None:
        reads[warehouse] = stock.version

    def allocate(warehouse: int) -> None:
        # Without an atomic update every warehouse allocates against the version it read as free.
        if stock.write(reads[warehouse], f"warehouse {warehouse}"):
            allocated.append(warehouse)

    start = rng.random()
    if warehouses > 4:
        # More than a seed ever draws, so a stated number: one line for the reads, so that the
        # trace's sixteen lines still reach the allocations.
        def read_all() -> None:
            for warehouse in range(1, warehouses + 1):
                read(warehouse)

        timeline.at(start, f"{warehouses} warehouses read the last unit as unallocated", read_all)
    else:
        for warehouse in range(1, warehouses + 1):
            timeline.at(
                start,
                f"warehouse {warehouse} reads the last unit as unallocated",
                lambda warehouse=warehouse: read(warehouse),
            )
    for warehouse in range(1, warehouses + 1):
        timeline.at(
            start + 1,
            f"warehouse {warehouse} allocates the unit to its own order",
            lambda warehouse=warehouse: allocate(warehouse),
        )
    timeline.run()
    return {"warehouses": warehouses, "allocations": len(allocated)}, timeline.trace


def stock_sync_lag(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    count = 1 + rng.randrange(len(PRODUCTS))
    # The shelf is empty for at least one product, never for none, though the count says it is not.
    empty = set(rng.sample(range(count), 1 + rng.randrange(count)))
    confirmed: list[int] = []
    picked: set[int] = set()
    backordered: set[int] = set()

    def confirm(index: int) -> None:
        confirmed.append(index)

    def pick(index: int) -> None:
        if index not in empty:
            picked.add(index)
        elif "compensating_backorder" in fixes:
            backordered.add(index)

    clock = 0.0
    for index, product in enumerate(PRODUCTS[:count]):
        clock += rng.random()
        timeline.at(
            clock,
            f"the storefront confirms the order for the {product} against its stock count",
            lambda index=index: confirm(index),
        )
        clock += rng.random()
        outcome = (
            f"the warehouse cannot pick the {product}: the shelf is empty, the stock sync lags"
            if index in empty
            else f"the warehouse picks the {product} from the shelf"
        )
        timeline.at(clock, outcome, lambda index=index: pick(index))
    timeline.run()
    return {
        "confirmed": len(confirmed),
        "picked": len(picked),
        "backordered": len(backordered),
    }, timeline.trace


def lost_stock_update(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    record = VersionedRecord(atomic="atomic_stock_update" in fixes, value=SHELF_STOCK)
    scanners = 2 + rng.randrange(2)
    pick = StateRecord(PICK_MOVES, "open", checked="shipment_state_machine" in fixes)
    reads: dict[int, tuple[int, int]] = {}
    reopened = {"pick": False}

    def read(scanner: int) -> None:
        reads[scanner] = (int(record.value), record.version)

    def commit(scanner: int) -> None:
        # One unit left the shelf: a refused compare-and-set is read again and written once more.
        stock, version = reads[scanner]
        if not record.write(version, stock - 1):
            record.write(record.version, int(record.value) - 1)

    def cancel() -> None:
        pick.move("cancelled")

    def late_scan() -> None:
        was_cancelled = pick.state == "cancelled"
        pick.move("confirmed")
        reopened["pick"] = was_cancelled and pick.state == "confirmed"

    start = rng.random()
    for scanner in range(1, scanners + 1):
        timeline.at(
            start,
            f"scanner {scanner} reads the stock record",
            lambda scanner=scanner: read(scanner),
        )
    clock = start
    for scanner in range(1, scanners + 1):
        clock += 1
        timeline.at(
            clock,
            f"scanner {scanner} removes one unit and writes the stock record",
            lambda scanner=scanner: commit(scanner),
        )
    timeline.at(clock + 1, "the customer cancels the pick", cancel)
    timeline.at(clock + 2, "a delayed scan confirmation of the cancelled pick arrives", late_scan)
    timeline.run()
    return {
        "opening_stock": SHELF_STOCK,
        "units_removed": scanners,
        "stock_recorded": int(record.value),
        "stock_expected": SHELF_STOCK - scanners,
        "cancelled_pick_reopened": reopened["pick"],
    }, timeline.trace
