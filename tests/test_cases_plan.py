"""What a run proves is computed from the catalog and the analysis, never written by a model."""

import pytest

from tailgate.cases.context import (
    ANSWERS_HEADER,
    DECISION_LIMIT,
    GENERAL_RECALL,
    backed_fit,
    compose_decision,
    nemesis_hint,
    plan_for,
    recall_query,
)
from tailgate.cases.models import (
    CaseAnalysis,
    CaseAnswer,
    CaseContext,
    ClassHint,
    WorldChoice,
)
from tailgate.verifier.catalog import LESSONS, catalog


def analysis(world, fit, *classes):
    return CaseAnalysis(
        restatement="A case.",
        world=WorldChoice(world=world, reason="Because.", fit=fit),
        classes=[
            ClassHint(failure_class=name, reason="Because.", confidence=confidence)
            for name, confidence in classes
        ],
    )


def context(world, fit, *classes, answers=()):
    given = analysis(world, fit, *classes)
    return CaseContext(
        analysis_id="a" * 32,
        source="model",
        model="m",
        restatement=given.restatement,
        classes=given.classes,
        unknowns=[],
        cannot_test=[],
        plan=plan_for(given),
        answers=list(answers),
    )


@pytest.mark.parametrize(
    "claimed,covered,wanted,fit,mentions",
    [
        ("strong", 3, 3, "strong", ""),
        ("strong", 2, 3, "partial", "2 of 3 failure classes named for this case have a test"),
        ("strong", 1, 3, "weak", "1 of 3 failure classes named for this case has a test"),
        ("strong", 0, 2, "weak", "0 of 2 failure classes named for this case have a test"),
        ("strong", 0, 0, "weak", "no failure class named for this case has a test"),
        ("partial", 1, 2, "partial", ""),
        ("weak", 3, 3, "weak", ""),
    ],
)
def test_a_fit_is_never_higher_than_the_catalog_can_back(claimed, covered, wanted, fit, mentions):
    backed, note = backed_fit(claimed, covered, wanted)
    assert backed == fit
    assert (mentions in note) if mentions else note == ""
    if mentions:
        assert f"called the fit {claimed}" in note and f"so it is {fit}" in note


def test_the_tests_that_will_run_are_the_catalog_tests_of_the_named_classes_strongest_first():
    plan = plan_for(
        analysis(
            "ticketing",
            "strong",
            ("race", "low"),
            ("concurrent-allocation", "high"),
            ("duplicate-event", "medium"),
        )
    )
    assert [test.id for test in plan.tests] == [
        "TK-DUP-ALLOCATION",
        "TK-REPEATED-CALLBACK",
        "TK-CANCEL-BOOK-RACE",
    ]
    assert all(test.description for test in plan.tests)
    assert plan.covers == ["race", "concurrent-allocation", "duplicate-event"]
    assert plan.fit == "strong" and not plan.closest_only


def test_a_class_with_no_test_in_the_world_is_listed_as_not_testable_there():
    plan = plan_for(
        analysis("ecommerce", "strong", ("capacity-overload", "high"), ("race", "medium"))
    )
    assert [test.id for test in plan.tests] == ["EC-LOAD-TIMEOUT"]
    assert plan.untestable == ["race"] and plan.covers == ["capacity-overload"]
    assert plan.fit == "partial" and "called the fit strong" in plan.fit_note
    assert plan.analyst_fit == "strong"


def test_when_no_named_class_has_a_test_the_whole_world_runs_as_the_closest_simulator():
    plan = plan_for(analysis("devops", "partial", ("capacity-overload", "high")))
    assert plan.closest_only and plan.fit == "weak"
    assert {test.id for test in plan.tests} == {spec.id for spec in catalog("devops")}


def test_no_answers_leave_the_case_as_written():
    text = "x" * DECISION_LIMIT
    assert compose_decision(text, []) == text


def test_answers_follow_the_case_as_question_answer_lines():
    answers = [
        CaseAnswer(question="How busy is the peak?", answer="About 5 times"),
        CaseAnswer(question="Can a payment repeat?", answer="Yes, retries happen"),
    ]
    assert compose_decision("A shop with a checkout.", answers) == (
        "A shop with a checkout.\n\n"
        f"{ANSWERS_HEADER}\n"
        "How busy is the peak?: About 5 times\n"
        "Can a payment repeat?: Yes, retries happen"
    )


def test_a_long_case_is_cut_at_a_word_to_keep_the_answers_inside_the_decision_limit():
    answers = [CaseAnswer(question="q" * 160, answer="a" * 160) for _ in range(5)]
    composed = compose_decision("word " * 1000, answers)
    assert len(composed) <= DECISION_LIMIT
    assert composed.count("a" * 160) == 5, "no answer is ever dropped"
    head = composed.split("\n\n")[0]
    assert head.endswith("…") and not head[:-1].endswith(" ")


def test_hindsight_is_asked_in_the_words_of_the_lessons_never_in_the_visitors():
    case = context(
        "ticketing",
        "strong",
        ("concurrent-allocation", "high"),
        answers=[CaseAnswer(question="Q?", answer="CANARY-ANSWER")],
    )
    query = recall_query(case)
    assert query == LESSONS["concurrent-allocation"]
    assert "CANARY" not in query and case.restatement not in query
    assert recall_query(context("ticketing", "weak")) == GENERAL_RECALL


def test_the_nemesis_is_told_which_classes_the_analysis_read_strongest_first_as_hypotheses():
    hint = nemesis_hint(
        context(
            "ticketing",
            "strong",
            ("race", "low"),
            ("concurrent-allocation", "high"),
            ("capacity-overload", "high"),
        )
    )
    assert "concurrent-allocation (high), race (low)" in hint
    assert "capacity-overload" not in hint, "a class with no test here is not a hint"
    assert "hypotheses" in hint
    assert "closest world" in nemesis_hint(context("devops", "weak", ("capacity-overload", "low")))
