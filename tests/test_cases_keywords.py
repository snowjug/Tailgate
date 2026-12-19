"""The keyword table: what answers when no model can, and what the scripted analyst is."""

import pytest

from tailgate.cases.context import plan_for
from tailgate.cases.keywords import (
    CLASS_QUESTIONS,
    CLASS_SIGNALS,
    WORLD_SIGNALS,
    keyword_analysis,
)
from tailgate.cases.models import (
    CLASS_MEANINGS,
    FAILURE_CLASSES,
    QUESTIONS_MAX,
    WORLD_NAMES,
    WORLDS,
    CaseAnalysis,
)
from tailgate.cases.text import clean
from tailgate.llm.base import ask
from tailgate.llm.scripted import ScriptedLLM
from tailgate.verifier.catalog import catalog

HOSPITAL = (
    "We are building a bed reservation system for a hospital. Two nurses may try to assign the "
    "last free bed at the same moment, and a transfer can be cancelled while another admission "
    "is being confirmed."
)
FOOD = (
    "A food delivery dispatch service: at the dinner peak we get 50,000 orders in ten minutes and "
    "the dispatch queue times out. Drivers can get assigned the same order at once."
)
BANK = (
    "Our bank transfer API retries failed requests and customers say they were charged twice. "
    "Webhooks from the payment provider sometimes arrive late, after the hold expired."
)
NOTHING = (
    "We want to move our office to a new city and need to decide when to tell the staff, given "
    "how people feel about it."
)
ONE_CLASS_EACH = {
    "capacity-overload": "A sudden surge of 20,000 customers at peak causes timeouts at checkout.",
    "async-payment-after-reservation-expiry": (
        "The customer pays but the payment confirmation arrives late, after the hold expires."
    ),
    "duplicate-event": "The provider's webhook retries and delivers duplicate messages twice.",
    "concurrent-allocation": "Two users try to book the same seat at once: a double booking.",
    "payment-without-resource": (
        "The customer was charged but no ticket was created, so we issue a refund."
    ),
    "race": "A cancellation races with a new update: a lost update in an out-of-order sequence.",
}


def classes_of(text):
    return [hint.failure_class for hint in keyword_analysis(clean(text)).classes]


@pytest.mark.parametrize("failure_class", FAILURE_CLASSES)
def test_every_failure_class_can_be_recognised_from_its_own_plain_words(failure_class):
    assert failure_class in classes_of(ONE_CLASS_EACH[failure_class])


def test_a_hospital_bed_case_maps_to_booking_and_its_two_races():
    analysis = keyword_analysis(clean(HOSPITAL))
    plan = plan_for(analysis)
    assert analysis.world.world == "ticketing"
    assert {hint.failure_class for hint in analysis.classes} == {"concurrent-allocation", "race"}
    assert {test.id for test in plan.tests} == {"TK-DUP-ALLOCATION", "TK-CANCEL-BOOK-RACE"}
    assert plan.untestable == [] and not plan.closest_only


def test_a_peak_load_case_is_the_ecommerce_world_and_says_what_it_cannot_test_there():
    plan = plan_for(keyword_analysis(clean(FOOD)))
    assert plan.world == "ecommerce"
    assert [test.id for test in plan.tests] == ["EC-LOAD-TIMEOUT"]
    assert plan.untestable == ["concurrent-allocation"]
    assert plan.fit != "strong", "one of two named classes has no test in this world"


def test_a_payment_case_names_late_confirmation_and_duplicates():
    assert {"async-payment-after-reservation-expiry", "duplicate-event"} <= set(classes_of(BANK))


def test_a_case_that_matches_nothing_is_a_weak_fit_to_the_widest_world_and_says_so():
    analysis = keyword_analysis(clean(NOTHING))
    plan = plan_for(analysis)
    assert analysis.classes == []
    assert plan.fit == "weak" and plan.closest_only
    assert plan.world == "ticketing", "the world with the most tests is offered"
    assert {test.id for test in plan.tests} == {spec.id for spec in catalog("ticketing")}


def test_the_table_is_deterministic_and_every_word_it_writes_is_its_own_or_the_visitors_excerpt():
    first = keyword_analysis(clean(HOSPITAL))
    assert first == keyword_analysis(clean(HOSPITAL))
    assert first.restatement.startswith("In your words: We are building a bed reservation")
    assert all(hint.reason.startswith("The text mentions ") for hint in first.classes)


def test_a_signal_that_only_supports_another_does_not_make_a_class_on_its_own():
    # "payment" alone says nothing about a late confirmation; "pending" and "paid" likewise.
    assert "async-payment-after-reservation-expiry" not in classes_of(
        "The payment is pending and the customer paid by card yesterday evening in the shop."
    )


def test_every_signal_and_question_is_a_member_of_the_closed_sets():
    assert set(CLASS_SIGNALS) == set(FAILURE_CLASSES) == set(CLASS_QUESTIONS) == set(CLASS_MEANINGS)
    assert set(WORLD_SIGNALS) == set(WORLDS) == set(WORLD_NAMES)


@pytest.mark.parametrize("text", [HOSPITAL, FOOD, BANK, NOTHING, *ONE_CLASS_EACH.values()])
def test_whatever_the_text_the_answer_stays_inside_the_closed_sets(text):
    analysis = keyword_analysis(clean(text))
    assert analysis.world.world in WORLDS
    assert {hint.failure_class for hint in analysis.classes} <= set(FAILURE_CLASSES)
    assert len(analysis.questions) <= QUESTIONS_MAX
    CaseAnalysis.model_validate(analysis.model_dump())


def test_the_scripted_analyst_is_the_table_labelled_scripted_and_goes_through_the_same_checks():
    expected = keyword_analysis(clean(HOSPITAL))
    reply, model = ask(
        ScriptedLLM(), "Analyst", {"case": clean(HOSPITAL)}, CaseAnalysis, max_repairs=1
    )
    assert model == "scripted" and reply == expected
