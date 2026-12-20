"""The banking and logistics worlds: five tests each, over the failure classes of the other worlds,
with their own words, simulators, invariants and countermeasures."""

import json

import pytest
from test_verifier import SEEDS, subsets

from tailgate.agents.historian import Historian
from tailgate.cases.models import FAILURE_CLASSES, WORLD_NAMES
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.null import NullMemory
from tailgate.memory.scripted import ScriptedMemory
from tailgate.models import Decision
from tailgate.orchestrator import Orchestrator
from tailgate.verifier.catalog import LESSONS, REQUIRED_FIXES, catalog, countermeasures
from tailgate.verifier.engine import SIMULATORS, execute
from tailgate.verifier.invariants import INVARIANTS
from tailgate.verifier.knobs import for_test

WORLDS = ("banking", "logistics")
BANKING = [spec.id for spec in catalog("banking")]
LOGISTICS = [spec.id for spec in catalog("logistics")]
NEW = [*BANKING, *LOGISTICS]
# Words that belong to another world: a test of this world never needs them.
FOREIGN = {
    "banking": ("seat", "stock", "booking", "pipeline", "release", "environment", "warehouse"),
    "logistics": (
        "seat",
        "booking",
        "pipeline",
        "release",
        "environment",
        "bank",
        "ledger",
        "balance",
        "withdraw",
        "transfer",
        "payment",
    ),
}
OWN = {
    "banking": ("ledger", "funds", "balance", "transfer", "debit", "payment", "settlement"),
    "logistics": (
        "warehouse",
        "carrier",
        "dock",
        "shipment",
        "stock",
        "scan",
        "dispatch",
        "picked",
    ),
}
# The tests of the other worlds that share a failure class with each new one.
SIBLINGS = {
    "BK-DOUBLE-POSTING": ["EC-DUPLICATE-CALLBACK", "TK-REPEATED-CALLBACK", "DO-RETRIED-JOB"],
    "BK-LATE-SETTLEMENT": ["EC-RESERVATION-EXPIRY", "TK-PAY-AFTER-EXPIRY", "DO-STALE-LEASE"],
    "BK-DUPLICATE-TRANSFER": ["TK-DUP-ALLOCATION", "DO-ENV-CLAIM"],
    "BK-PARTIAL-FAILURE": ["TK-PAID-NO-SEAT", "DO-ARTIFACT-NO-RECORD"],
    "BK-OVERDRAFT-RACE": ["TK-CANCEL-BOOK-RACE", "DO-ROLLBACK-RACE"],
    "LG-DUPLICATE-SHIPMENT": ["EC-DUPLICATE-CALLBACK", "TK-REPEATED-CALLBACK", "DO-RETRIED-JOB"],
    "LG-LATE-PICKUP-NOTICE": ["EC-RESERVATION-EXPIRY", "TK-PAY-AFTER-EXPIRY", "DO-STALE-LEASE"],
    "LG-DOUBLE-ALLOCATION": ["TK-DUP-ALLOCATION", "DO-ENV-CLAIM"],
    "LG-STOCK-SYNC-LAG": ["TK-PAID-NO-SEAT", "DO-ARTIFACT-NO-RECORD"],
    "LG-LOST-STOCK-UPDATE": ["TK-CANCEL-BOOK-RACE", "DO-ROLLBACK-RACE"],
}


def domain_of(test_id: str) -> str:
    return next(spec.domain for spec in catalog() if spec.id == test_id)


def test_each_new_world_has_five_tests_one_for_each_of_five_failure_classes():
    for world in WORLDS:
        specs = catalog(world)
        assert len(specs) == 5 and world in WORLD_NAMES
        classes = {spec.failure_class for spec in specs}
        assert len(classes) == 5 and classes <= set(FAILURE_CLASSES)
        assert classes <= set(LESSONS), "a lesson of the class already exists for every world"
        for spec in specs:
            assert spec.id in SIMULATORS and spec.id in INVARIANTS and spec.id in REQUIRED_FIXES
            assert REQUIRED_FIXES[spec.id] <= set(countermeasures(world))
        assert {spec.id for spec in specs} == {s for s in SIBLINGS if domain_of(s) == world}


@pytest.mark.parametrize("test_id", NEW)
def test_seed_changes_which_events_the_schedule_contains(test_id):
    def events(seed):
        return tuple(line.split(": ", 1)[1] for line in execute(test_id, [], seed).trace)

    assert len({events(seed) for seed in range(30)}) > 1
    assert all(not execute(test_id, [], seed).passed for seed in range(30))


@pytest.mark.parametrize("test_id", NEW)
def test_the_adversary_does_not_adapt_to_the_defences(test_id):
    world = domain_of(test_id)
    for seed in SEEDS:
        traces = {
            tuple(execute(test_id, list(chosen), seed).trace)
            for chosen in subsets(countermeasures(world))
        }
        assert len(traces) == 1, (test_id, seed)


@pytest.mark.parametrize("test_id", NEW)
def test_each_new_test_fails_and_passes_like_its_siblings_of_the_same_failure_class(test_id):
    for seed in SEEDS:
        mine = execute(test_id, [], seed)
        assert not mine.passed
        assert execute(test_id, sorted(REQUIRED_FIXES[test_id]), seed).passed
        for sibling_id in SIBLINGS[test_id]:
            sibling = execute(sibling_id, [], seed)
            assert sibling.failure_class == mine.failure_class and not sibling.passed
    assert mine.failure_class in LESSONS, "one lesson text serves every world of the class"


@pytest.mark.parametrize("test_id", NEW)
def test_a_new_test_speaks_its_own_words_and_never_those_of_another_world(test_id):
    world = domain_of(test_id)
    spec = next(entry for entry in catalog(world) if entry.id == test_id)
    facing = f"{spec.description} {spec.invariant}".lower()
    assert not [word for word in FOREIGN[world] if word in facing]
    for fixes in ([], sorted(REQUIRED_FIXES[test_id]), countermeasures(world)):
        result = execute(test_id, fixes, 3)
        produced = " ".join([*result.trace, *result.violations, *result.evidence])
        produced = f"{produced} {' '.join(map(str, result.evidence.values()))}".lower()
        assert not [word for word in FOREIGN[world] if word in produced], (test_id, fixes)
    failing = execute(test_id, [], 3)
    for text in (failing.trace, failing.violations):
        assert any(word in " ".join(text).lower() for word in OWN[world]), test_id


def test_a_world_cannot_be_given_the_countermeasure_of_another():
    for fix in ("atomic_stock_update", "lease_validation", "waiting_queue"):
        with pytest.raises(ValueError, match="Unknown countermeasures"):
            execute("BK-OVERDRAFT-RACE", [fix], 1)
    for fix in ("atomic_ledger_update", "lease_validation", "waiting_queue"):
        with pytest.raises(ValueError, match="Unknown countermeasures"):
            execute("LG-LOST-STOCK-UPDATE", [fix], 1)


def test_banking_invariants_judge_handmade_observations():
    check = INVARIANTS
    post = {"instructions": 1}
    assert check["BK-DOUBLE-POSTING"]({**post, "postings": 1}) == []
    assert "3 ledger postings" in check["BK-DOUBLE-POSTING"]({**post, "postings": 3})[0]
    assert check["BK-DOUBLE-POSTING"]({**post, "postings": 0}), "a transfer never posted is wrong"
    settled = {
        "spenders": 1,
        "expired_hold_spends_funds": False,
        "reversed": True,
        "payment_state": "reversed",
    }
    assert check["BK-LATE-SETTLEMENT"](settled) == []
    for flaw, clause in [
        ({"spenders": 2}, "2 payments spent the same funds"),
        ({"expired_hold_spends_funds": True}, "spent the funds again"),
        ({"reversed": False}, "never reversed"),
        ({"payment_state": "settled"}, "payment state is 'settled'"),
        ({"payment_state": "authorised"}, "payment state is 'authorised'"),
    ]:
        [violation] = check["BK-LATE-SETTLEMENT"]({**settled, **flaw})
        assert clause in violation, flaw
    in_time = {**settled, "payment_state": "settled", "reversed": False, "in_time": True}
    assert check["BK-LATE-SETTLEMENT"](in_time) == [], "a settlement in time has nothing to fix"
    claim = {"submissions": 3}
    assert check["BK-DUPLICATE-TRANSFER"]({**claim, "transfers": 1}) == []
    assert (
        "3 transfers were executed" in check["BK-DUPLICATE-TRANSFER"]({**claim, "transfers": 3})[0]
    )
    assert check["BK-DUPLICATE-TRANSFER"]({**claim, "transfers": 0}) == [
        "no transfer was executed for the payment reference"
    ]

    def debits(debited, credited, reversals):
        observed = {"debited": debited, "credited": credited, "reversals": reversals}
        return check["BK-PARTIAL-FAILURE"](observed)

    assert debits(0, 0, 0) == [] and debits(3, 3, 0) == [] and debits(3, 1, 2) == []
    assert "1 of 3 debits" in debits(3, 1, 1)[0] and "3 of 3 debits" in debits(3, 0, 0)[0]
    race = {
        "opening_balance": 100,
        "withdrawal_amount": 60,
        "approved": 1,
        "balance": 40,
        "ledger_balance": 40,
        "declined_reopened": False,
    }
    assert check["BK-OVERDRAFT-RACE"](race) == []
    [lost] = check["BK-OVERDRAFT-RACE"]({**race, "balance": 90, "ledger_balance": 40})
    assert "balance is 90 but its ledger adds up to 40" in lost
    both = check["BK-OVERDRAFT-RACE"]({**race, "approved": 2, "balance": 40, "ledger_balance": -20})
    assert len(both) == 2 and "2 withdrawals of 60" in both[1]
    [reopened] = check["BK-OVERDRAFT-RACE"]({**race, "declined_reopened": True})
    assert "declined withdrawal was posted" in reopened


def test_logistics_invariants_judge_handmade_observations():
    check = INVARIANTS
    dispatch = {"dispatches": 1}
    assert check["LG-DUPLICATE-SHIPMENT"]({**dispatch, "shipments": 1}) == []
    assert "2 shipments" in check["LG-DUPLICATE-SHIPMENT"]({**dispatch, "shipments": 2})[0]
    assert check["LG-DUPLICATE-SHIPMENT"]({**dispatch, "shipments": 0})
    settled = {
        "slot_users": 1,
        "expired_carrier_uses_slot": False,
        "rebooked": True,
        "shipment_state": "rebooked",
    }
    assert check["LG-LATE-PICKUP-NOTICE"](settled) == []
    for flaw, clause in [
        ({"slot_users": 2}, "2 carriers use the same dock slot"),
        ({"expired_carrier_uses_slot": True}, "re-claimed the dock slot"),
        ({"rebooked": False}, "never rebooked"),
        ({"shipment_state": "picked up"}, "shipment state is 'picked up'"),
        ({"shipment_state": "booked"}, "shipment state is 'booked'"),
    ]:
        [violation] = check["LG-LATE-PICKUP-NOTICE"]({**settled, **flaw})
        assert clause in violation, flaw
    claim = {"warehouses": 3}
    assert check["LG-DOUBLE-ALLOCATION"]({**claim, "allocations": 1}) == []
    assert "3 warehouses allocated" in check["LG-DOUBLE-ALLOCATION"]({**claim, "allocations": 3})[0]
    assert check["LG-DOUBLE-ALLOCATION"]({**claim, "allocations": 0}) == [
        "no warehouse allocated the last unit"
    ]

    def orders(confirmed, picked, backordered):
        observed = {"confirmed": confirmed, "picked": picked, "backordered": backordered}
        return check["LG-STOCK-SYNC-LAG"](observed)

    assert orders(0, 0, 0) == [] and orders(3, 3, 0) == [] and orders(3, 1, 2) == []
    assert "1 of 3 confirmed orders" in orders(3, 1, 1)[0] and orders(2, 0, 0)
    stock = {
        "opening_stock": 10,
        "units_removed": 2,
        "stock_recorded": 8,
        "stock_expected": 8,
        "cancelled_pick_reopened": False,
    }
    assert check["LG-LOST-STOCK-UPDATE"](stock) == []
    [lost] = check["LG-LOST-STOCK-UPDATE"]({**stock, "stock_recorded": 9})
    assert "shows 9 units although 2 were removed from 10 (expected 8)" in lost
    [reopened] = check["LG-LOST-STOCK-UPDATE"]({**stock, "cancelled_pick_reopened": True})
    assert "cancelled pick was confirmed again" in reopened


def test_the_numbers_a_visitor_may_state_change_the_new_worlds_too():
    posted = lambda redeliveries: execute(  # noqa: E731
        "BK-DOUBLE-POSTING", [], 5, {"redeliveries": redeliveries}
    )
    assert posted(2).evidence["postings"] < posted(20).evidence["postings"]
    assert posted(20).assumptions == {"redeliveries": 20}
    assert (
        execute("LG-DUPLICATE-SHIPMENT", ["dedupe_events"], 5, {"redeliveries": 30}).passed is False
    )
    crowd = execute("BK-DUPLICATE-TRANSFER", [], 5, {"concurrency": 12})
    assert crowd.evidence["submissions"] == 12 and crowd.evidence["transfers"] == 12
    assert execute("BK-DUPLICATE-TRANSFER", ["atomic_ledger_update"], 5, {"concurrency": 12}).passed
    stock = execute("LG-DOUBLE-ALLOCATION", [], 5, {"concurrency": 40})
    assert stock.evidence["allocations"] == 40
    assert any("40 warehouses read the last unit" in line for line in stock.trace)
    assert any("allocates the unit to its own order" in line for line in stock.trace)
    late = execute("BK-LATE-SETTLEMENT", [], 5, {"confirmation_ratio": 0.5})
    assert late.passed and late.evidence["in_time"] is True
    assert not execute("BK-LATE-SETTLEMENT", [], 5, {"confirmation_ratio": 2}).passed
    # A number is applied only to the tests it changes: nothing else records or uses it.
    assert for_test({"confirmation_ratio": 2}, "LG-LATE-PICKUP-NOTICE") == {}
    assert for_test({"redeliveries": 3}, "BK-OVERDRAFT-RACE") == {}
    assert execute("BK-OVERDRAFT-RACE", [], 5, {"redeliveries": 3}).assumptions == {}


@pytest.mark.parametrize("world", WORLDS)
def test_a_decision_in_a_new_world_gets_its_own_objectives_unless_it_states_its_own(world):
    own = Decision(decision="Run the nightly job", domain=world)
    assert "payments" not in own.objectives
    assert Decision.model_validate(own.model_dump()) == own
    stated = Decision(decision="Run the nightly job", domain=world, objectives="Ship weekly.")
    assert stated.objectives == "Ship weekly."


def run_in(world, llm, bank, **overrides):
    decision = Decision(
        decision=f"Change how our {world} platform works at the peak.",
        domain=world,
        provider="scripted",
        **overrides,
    )
    return Orchestrator(llm, bank).run(decision)


@pytest.mark.parametrize(
    ("world", "stakeholder"), [("banking", "account holder"), ("logistics", "warehouse supervisor")]
)
def test_the_scripted_story_of_a_new_world_ends_green_within_three_rounds(world, stakeholder):
    run = run_in(world, ScriptedLLM(), NullMemory())
    ids = [spec.id for spec in catalog(world)]
    assert run.status == "completed" and run.errors == [] and run.source == "scripted"
    assert [round_.attack.test_ids for round_ in run.rounds] == [ids[0:2], ids[2:4], ids[4:5]]
    assert [[result.passed for result in round_.results] for round_ in run.rounds] == [
        [False, False],
        [False, False],
        [True],
    ]
    assert {result.test_id for result in run.final_regression} == set(ids)
    assert run.final_regression and all(result.passed for result in run.final_regression)
    assert all(result.domain == world for result in run.final_regression)
    assert run.report["untested"] == [] and run.report["unresolved"] == []
    story = json.dumps([c.model_dump() for r in run.rounds for c in r.consequences]).lower()
    assert stakeholder in story and "payments" not in story


def test_a_lesson_learned_in_one_world_is_recalled_in_a_new_one():
    memory = ScriptedMemory()
    historian = Historian(memory)
    for spec in [*catalog("ecommerce"), *catalog("ticketing")]:
        required = sorted(REQUIRED_FIXES[spec.id])
        failure, resolution = execute(spec.id, [], 42), execute(spec.id, required, 42)
        historian.retain_verified("seeding", failure, resolution)
    run = run_in("banking", ScriptedLLM(), memory, memory=True)
    shared = {spec.failure_class for spec in catalog("banking")}
    assert shared <= {lesson["failure_class"] for lesson in run.lessons}
    assert {lesson["domain"] for lesson in run.lessons} == {"ecommerce", "ticketing"}
    assert all(lesson["lesson"] == LESSONS[lesson["failure_class"]] for lesson in run.lessons)
    assert run.retained and all(name.startswith("BK-") for name in run.retained)
