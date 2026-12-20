from typing import Literal

from pydantic import BaseModel

Domain = Literal["ecommerce", "ticketing", "devops", "banking", "logistics"]


class TestSpec(BaseModel):
    id: str
    domain: Domain
    failure_class: str
    description: str
    invariant: str


def catalog(domain: Domain | None = None) -> list[TestSpec]:
    specs = [
        TestSpec(
            id="EC-LOAD-TIMEOUT",
            domain="ecommerce",
            failure_class="capacity-overload",
            description="A burst of orders arrives at a finite-capacity payment processor.",
            invariant="Timeout rate <= 1% and no retry storm",
        ),
        TestSpec(
            id="EC-RESERVATION-EXPIRY",
            domain="ecommerce",
            failure_class="async-payment-after-reservation-expiry",
            description="Payment confirms after an inventory hold has expired and stock is resold.",
            invariant="No oversell; payment and fulfilment states agree",
        ),
        TestSpec(
            id="EC-DUPLICATE-CALLBACK",
            domain="ecommerce",
            failure_class="duplicate-event",
            description="Concurrent workers receive repeated and distinct payment confirmations.",
            invariant="One order and one allocation per payment",
        ),
        TestSpec(
            id="TK-PAY-AFTER-EXPIRY",
            domain="ticketing",
            failure_class="async-payment-after-reservation-expiry",
            description="A payment arrives after its seat hold expires and the seat is resold.",
            invariant="No double booking; payment and reservation states agree",
        ),
        TestSpec(
            id="TK-DUP-ALLOCATION",
            domain="ticketing",
            failure_class="concurrent-allocation",
            description="Two customers concurrently attempt to book the same available seat.",
            invariant="At most one booking per seat",
        ),
        TestSpec(
            id="TK-REPEATED-CALLBACK",
            domain="ticketing",
            failure_class="duplicate-event",
            description="The payment provider redelivers callbacks for the same payment.",
            invariant="One booking per payment",
        ),
        TestSpec(
            id="TK-PAID-NO-SEAT",
            domain="ticketing",
            failure_class="payment-without-resource",
            description="Payment succeeds while the seat reservation fails.",
            invariant="A paid customer gets a seat or an automatic refund",
        ),
        TestSpec(
            id="TK-CANCEL-BOOK-RACE",
            domain="ticketing",
            failure_class="race",
            description="Cancellation, new booking and delayed confirmation interleave.",
            invariant="Seat ownership agrees with active bookings; no lost updates",
        ),
        TestSpec(
            id="DO-RETRIED-JOB",
            domain="devops",
            failure_class="duplicate-event",
            description="A pipeline job is redelivered to its runner and resubmitted by a retry.",
            invariant="One applied deployment per pipeline job",
        ),
        TestSpec(
            id="DO-STALE-LEASE",
            domain="devops",
            failure_class="async-payment-after-reservation-expiry",
            description=(
                "A deploy finishes after its environment lock lease expired "
                "and another pipeline took the environment."
            ),
            invariant="No two pipelines deploy to one environment; release and lease states agree",
        ),
        TestSpec(
            id="DO-ENV-CLAIM",
            domain="devops",
            failure_class="concurrent-allocation",
            description="Two pipelines concurrently try to claim the same free environment.",
            invariant="At most one pipeline holds an environment lock",
        ),
        TestSpec(
            id="DO-ARTIFACT-NO-RECORD",
            domain="devops",
            failure_class="payment-without-resource",
            description="An artifact is published while writing its release record fails.",
            invariant="Every published artifact has a release record",
        ),
        TestSpec(
            id="DO-ROLLBACK-RACE",
            domain="devops",
            failure_class="race",
            description="A rollback, a new deploy and a delayed completion event interleave.",
            invariant="The live release agrees with the release records; no lost updates",
        ),
        TestSpec(
            id="BK-DOUBLE-POSTING",
            domain="banking",
            failure_class="duplicate-event",
            description=(
                "A transfer instruction is redelivered by the payment network and resubmitted "
                "by an operations retry."
            ),
            invariant="One ledger posting per transfer instruction",
        ),
        TestSpec(
            id="BK-LATE-SETTLEMENT",
            domain="banking",
            failure_class="async-payment-after-reservation-expiry",
            description=(
                "A settlement arrives after the cutoff, when its funds hold has expired and "
                "another payment has spent the funds."
            ),
            invariant="No funds spent twice; settlement and hold states agree",
        ),
        TestSpec(
            id="BK-DUPLICATE-TRANSFER",
            domain="banking",
            failure_class="concurrent-allocation",
            description="Two submissions of the same transfer pass the duplicate check at once.",
            invariant="At most one transfer per payment reference",
        ),
        TestSpec(
            id="BK-PARTIAL-FAILURE",
            domain="banking",
            failure_class="payment-without-resource",
            description=(
                "A transfer debits the source account while the credit to the target account fails."
            ),
            invariant="Every debit has a credit or an automatic reversal",
        ),
        TestSpec(
            id="BK-OVERDRAFT-RACE",
            domain="banking",
            failure_class="race",
            description="Two withdrawals and a delayed confirmation interleave on one balance.",
            invariant=(
                "The balance agrees with the ledger; no overdraft; a declined withdrawal "
                "stays declined"
            ),
        ),
        TestSpec(
            id="LG-DUPLICATE-SHIPMENT",
            domain="logistics",
            failure_class="duplicate-event",
            description=(
                "A carrier's dispatch event is redelivered and resubmitted by a warehouse "
                "system retry."
            ),
            invariant="One shipment per dispatch event",
        ),
        TestSpec(
            id="LG-LATE-PICKUP-NOTICE",
            domain="logistics",
            failure_class="async-payment-after-reservation-expiry",
            description=(
                "A carrier's pickup notice arrives after its dock slot reservation expired "
                "and the slot went to another carrier."
            ),
            invariant="No dock slot used twice; pickup and slot states agree",
        ),
        TestSpec(
            id="LG-DOUBLE-ALLOCATION",
            domain="logistics",
            failure_class="concurrent-allocation",
            description="Two warehouses allocate the last unit of a product to different orders.",
            invariant="At most one allocation per unit of stock",
        ),
        TestSpec(
            id="LG-STOCK-SYNC-LAG",
            domain="logistics",
            failure_class="payment-without-resource",
            description=(
                "An order is confirmed against a stock count that lags behind a shelf that "
                "is already empty."
            ),
            invariant="Every confirmed order is picked or automatically backordered",
        ),
        TestSpec(
            id="LG-LOST-STOCK-UPDATE",
            domain="logistics",
            failure_class="race",
            description=(
                "Two scanners and a delayed scan of a cancelled pick interleave on one stock "
                "record."
            ),
            invariant=(
                "Stock agrees with the movements; no lost updates; a cancelled pick stays cancelled"
            ),
        ),
    ]
    return [spec for spec in specs if domain is None or spec.domain == domain]


def countermeasures(domain: Domain) -> list[str]:
    if domain == "devops":
        return [
            "idempotency_keys",
            "dedupe_events",
            "lease_validation",
            "deploy_reconciliation",
            "release_state_machine",
            "atomic_environment_lock",
            "compensating_unpublish",
        ]
    if domain == "banking":
        return [
            "idempotency_keys",
            "dedupe_events",
            "hold_validation",
            "settlement_reconciliation",
            "ledger_state_machine",
            "atomic_ledger_update",
            "compensating_reversal",
        ]
    if domain == "logistics":
        return [
            "idempotency_keys",
            "dedupe_events",
            "slot_validation",
            "pickup_reconciliation",
            "shipment_state_machine",
            "atomic_stock_update",
            "compensating_backorder",
        ]
    shared = [
        "reservation_validation",
        "payment_reconciliation",
        "state_transition_rules",
        "idempotency_keys",
        "dedupe_events",
    ]
    if domain == "ecommerce":
        return shared + ["waiting_queue", "capacity_increase", "atomic_reservation_updates"]
    return shared + ["atomic_seat_updates", "compensating_refund"]


# Verifier documentation, never supplied to LLM roles. Each set is minimal, not a verdict. They
# describe the simulators at their own defaults: with the assumptions a visitor may state
# (tailgate/verifier/knobs.py) a test can need fewer countermeasures than this, or more than the
# vocabulary has, and the Verifier says which by executing it.
REQUIRED_FIXES: dict[str, frozenset[str]] = {
    "EC-LOAD-TIMEOUT": frozenset({"waiting_queue", "capacity_increase"}),
    "EC-RESERVATION-EXPIRY": frozenset(
        {
            "reservation_validation",
            "payment_reconciliation",
            "state_transition_rules",
        }
    ),
    "EC-DUPLICATE-CALLBACK": frozenset(
        {
            "idempotency_keys",
            "dedupe_events",
            "atomic_reservation_updates",
        }
    ),
    "TK-PAY-AFTER-EXPIRY": frozenset(
        {
            "reservation_validation",
            "payment_reconciliation",
            "state_transition_rules",
        }
    ),
    "TK-DUP-ALLOCATION": frozenset({"atomic_seat_updates"}),
    "TK-REPEATED-CALLBACK": frozenset({"idempotency_keys", "dedupe_events"}),
    "TK-PAID-NO-SEAT": frozenset({"compensating_refund"}),
    "TK-CANCEL-BOOK-RACE": frozenset({"atomic_seat_updates", "state_transition_rules"}),
    "DO-RETRIED-JOB": frozenset({"idempotency_keys", "dedupe_events"}),
    "DO-STALE-LEASE": frozenset(
        {
            "lease_validation",
            "deploy_reconciliation",
            "release_state_machine",
        }
    ),
    "DO-ENV-CLAIM": frozenset({"atomic_environment_lock"}),
    "DO-ARTIFACT-NO-RECORD": frozenset({"compensating_unpublish"}),
    "DO-ROLLBACK-RACE": frozenset({"atomic_environment_lock", "release_state_machine"}),
    "BK-DOUBLE-POSTING": frozenset({"idempotency_keys", "dedupe_events"}),
    "BK-LATE-SETTLEMENT": frozenset(
        {
            "hold_validation",
            "settlement_reconciliation",
            "ledger_state_machine",
        }
    ),
    "BK-DUPLICATE-TRANSFER": frozenset({"atomic_ledger_update"}),
    "BK-PARTIAL-FAILURE": frozenset({"compensating_reversal"}),
    "BK-OVERDRAFT-RACE": frozenset({"atomic_ledger_update", "ledger_state_machine"}),
    "LG-DUPLICATE-SHIPMENT": frozenset({"idempotency_keys", "dedupe_events"}),
    "LG-LATE-PICKUP-NOTICE": frozenset(
        {
            "slot_validation",
            "pickup_reconciliation",
            "shipment_state_machine",
        }
    ),
    "LG-DOUBLE-ALLOCATION": frozenset({"atomic_stock_update"}),
    "LG-STOCK-SYNC-LAG": frozenset({"compensating_backorder"}),
    "LG-LOST-STOCK-UPDATE": frozenset({"atomic_stock_update", "shipment_state_machine"}),
}


# The only text Hindsight may store as a lesson: authored here, keyed by failure class.
LESSONS: dict[str, str] = {
    "capacity-overload": "Bound demand admission to sustainable processing capacity.",
    "async-payment-after-reservation-expiry": (
        "Asynchronous payment completion must be coordinated with the lifecycle "
        "of the reserved resource."
    ),
    "duplicate-event": (
        "Repeated deliveries must not repeat business effects or resource allocations."
    ),
    "concurrent-allocation": "Resource ownership must be updated atomically under concurrency.",
    "payment-without-resource": (
        "A payment without its promised resource needs automatic compensation."
    ),
    "race": (
        "Lifecycle transitions and ownership updates must remain consistent under interleaving."
    ),
}
