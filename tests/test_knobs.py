"""What-if assumptions: the Verifier runs a simulator with a visitor's numbers, inside ranges the
server enforces, and a run without any is exactly what it was before they existed."""

from collections import Counter

import pytest

from tailgate import orchestrator
from tailgate.cases.context import plan_for
from tailgate.cases.models import (
    CaseAnalysis,
    CaseAssumption,
    CaseContext,
    ClassHint,
    WorldChoice,
)
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.models import VerifiedExperience
from tailgate.memory.scripted import ScriptedMemory
from tailgate.models import Decision, Run
from tailgate.orchestrator import Orchestrator
from tailgate.sim import events
from tailgate.sim.events import SimulationLimit, Timeline
from tailgate.verifier import engine
from tailgate.verifier.catalog import REQUIRED_FIXES, catalog
from tailgate.verifier.engine import SIMULATORS, execute, run_regression
from tailgate.verifier.knobs import (
    KNOBS,
    KnobError,
    applicable,
    check_all,
    checked,
    for_test,
    knobs_for,
    number_words,
)

BOTH = ["capacity_increase", "waiting_queue"]
EXPIRY = sorted(REQUIRED_FIXES["EC-RESERVATION-EXPIRY"])


def outcome(test_id, fixes, assumptions=None, seed=42):
    return execute(test_id, fixes, seed, assumptions)


# -- without assumptions nothing is different -------------------------------------------------


@pytest.mark.parametrize("test_id", sorted(SIMULATORS))
def test_a_result_at_the_defaults_is_written_exactly_as_it_was_before_assumptions(test_id):
    for fixes in ([], sorted(REQUIRED_FIXES[test_id])):
        plain = outcome(test_id, fixes)
        assert "assumptions" not in plain.model_dump()
        assert "assumptions" not in plain.model_dump_json()
        assert outcome(test_id, fixes, {}) == plain


def test_stating_the_default_of_a_fixed_default_gives_the_same_proof_and_says_so():
    plain = outcome("EC-LOAD-TIMEOUT", BOTH)
    stated = outcome("EC-LOAD-TIMEOUT", BOTH, {"load_multiplier": 1, "workers": 1000})
    assert stated.evidence == plain.evidence and stated.trace == plain.trace
    assert stated.violations == plain.violations and stated.passed == plain.passed
    assert stated.assumptions == {"load_multiplier": 1, "workers": 1000}
    assert stated.model_dump()["assumptions"] == {"load_multiplier": 1, "workers": 1000}


def test_a_result_with_assumptions_survives_a_round_trip_through_json():
    result = outcome("TK-DUP-ALLOCATION", [], {"concurrency": 12})
    again = type(result).model_validate_json(result.model_dump_json())
    assert again == result and again.assumptions == {"concurrency": 12}


# -- every knob changes what it says it changes ------------------------------------------------


@pytest.mark.parametrize(
    "test_id,fixes,assumptions,passes,evidence",
    [
        # The default plan holds: both countermeasures, ten thousand payments, a thousand workers.
        ("EC-LOAD-TIMEOUT", BOTH, {}, True, {"orders": 10_000, "capacity": 4_000}),
        # Twice the load is more than a processor of this size can serve in time, whatever is added.
        ("EC-LOAD-TIMEOUT", BOTH, {"load_multiplier": 2}, False, {"orders": 20_000}),
        # Half the load, and one countermeasure alone is still not enough...
        ("EC-LOAD-TIMEOUT", ["waiting_queue"], {"load_multiplier": 0.5}, False, {"orders": 5_000}),
        # ...but a processor four times the size needs only the queue (or only more capacity).
        ("EC-LOAD-TIMEOUT", ["waiting_queue"], {"workers": 4_000}, True, {"capacity": 4_000}),
        ("EC-LOAD-TIMEOUT", ["capacity_increase"], {"workers": 4_000}, True, {"capacity": 16_000}),
        ("EC-LOAD-TIMEOUT", BOTH, {"workers": 250}, False, {"capacity": 1_000}),
        # A confirmation that arrives before the hold expires is not the failure this test is for.
        ("EC-RESERVATION-EXPIRY", [], {"confirmation_ratio": 0.5}, True, {"in_time": True}),
        ("TK-PAY-AFTER-EXPIRY", [], {"confirmation_ratio": 0.99}, True, {"holders": 1}),
        ("EC-RESERVATION-EXPIRY", [], {"confirmation_ratio": 1}, False, {"holders": 2}),
        ("EC-RESERVATION-EXPIRY", [], {"confirmation_ratio": 10}, False, {"holders": 2}),
        ("EC-RESERVATION-EXPIRY", EXPIRY, {"confirmation_ratio": 1.5}, True, {"refunded": True}),
        # The counts are the visitor's, and so are the numbers in what went wrong.
        ("EC-DUPLICATE-CALLBACK", [], {"concurrency": 9}, False, {"holders": 9}),
        ("TK-DUP-ALLOCATION", [], {"concurrency": 40}, False, {"bookings": 40, "customers": 40}),
        ("TK-DUP-ALLOCATION", ["atomic_seat_updates"], {"concurrency": 40}, True, {"bookings": 1}),
        ("DO-ENV-CLAIM", [], {"concurrency": 25}, False, {"pipelines": 25, "lock_holders": 25}),
        (
            "DO-ENV-CLAIM",
            ["atomic_environment_lock"],
            {"concurrency": 25},
            True,
            {"lock_holders": 1},
        ),
    ],
)
def test_a_knob_changes_what_it_says(test_id, fixes, assumptions, passes, evidence):
    result = outcome(test_id, fixes, assumptions)
    assert result.passed is passes
    for key, value in evidence.items():
        assert result.evidence[key] == value, key
    assert result.assumptions == assumptions


def test_redeliveries_and_concurrency_are_the_counts_in_the_violation():
    result = outcome("EC-DUPLICATE-CALLBACK", [], {"redeliveries": 7, "concurrency": 9})
    # the first delivery, seven identical redeliveries and the seed's new event ids
    assert result.violations[0].startswith("9 orders were created for 1 payment")
    assert "9 stock unit allocations" in result.violations[1]
    required = sorted(REQUIRED_FIXES["EC-DUPLICATE-CALLBACK"])
    assert outcome("EC-DUPLICATE-CALLBACK", required, {"redeliveries": 7, "concurrency": 9}).passed
    job = outcome("DO-RETRIED-JOB", [], {"redeliveries": 20})
    assert not job.passed and int(job.violations[0].split()[0]) >= 21
    needed = sorted(REQUIRED_FIXES["DO-RETRIED-JOB"])
    assert outcome("DO-RETRIED-JOB", needed, {"redeliveries": 20}).passed


def test_only_the_value_stated_changes_the_rest_of_the_draw_stays_the_seeds():
    def claims(result):
        return int(result.violations[0].split()[0])

    base = outcome("EC-DUPLICATE-CALLBACK", [], {"redeliveries": 3})
    more = outcome("EC-DUPLICATE-CALLBACK", [], {"redeliveries": 4})
    assert claims(more) == claims(base) + 1
    assert more.evidence["holders"] == base.evidence["holders"]


# -- the capacity test follows its arithmetic --------------------------------------------------


def serves_in_time(orders, workers, fixes):
    """The rule the simulation is built on: a payment is served within the customer's patience if
    a worker is free for it, or, with a waiting queue, if it is in the first three waves."""
    capacity = workers * (4 if "capacity_increase" in fixes else 1)
    return orders <= (3 * capacity if "waiting_queue" in fixes else capacity)


@pytest.mark.parametrize("workers", [833, 834, 2_499, 2_500, 3_333, 3_334])
@pytest.mark.parametrize("fixes", [[], ["waiting_queue"], ["capacity_increase"], BOTH])
def test_the_edges_of_the_capacity_test_are_where_the_arithmetic_puts_them(workers, fixes):
    result = outcome("EC-LOAD-TIMEOUT", fixes, {"workers": workers})
    assert result.passed is serves_in_time(10_000, workers, fixes)


@pytest.mark.parametrize("multiplier", [0.5, 1, 1.5, 3])
def test_the_load_is_the_default_burst_times_the_multiplier(multiplier):
    result = outcome("EC-LOAD-TIMEOUT", BOTH, {"load_multiplier": multiplier})
    assert result.evidence["orders"] == round(10_000 * multiplier)
    assert result.passed is serves_in_time(round(10_000 * multiplier), 1_000, BOTH)


# -- a knob changes only the tests that use it -------------------------------------------------


def test_a_knob_a_test_does_not_use_is_not_applied_and_not_recorded():
    given = {"load_multiplier": 3, "concurrency": 6, "redeliveries": 4, "confirmation_ratio": 2}
    for test_id in ("TK-PAID-NO-SEAT", "TK-CANCEL-BOOK-RACE", "DO-STALE-LEASE"):
        assert outcome(test_id, [], given) == outcome(test_id, [])
    result = outcome("TK-DUP-ALLOCATION", [], given)
    assert result.assumptions == {"concurrency": 6}
    assert outcome("TK-DUP-ALLOCATION", [], {"concurrency": 6}) == result


def test_every_knob_is_applied_by_every_test_it_names():
    known = {spec.id for spec in catalog()}
    for knob in KNOBS.values():
        assert set(knob.tests) <= known
        for test_id in knob.tests:
            low = outcome(test_id, [], {knob.id: knob.minimum})
            high = outcome(test_id, [], {knob.id: knob.maximum})
            assert low.assumptions == {knob.id: knob.minimum}
            assert high.assumptions == {knob.id: knob.maximum}


# -- the ranges ---------------------------------------------------------------------------------


@pytest.mark.parametrize("knob", list(KNOBS.values()), ids=list(KNOBS))
def test_the_edges_of_a_range_are_in_and_just_outside_them_is_out(knob):
    assert checked(knob, knob.minimum) == knob.minimum
    assert checked(knob, knob.maximum) == knob.maximum
    step = 1 if knob.integer else 0.001
    for outside in (knob.minimum - step, knob.maximum + step, 0, -1, 10**9):
        with pytest.raises(KnobError):
            checked(knob, outside)


@pytest.mark.parametrize(
    "value", [True, False, None, "5", [5], {"a": 1}, float("nan"), float("inf"), -float("inf")]
)
def test_what_is_not_a_finite_number_is_refused(value):
    for knob in KNOBS.values():
        with pytest.raises(KnobError, match="must be a number"):
            checked(knob, value)


def test_an_integer_knob_takes_a_whole_number_and_a_real_knob_is_kept_to_three_decimals():
    assert checked(KNOBS["workers"], 800.0) == 800 and isinstance(
        checked(KNOBS["workers"], 800.0), int
    )
    with pytest.raises(KnobError, match="whole number"):
        checked(KNOBS["workers"], 800.5)
    assert checked(KNOBS["load_multiplier"], 2.00049) == 2.0
    assert checked(KNOBS["load_multiplier"], 10**0) == 1
    assert checked(KNOBS["workers"], 10**3) == 1_000


def test_an_enormous_integer_is_refused_without_raising_anything_else():
    for knob in KNOBS.values():
        with pytest.raises(KnobError):
            checked(knob, 10**400)


def test_the_message_never_repeats_what_was_sent():
    with pytest.raises(KnobError) as refused:
        checked(KNOBS["workers"], 123456789)
    assert "123456789" not in str(refused.value) and "250 to 4,000" in str(refused.value)
    with pytest.raises(KnobError) as unknown:
        check_all({"a-secret-name": 3}, ["TK-DUP-ALLOCATION"])
    assert "a-secret-name" not in str(unknown.value)


def test_an_unknown_assumption_and_one_no_test_uses_are_refused_never_ignored():
    with pytest.raises(KnobError):
        check_all({"nonsense": 1}, ["TK-DUP-ALLOCATION"])
    with pytest.raises(KnobError):
        check_all({"load_multiplier": 2}, ["TK-DUP-ALLOCATION"])
    assert check_all({"concurrency": 5}, ["TK-DUP-ALLOCATION"]) == {"concurrency": 5}
    with pytest.raises(KnobError):
        for_test({"nonsense": 1}, "TK-DUP-ALLOCATION")
    with pytest.raises(KnobError):
        execute("TK-DUP-ALLOCATION", [], 42, {"concurrency": 10_000})
    with pytest.raises(KnobError):
        execute("TK-DUP-ALLOCATION", [], 42, {"load_multiplier": 10_000})


def test_each_test_is_offered_exactly_the_knobs_that_name_it():
    assert [knob.id for knob in knobs_for(["EC-LOAD-TIMEOUT"])] == ["load_multiplier", "workers"]
    assert [knob.id for knob in knobs_for(["TK-CANCEL-BOOK-RACE", "DO-ARTIFACT-NO-RECORD"])] == []
    ticketing = [spec.id for spec in catalog("ticketing")]
    assert [knob.id for knob in knobs_for(ticketing)] == [
        "confirmation_ratio",
        "redeliveries",
        "concurrency",
    ]
    assert applicable(KNOBS["concurrency"], ticketing) == ["TK-DUP-ALLOCATION"]


def test_numbers_are_written_as_a_person_would():
    assert [number_words(value) for value in (3, 3.0, 1.5, 1000, 4000.0, 0.5)] == [
        "3",
        "3",
        "1.5",
        "1,000",
        "4,000",
        "0.5",
    ]
    assert KNOBS["load_multiplier"].say(3) == "3x load"
    assert KNOBS["workers"].say(2500) == "2,500 workers"
    assert KNOBS["confirmation_ratio"].say(1.5) == "confirmation 1.5x the hold"


# -- a simulation is held to a number of steps and a time ------------------------------------


def test_the_largest_case_a_visitor_may_ask_for_stays_inside_the_step_limit(monkeypatch):
    # Five times the load, no countermeasure: every payment is rejected and retried. The limit is
    # lowered to a little over what that takes, which is under half of the real one.
    monkeypatch.setattr(events, "MAX_EVENTS", 110_000)
    result = outcome("EC-LOAD-TIMEOUT", [], {"load_multiplier": 5, "workers": 250})
    assert result.evidence["orders"] == 50_000 and not result.passed


def test_a_simulation_that_passes_its_step_limit_stops_and_proves_nothing(monkeypatch):
    monkeypatch.setattr(events, "MAX_EVENTS", 1_000)
    with pytest.raises(SimulationLimit, match="1,000 steps"):
        outcome("EC-LOAD-TIMEOUT", [])


def test_a_simulation_that_passes_its_time_limit_stops():
    now = [0.0]

    def clock():
        now[0] += 10.0
        return now[0]

    timeline = Timeline(max_seconds=5, clock=clock)
    for index in range(3_000):
        timeline.at(index, "step", lambda: None)
    with pytest.raises(SimulationLimit, match="5 seconds"):
        timeline.run()
    quick = Timeline(max_seconds=5, clock=lambda: 0.0)
    for index in range(3_000):
        quick.at(index, "step", lambda: None)
    quick.run()


# -- a run with a visitor's numbers ------------------------------------------------------------


def context(*assumptions, world="ecommerce", classes=("capacity-overload",)):
    analysis = CaseAnalysis(
        restatement="A case.",
        world=WorldChoice(world=world, reason="Because.", fit="strong"),
        classes=[
            ClassHint(failure_class=name, reason="Why.", confidence="high") for name in classes
        ],
    )
    return CaseContext(
        analysis_id="a" * 32,
        source="scripted",
        model="scripted",
        restatement=analysis.restatement,
        classes=analysis.classes,
        unknowns=[],
        cannot_test=[],
        plan=plan_for(analysis),
        assumptions=[
            CaseAssumption(
                knob=name,
                label=KNOBS[name].label,
                value=value,
                phrase=KNOBS[name].say(value),
                source="visitor",
            )
            for name, value in assumptions
        ],
    )


def run_with(case, memory=None):
    decision = Decision(decision="Launch the festival flash sale", memory=memory is not None)
    llm = ScriptedLLM()
    record = Run(request=decision, source=llm.source, model=llm.model, case=case)
    return Orchestrator(llm, memory or ScriptedMemory()).run(decision, record)


def test_every_result_of_a_run_is_executed_with_the_visitors_numbers():
    run = run_with(context(("load_multiplier", 2)))
    assert run.status == "completed"
    results = [r for round_ in run.rounds for r in [*round_.results, *round_.regression]]
    results += run.final_regression
    assert results and all(r.assumptions == {"load_multiplier": 2} for r in results)
    assert all(r.evidence["orders"] == 20_000 for r in results)
    # At twice the load nothing in the vocabulary holds: the run ends with the failure standing.
    assert run.report["unresolved"] == ["EC-LOAD-TIMEOUT"]


def test_a_run_without_assumptions_carries_none_and_is_what_it_was():
    run = run_with(context())
    results = [r for round_ in run.rounds for r in [*round_.results, *round_.regression]]
    assert results and all("assumptions" not in r.model_dump() for r in results)
    assert run.report["unresolved"] == []


def test_a_lesson_is_never_stored_from_a_result_run_under_assumptions():
    failure = outcome("TK-DUP-ALLOCATION", [], {"concurrency": 12})
    with pytest.raises(ValueError, match="under assumptions"):
        VerifiedExperience.of("run", failure)
    default = outcome("TK-DUP-ALLOCATION", [])
    resolved = outcome("TK-DUP-ALLOCATION", ["atomic_seat_updates"], {"concurrency": 12})
    with pytest.raises(ValueError, match="under assumptions"):
        VerifiedExperience.of("run", default, resolved)
    assert VerifiedExperience.of("run", default).failure == default


def test_a_run_with_assumptions_recalls_and_stores_nothing_and_says_why():
    memory = ScriptedMemory()
    run = run_with(context(("workers", 800)), memory)
    assert run.status == "completed"
    assert run.retained == [] and not memory.experiences
    assert not any(event.kind == "retained" for event in run.events)
    [note] = [event for event in run.events if event.kind == "memory_readonly"]
    assert note.data["reason"] == "assumptions" and note.data["discovered"] >= 1


def test_the_same_run_without_assumptions_does_store_its_lessons():
    memory = ScriptedMemory()
    run = run_with(context(), memory)
    assert run.retained and memory.experiences
    assert not any(event.kind == "memory_readonly" for event in run.events)


def test_the_regression_runs_the_same_assumptions_for_every_test():
    results = run_regression(
        [],
        ["EC-LOAD-TIMEOUT", "TK-DUP-ALLOCATION"],
        42,
        {"load_multiplier": 3, "concurrency": 7, "workers": 900},
    )
    assert results[0].assumptions == {"load_multiplier": 3, "workers": 900}
    assert results[1].assumptions == {"concurrency": 7}


# -- what a run costs -------------------------------------------------------------------------


def test_a_run_executes_a_test_against_a_plan_once(monkeypatch):
    # The regression of a round, the attack of the next and the final check repeat the same test
    # against the same plan; at the largest load an execution is the dearest thing a run does.
    calls = Counter()
    real = orchestrator.execute

    def counting(test_id, strategy, seed=0, assumptions=None):
        calls[(test_id, tuple(sorted(strategy)), tuple(sorted((assumptions or {}).items())))] += 1
        return real(test_id, strategy, seed, assumptions)

    monkeypatch.setattr(orchestrator, "execute", counting)
    stated = run_with(context(("load_multiplier", 2)))
    default = run_with(context())
    assert stated.status == default.status == "completed"
    assert calls and max(calls.values()) == 1, calls
    assert len(stated.rounds) == 3, "the case that never converges is the one that used to repeat"


# -- a trace shows what failed, whatever the number ---------------------------------------------


def test_a_stated_number_above_what_a_seed_draws_keeps_the_failure_in_the_trace():
    crowd = outcome("TK-DUP-ALLOCATION", [], {"concurrency": 40}).trace
    assert "40 customers read the seat as free" in " ".join(crowd)
    assert any("commits a booking for the seat" in line for line in crowd)
    claim = outcome("DO-ENV-CLAIM", [], {"concurrency": 40}).trace
    assert any("40 pipelines read the environment lock as free" in line for line in claim)
    assert any("tries to claim the environment" in line for line in claim)
    payment = outcome("EC-DUPLICATE-CALLBACK", [], {"redeliveries": 20, "concurrency": 9}).trace
    assert any("redelivers the identical event (20 times)" in line for line in payment)
    assert any("allocation worker 1 commits" in line for line in payment)


def test_up_to_what_a_seed_draws_every_actor_still_has_its_own_line():
    few = outcome("TK-DUP-ALLOCATION", [], {"concurrency": 4}).trace
    for number in range(1, 5):
        assert any(line.endswith(f"customer {number} reads the seat as free") for line in few)
    assert not any("customers read the seat as free" in line for line in few)


def test_the_words_for_a_default_are_what_the_seeds_draw():
    customers = {outcome("TK-DUP-ALLOCATION", [], seed=s).evidence["customers"] for s in range(200)}
    assert customers == {2, 3, 4}
    workers = {outcome("EC-DUPLICATE-CALLBACK", [], seed=s).evidence["holders"] for s in range(200)}
    assert workers == {2, 3}
    assert "2 to 4" in KNOBS["concurrency"].default_words
    assert "2 to 3" in KNOBS["concurrency"].default_words
    late = [
        float(line.split(":")[0])
        for s in range(200)
        for line in outcome("EC-RESERVATION-EXPIRY", [], seed=s).trace
        if "confirmation arrives late" in line
    ]
    assert len(late) == 200 and 3 <= min(late) and max(late) < 4
    assert KNOBS["confirmation_ratio"].default_words.startswith("3 to 4")


def test_the_words_for_a_default_are_what_the_seeds_draw_in_the_new_worlds_too():
    for test_id, key in (
        ("BK-DUPLICATE-TRANSFER", "submissions"),
        ("LG-DOUBLE-ALLOCATION", "warehouses"),
    ):
        assert {outcome(test_id, [], seed=s).evidence[key] for s in range(200)} == {2, 3, 4}
    for test_id, line in (
        ("BK-DOUBLE-POSTING", "redelivers the identical instruction"),
        ("LG-DUPLICATE-SHIPMENT", "redelivers the identical dispatch event"),
    ):
        drawn = {sum(line in row for row in outcome(test_id, [], seed=s).trace) for s in range(200)}
        assert drawn == {1, 2, 3}
    settled = [
        float(row.split(":")[0])
        for s in range(200)
        for row in outcome("BK-LATE-SETTLEMENT", [], seed=s).trace
        if "settlement of payment 1 arrives" in row
    ]
    assert len(settled) == 200 and 3 <= min(settled) and max(settled) < 4
    assert KNOBS["redeliveries"].default_words.startswith("1 to 3")
    assert "2 to 4" in KNOBS["concurrency"].default_words
    assert KNOBS["confirmation_ratio"].default_words.startswith("3 to 4")


def test_a_result_keeps_its_assumptions_in_the_schema_the_api_publishes():
    schema = engine.TestResult.model_json_schema(mode="serialization")
    assert "assumptions" in schema["properties"]
    assert "assumptions" not in schema.get("required", [])
