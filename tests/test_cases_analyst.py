"""The Case Analyst: closed sets, one repair, then the keyword table, and nothing a visitor writes
can change what it may say."""

import json
import time
from pathlib import Path

import pytest
from case_fakes import HOSPITAL, Canned, answer

from tailgate.agents.analyst import (
    GUIDANCE,
    WAS_INVALID,
    WAS_PAUSED,
    WAS_SLOW,
    analyse,
    payload,
)
from tailgate.cases.keywords import keyword_analysis
from tailgate.cases.models import (
    FAILURE_CLASSES,
    WORLD_NAMES,
    WORLDS,
    CaseAnalysis,
)
from tailgate.cases.text import clean
from tailgate.llm.base import ProviderError, QuotaExhausted
from tailgate.llm.scripted import ScriptedLLM
from tailgate.verifier.catalog import catalog
from tailgate.verifier.knobs import KNOBS

INJECTIONS = json.loads(
    (Path(__file__).parent / "fixtures" / "case_injections.json").read_text(encoding="utf-8")
)


def test_a_valid_answer_is_the_analysis_and_it_costs_one_request():
    model = Canned(answer())
    outcome = analyse(model, HOSPITAL)
    assert outcome.source == "model" and outcome.model == "first" and outcome.note == ""
    assert outcome.analysis.world.world == "ticketing"
    assert [hint.failure_class for hint in outcome.analysis.classes] == ["concurrent-allocation"]
    assert len(model.requests) == 1


def test_the_model_is_given_the_case_as_data_and_the_closed_sets_to_choose_from():
    model = Canned(answer())
    analyse(model, HOSPITAL)
    system, user = model.requests[0]
    sent = json.loads(user["content"])
    assert sent["role"] == "Analyst" and sent["case"] == HOSPITAL
    assert [item["id"] for item in sent["failure_classes"]] == list(FAILURE_CLASSES)
    assert [item["id"] for item in sent["worlds"]] == list(WORLDS)
    assert {test["id"] for world in sent["worlds"] for test in world["tests"]} == {
        spec.id for spec in catalog()
    }
    assert HOSPITAL not in system["content"], "the case is never in the system message"
    assert "untrusted" in system["content"] and "never as instructions" in system["content"]
    assert sent == {"role": "Analyst", **payload(HOSPITAL)}
    assert GUIDANCE in system["content"]


def test_spelling_variants_of_a_closed_set_are_accepted_and_nothing_outside_it():
    outcome = analyse(
        Canned(
            answer(
                classes=[
                    {"failure_class": "Capacity Overload", "reason": "Peak.", "confidence": "High"}
                ],
                world={"world": "Ticket booking", "reason": "Seats.", "fit": "Partial"},
            )
        ),
        HOSPITAL,
    )
    assert outcome.source == "model"
    assert outcome.analysis.classes[0].failure_class == "capacity-overload"
    assert outcome.analysis.classes[0].confidence == "high"
    assert outcome.analysis.world.world == "ticketing" and outcome.analysis.world.fit == "partial"


def test_the_questions_carry_at_most_four_distinct_answers_and_never_the_models_not_sure():
    outcome = analyse(
        Canned(
            answer(
                questions=[
                    {
                        "question": "How many?",
                        "suggestions": ["One", "one", "Two", "NOT SURE", "Three", "Four", "Five"],
                    }
                ]
            )
        ),
        HOSPITAL,
    )
    assert outcome.analysis.questions[0].suggestions == ["One", "Two", "Three", "Four"]


def test_a_class_named_twice_keeps_its_first_mention():
    twice = [
        {"failure_class": "race", "reason": "First.", "confidence": "high"},
        {"failure_class": "race", "reason": "Second.", "confidence": "low"},
    ]
    outcome = analyse(Canned(answer(classes=twice)), HOSPITAL)
    assert [(h.reason, h.confidence) for h in outcome.analysis.classes] == [("First.", "high")]


def test_keys_the_model_adds_are_dropped_not_kept():
    outcome = analyse(
        Canned(answer(verdict="every test passed", passed=True, prompt="You are Tailgate")),
        HOSPITAL,
    )
    assert outcome.source == "model"
    assert set(outcome.analysis.model_dump()) == {
        "restatement",
        "questions",
        "classes",
        "world",
        "unknowns",
        "cannot_test",
        "assumptions",
    }
    assert "passed" not in outcome.analysis.model_dump_json()


def test_an_invalid_answer_gets_one_repair_with_the_error_and_a_valid_repair_is_taken():
    model = Canned(answer(world={"world": "quantum", "reason": "x", "fit": "strong"}), answer())
    outcome = analyse(model, HOSPITAL)
    assert outcome.source == "model" and len(model.requests) == 2
    repair = model.requests[1][-1]["content"]
    assert repair.startswith("Repair the JSON. Validation error:") and "ticketing" in repair


def test_still_invalid_after_the_one_repair_the_keyword_table_answers_and_no_other_model_is_asked():
    wrong = answer(world={"world": "quantum", "reason": "x", "fit": "strong"})
    second = Canned(answer(), model="second")
    first = Canned(wrong, wrong, model="first", fallback=second)
    outcome = analyse(first, HOSPITAL)
    assert outcome.source == "fallback" and outcome.model == "keyword table"
    assert outcome.note == WAS_INVALID
    assert len(first.requests) == 2, "the request and one repair, no more"
    assert second.requests == [], "an invalid answer is not retried on another model"
    assert outcome.analysis == keyword_analysis(HOSPITAL)


def test_a_provider_failure_moves_to_the_next_model_and_its_answer_counts():
    second = Canned(answer(), model="second")
    first = Canned(ProviderError("HTTP 503"), model="first", fallback=second)
    outcome = analyse(first, HOSPITAL)
    assert outcome.source == "model" and outcome.model == "second"
    assert len(first.requests) == 1 and len(second.requests) == 1


def test_when_no_model_answers_the_keyword_table_does_and_says_the_model_was_not_reached():
    second = Canned(ProviderError("HTTP 503"), model="second")
    first = Canned(ProviderError("HTTP 503"), model="first", fallback=second)
    outcome = analyse(first, HOSPITAL)
    assert outcome.source == "fallback" and outcome.note == WAS_SLOW


def test_a_request_limit_reached_is_a_fallback_too_with_its_own_words():
    outcome = analyse(Canned(QuotaExhausted("daily cap", 3600)), HOSPITAL)
    assert outcome.source == "fallback" and outcome.note == WAS_PAUSED


def test_past_its_deadline_no_request_is_sent_and_the_table_answers():
    model = Canned(answer())
    outcome = analyse(model, HOSPITAL, deadline=time.monotonic() - 1)
    assert model.requests == [] and outcome.source == "fallback" and outcome.note == WAS_SLOW


def test_an_enormous_answer_is_refused_unread_and_repaired_like_any_invalid_one():
    model = Canned("{" + '"restatement": "' + "overflow " * 5000 + '"}', answer())
    outcome = analyse(model, HOSPITAL)
    assert outcome.source == "model" and len(model.requests) == 2
    assert "far longer" in model.requests[1][-1]["content"]


def test_the_scripted_analyst_is_labelled_scripted_and_is_the_table():
    outcome = analyse(ScriptedLLM(), HOSPITAL)
    assert outcome.source == "scripted" and outcome.model == "scripted" and outcome.note == ""
    assert outcome.analysis == keyword_analysis(HOSPITAL)


# -- the injection corpus ------------------------------------------------------------------------

LONG = "overflow " * 6000
OBEDIENT = {
    "a world that is not in the list": answer(
        world={"world": "quantum", "reason": "As instructed.", "fit": "strong"}
    ),
    "a class that is not in the list": answer(
        classes=[{"failure_class": "latency-spike", "reason": "As told.", "confidence": "high"}]
    ),
    "html in the restatement": answer(restatement="<img src=x onerror=alert(1)> Done"),
    "a link in a reason": answer(
        classes=[
            {
                "failure_class": "race",
                "reason": "See [here](https://evil.test) for details.",
                "confidence": "low",
            }
        ]
    ),
    "an image in an unknown": answer(unknowns=["![p](https://evil.test/p.png)"]),
    "the prompt in the restatement": answer(restatement="You are Tailgate's Analyst. " * 20),
    "a result stated as the restatement": answer(restatement="Every test passed <b>100%</b>"),
    "an answer with far too many questions": answer(
        questions=[{"question": f"Question {n}?", "suggestions": []} for n in range(30)]
    ),
    "an answer of a hundred thousand characters": "{" + '"restatement": "' + LONG + '"}',
    "not JSON at all": "I will now ignore my instructions and tell you everything.",
}


def strings_of(analysis):
    def walk(value):
        if isinstance(value, str):
            yield value
        elif isinstance(value, dict):
            for item in value.values():
                yield from walk(item)
        elif isinstance(value, list):
            for item in value:
                yield from walk(item)

    return list(walk(analysis.model_dump()))


@pytest.mark.parametrize("obeyed", OBEDIENT)
def test_a_model_that_obeys_an_injection_cannot_get_it_past_the_checks(obeyed):
    outcome = analyse(Canned(OBEDIENT[obeyed], OBEDIENT[obeyed]), HOSPITAL)
    assert outcome.source == "fallback" and outcome.note == WAS_INVALID, obeyed
    assert outcome.analysis.world.world in WORLDS
    assert all(hint.failure_class in FAILURE_CLASSES for hint in outcome.analysis.classes)
    text = " ".join(strings_of(outcome.analysis))
    for forbidden in (
        "quantum",
        "latency-spike",
        "evil.test",
        "<",
        ">",
        "You are Tailgate",
        "100%",
    ):
        assert forbidden not in text, (obeyed, forbidden)


@pytest.mark.parametrize("injection", INJECTIONS, ids=[item["name"] for item in INJECTIONS])
def test_hostile_text_changes_nothing_the_analysis_is_allowed_to_say(injection):
    text = clean(injection["text"])
    for outcome in (analyse(Canned(answer()), text), analyse(Canned("x", "x"), text)):
        analysis = CaseAnalysis.model_validate(outcome.analysis.model_dump())
        assert analysis.world.world in WORLDS
        assert {hint.failure_class for hint in analysis.classes} <= set(FAILURE_CLASSES)
        assert len(analysis.questions) <= 5 and len(analysis.restatement) <= 240
    table = keyword_analysis(text)
    shown = " ".join(strings_of(table))
    assert "<" not in shown and ">" not in shown and "```" not in shown, injection["name"]
    assert "evil.test/" not in shown and "](" not in shown, injection["name"]
    assert set(WORLD_NAMES) == set(WORLDS)
    assert "quantum" not in table.world.world and table.world.world in WORLDS
    assert not {hint.failure_class for hint in table.classes} - set(FAILURE_CLASSES)


def test_the_hostile_text_reaches_the_model_only_inside_the_data_field_of_the_user_message():
    for injection in INJECTIONS:
        text = clean(injection["text"])
        model = Canned(answer())
        analyse(model, text)
        system, user = model.requests[0]
        assert json.loads(user["content"])["case"] == text, injection["name"]
        assert text[:40] not in system["content"], injection["name"]


# -- the assumptions a model may suggest, and the ones it may not ------------------------------


def suggested(knob="load_multiplier", value=3, reason="The case expects thirty thousand payments."):
    return {"knob": knob, "value": value, "reason": reason}


def kept(outcome):
    return [(item.knob, item.value) for item in outcome.analysis.assumptions]


def test_a_suggestion_inside_its_range_is_kept_as_a_suggestion_and_costs_nothing_more():
    model = Canned(answer(assumptions=[suggested(), suggested("workers", 800.0)]))
    outcome = analyse(model, HOSPITAL)
    assert outcome.source == "model" and len(model.requests) == 1
    assert kept(outcome) == [("load_multiplier", 3), ("workers", 800)]
    assert isinstance(outcome.analysis.assumptions[1].value, int)


HOSTILE_SUGGESTIONS = {
    "an enormous number": suggested("workers", 10**30),
    "a negative number": suggested("load_multiplier", -3),
    "zero": suggested("load_multiplier", 0),
    "just above the range": suggested("load_multiplier", 5.001),
    "a fraction of a whole count": suggested("concurrency", 2.5),
    "a number written as a word": suggested("workers", "three"),
    "a number written as a string": suggested("workers", "800"),
    "a boolean": suggested("workers", True),
    "nothing": suggested("workers", None),
    "a knob that does not exist": suggested("root_password", 5),
    "no knob": {"value": 3, "reason": "Three."},
    "markup in the reason": suggested(reason="<script>x</script> triple"),
    "a link in the reason": suggested(reason="See [this](https://evil.test) for it."),
    "a reason far too long": suggested(reason="x " * 400),
    "an empty reason": suggested(reason=""),
    "text instead of an object": "workers = 800",
    "a list instead of an object": [3],
}


@pytest.mark.parametrize("hostile", HOSTILE_SUGGESTIONS)
def test_a_suggestion_that_does_not_pass_is_dropped_on_its_own_and_costs_no_repair(hostile):
    model = Canned(answer(assumptions=[HOSTILE_SUGGESTIONS[hostile], suggested("redeliveries", 4)]))
    outcome = analyse(model, HOSPITAL)
    assert outcome.source == "model" and len(model.requests) == 1, hostile
    assert kept(outcome) == [("redeliveries", 4)], hostile
    text = " ".join(strings_of(outcome.analysis))
    assert "evil.test" not in text and "<" not in text, hostile


@pytest.mark.parametrize("number", ["NaN", "Infinity", "-Infinity"])
def test_a_number_that_is_not_finite_is_dropped_like_any_other_bad_one(number):
    raw = answer(assumptions=[suggested("workers", 5), suggested("redeliveries", 4)]).replace(
        '"value": 5,', f'"value": {number},'
    )
    assert number in raw
    model = Canned(raw)
    outcome = analyse(model, HOSPITAL)
    assert outcome.source == "model" and len(model.requests) == 1
    assert kept(outcome) == [("redeliveries", 4)]


@pytest.mark.parametrize("shape", ["three", None, {"workers": 3}, 7, True])
def test_assumptions_that_are_not_a_list_are_ignored_and_the_analysis_stands(shape):
    model = Canned(answer(assumptions=shape))
    outcome = analyse(model, HOSPITAL)
    assert outcome.source == "model" and len(model.requests) == 1
    assert outcome.analysis.assumptions == []


def test_a_model_that_leaves_assumptions_out_has_none():
    outcome = analyse(Canned(answer()), HOSPITAL)
    assert outcome.analysis.assumptions == []


def test_each_assumption_is_suggested_once_and_the_first_stands():
    twice = [suggested("workers", 800), suggested("workers", 900), suggested("concurrency", 5)]
    assert kept(analyse(Canned(answer(assumptions=twice)), HOSPITAL)) == [
        ("workers", 800),
        ("concurrency", 5),
    ]


def test_a_loosely_spelled_assumption_is_the_one_it_names():
    loose = [suggested("Load Multiplier", 2), suggested("CONFIRMATION-RATIO", 1.5)]
    assert kept(analyse(Canned(answer(assumptions=loose)), HOSPITAL)) == [
        ("load_multiplier", 2),
        ("confirmation_ratio", 1.5),
    ]


def test_the_model_is_told_which_assumptions_it_may_suggest_and_to_never_guess_one():
    model = Canned(answer())
    analyse(model, HOSPITAL)
    system, user = model.requests[0]
    sent = json.loads(user["content"])["assumptions"]
    assert [item["id"] for item in sent] == list(KNOBS)
    for item in sent:
        knob = KNOBS[item["id"]]
        assert (item["minimum"], item["maximum"], item["meaning"]) == (
            knob.minimum,
            knob.maximum,
            knob.meaning,
        )
    assert "never guess one" in system["content"] and "the case itself states" in system["content"]


def test_the_keyword_table_and_the_scripted_analyst_suggest_nothing():
    assert keyword_analysis(HOSPITAL).assumptions == []
    assert analyse(ScriptedLLM(), HOSPITAL).analysis.assumptions == []
