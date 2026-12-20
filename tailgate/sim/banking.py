"""Scenarios of the banking domain: transfers, a ledger, balances, funds holds and settlements.

Each scenario is the banking counterpart of one in another domain and keeps its failure class:
a repeated delivery, a settlement that arrives after its funds hold lapsed, a concurrent claim, a
debit without its promised credit, and a delayed confirmation racing a newer write. Simulators
only observe what the schedule did; the invariants judge it.
"""

import random

from tailgate.sim.events import Timeline
from tailgate.sim.lifecycle import HOLD_TIME, DeliveryGuard
from tailgate.sim.observation import Observation
from tailgate.sim.records import StateRecord, VersionedRecord

# A reversed payment is final, and so is a declined withdrawal: a late message cannot reopen them.
PAYMENT_MOVES: dict[str, frozenset[str]] = {
    "authorised": frozenset({"settled", "reversed"}),
    "settled": frozenset({"reversed"}),
    "reversed": frozenset(),
}
WITHDRAWAL_MOVES: dict[str, frozenset[str]] = {
    "pending": frozenset({"posted", "declined"}),
    "posted": frozenset(),
    "declined": frozenset(),
}
ACCOUNTS = ("savings account", "supplier account", "card account")
OPENING_BALANCE = 100
WITHDRAWAL = 60


def double_posting(
    fixes: set[str], seed: int, *, redeliveries: int | None = None
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    guard = DeliveryGuard(fixes)
    postings: list[str] = []
    drawn = 1 + rng.randrange(3)
    redeliveries = drawn if redeliveries is None else redeliveries
    retries = 1 + rng.randrange(2)

    def deliver(message: str) -> None:
        # An operations retry is a new message, but it carries the same transfer.
        if guard.should_apply(message, "post-transfer"):
            postings.append(message)

    clock = rng.random()
    timeline.at(
        clock,
        "the payment network delivers the transfer instruction to the ledger",
        lambda: deliver("message-0"),
    )
    for index in range(redeliveries):
        clock += rng.random()
        timeline.at(
            clock,
            f"the payment network redelivers the identical instruction ({index + 1})",
            lambda: deliver("message-0"),
        )
    for index in range(retries):
        clock += rng.random()
        timeline.at(
            clock,
            f"an operations retry resubmits the transfer under a new attempt id ({index + 1})",
            lambda index=index: deliver(f"message-{index + 1}"),
        )
    timeline.run()
    return {"instructions": 1, "postings": len(postings)}, timeline.trace


def late_settlement(
    fixes: set[str], seed: int, *, confirmation_ratio: float | None = None
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    spenders = ["payment 1"]
    payment = StateRecord(PAYMENT_MOVES, "authorised", checked="ledger_state_machine" in fixes)
    hold = {"valid": True}
    returned = {"done": False}
    # Without an assumption the settlement arrives two to three time units after the hold expired.
    arrives = 3 + rng.random() if confirmation_ratio is None else confirmation_ratio * HOLD_TIME
    missed = 1 + rng.randrange(3)

    def expire() -> None:
        spenders.remove("payment 1")
        hold["valid"] = False

    def spend() -> None:
        spenders.append("payment 2")

    def settle() -> None:
        stale = not hold["valid"]
        if stale and "hold_validation" not in fixes:
            spenders.append("payment 1")
        if stale and "settlement_reconciliation" in fixes:
            returned["done"] = payment.move("reversed")
        # The settlement message carries its own status, which is applied last.
        payment.move("settled")

    timeline.at(
        0.0, "payment 1 places a hold on the funds for its card authorisation", lambda: None
    )
    if arrives < HOLD_TIME:
        # The settlement is in time: the funds are still held and nothing goes wrong.
        timeline.at(
            arrives,
            "the settlement of payment 1 arrives while its funds hold is still valid",
            settle,
        )
        timeline.run()
        return {
            "spenders": len(spenders),
            "expired_hold_spends_funds": False,
            "reversed": False,
            "payment_state": payment.state,
            "in_time": True,
        }, timeline.trace
    for count in range(1, missed + 1):
        timeline.at(
            HOLD_TIME * count / (missed + 1),
            f"the card network misses a refresh of the funds hold ({count})",
            lambda: None,
        )
    timeline.at(
        HOLD_TIME,
        "the funds hold of payment 1 expires and the funds return to the available balance",
        expire,
    )
    timeline.at(HOLD_TIME + 1, "payment 2 spends the returned funds", spend)
    timeline.at(arrives, "the settlement of payment 1 arrives after the cutoff", settle)
    timeline.run()
    return {
        "spenders": len(spenders),
        "expired_hold_spends_funds": "payment 1" in spenders,
        "reversed": returned["done"],
        "payment_state": payment.state,
    }, timeline.trace


def duplicate_transfer(
    fixes: set[str], seed: int, *, concurrency: int | None = None
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    references = VersionedRecord(atomic="atomic_ledger_update" in fixes)
    drawn = 2 + rng.randrange(3)
    submissions = drawn if concurrency is None else concurrency
    reads: dict[int, int] = {}
    executed: list[int] = []

    def check(submission: int) -> None:
        reads[submission] = references.version

    def register(submission: int) -> None:
        # Without an atomic claim every submission registers against the version it saw as unused.
        if references.write(reads[submission], f"submission {submission}"):
            executed.append(submission)

    start = rng.random()
    if submissions > 4:
        # More than a seed ever draws, so a stated number: one line for the checks, so that the
        # trace's sixteen lines still reach the registrations.
        def check_all() -> None:
            for submission in range(1, submissions + 1):
                check(submission)

        timeline.at(
            start, f"{submissions} submissions check the payment reference as unused", check_all
        )
    else:
        for submission in range(1, submissions + 1):
            timeline.at(
                start,
                f"submission {submission} checks the payment reference as unused",
                lambda submission=submission: check(submission),
            )
    for submission in range(1, submissions + 1):
        timeline.at(
            start + 1,
            f"submission {submission} registers the transfer",
            lambda submission=submission: register(submission),
        )
    timeline.run()
    return {"submissions": submissions, "transfers": len(executed)}, timeline.trace


def partial_transfer(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    count = 1 + rng.randrange(len(ACCOUNTS))
    # The receiving bank rejects the credit of at least one transfer, never of none.
    rejected = set(rng.sample(range(count), 1 + rng.randrange(count)))
    debited: list[int] = []
    credited: set[int] = set()
    reversed_debits: set[int] = set()

    def debit(index: int) -> None:
        debited.append(index)

    def credit(index: int) -> None:
        if index not in rejected:
            credited.add(index)
        elif "compensating_reversal" in fixes:
            reversed_debits.add(index)

    clock = 0.0
    for index, account in enumerate(ACCOUNTS[:count]):
        clock += rng.random()
        timeline.at(
            clock,
            f"the transfer to the {account} debits the source account",
            lambda index=index: debit(index),
        )
        clock += rng.random()
        outcome = (
            f"the credit to the {account} fails: the receiving bank is unavailable"
            if index in rejected
            else f"the credit to the {account} is posted"
        )
        timeline.at(clock, outcome, lambda index=index: credit(index))
    timeline.run()
    return {
        "debited": len(debited),
        "credited": len(credited),
        "reversals": len(reversed_debits),
    }, timeline.trace


def overdraft_race(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    account = VersionedRecord(atomic="atomic_ledger_update" in fixes, value=OPENING_BALANCE)
    count = 2 + rng.randrange(2)
    checked = "ledger_state_machine" in fixes
    states = {n: StateRecord(WITHDRAWAL_MOVES, "pending", checked) for n in range(1, count + 1)}
    reads: dict[int, tuple[int, int]] = {}
    approved: list[int] = []
    reopened = {"declined": False}

    def read(withdrawal: int) -> None:
        reads[withdrawal] = (int(account.value), account.version)

    def commit(withdrawal: int) -> None:
        balance, version = reads[withdrawal]
        if account.write(version, balance - WITHDRAWAL):
            approved.append(withdrawal)
            states[withdrawal].move("posted")
        else:
            states[withdrawal].move("declined")

    def late_confirmation() -> None:
        # The processor confirms the last withdrawal after everything else has committed.
        last = states[count]
        was_declined = last.state == "declined"
        last.move("posted")
        reopened["declined"] = was_declined and last.state == "posted"

    start = rng.random()
    for withdrawal in range(1, count + 1):
        timeline.at(
            start,
            f"withdrawal {withdrawal} reads the balance",
            lambda withdrawal=withdrawal: read(withdrawal),
        )
    clock = start
    for withdrawal in range(1, count + 1):
        clock += 1
        timeline.at(
            clock,
            f"withdrawal {withdrawal} commits",
            lambda withdrawal=withdrawal: commit(withdrawal),
        )
    timeline.at(
        clock + 1,
        f"the processor's delayed confirmation of withdrawal {count} arrives",
        late_confirmation,
    )
    timeline.run()
    return {
        "opening_balance": OPENING_BALANCE,
        "withdrawal_amount": WITHDRAWAL,
        "approved": len(approved),
        "balance": int(account.value),
        "ledger_balance": OPENING_BALANCE - WITHDRAWAL * len(approved),
        "declined_reopened": reopened["declined"],
    }, timeline.trace
