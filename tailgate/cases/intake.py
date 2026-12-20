"""The two requests of a visitor's own case, and what the server builds from them.

`analyze` takes the text and returns an analysis, stored for an hour. A run then names that analysis
and nothing else about the case but the answers given to its questions and the assumptions the
visitor chose, so the world, the failure classes and the tests it attacks are always what the
analysis (and the catalog) say, and every number the Verifier runs with has passed its range.
"""

from pydantic import BaseModel, Field

from tailgate.agents.analyst import Outcome
from tailgate.cases.context import plan_for
from tailgate.cases.models import (
    ANSWER_LIMIT,
    NOT_SURE,
    QUESTIONS_MAX,
    AnalysisView,
    AskedQuestion,
    AssumptionView,
    CaseAnalysis,
    CaseAnswer,
    CaseAssumption,
    CaseContext,
    CasePlan,
    Question,
    squash,
)
from tailgate.cases.store import StoredAnalysis, iso
from tailgate.cases.text import CASE_MAX, clean
from tailgate.llm.providers import Provider
from tailgate.models import Decision
from tailgate.verifier.knobs import KNOBS, KnobError, applicable, checked, knobs_for

# More than the text may hold, so that control and hidden characters do not count against it.
RAW_TEXT_LIMIT = 2 * CASE_MAX
GONE = (
    "That analysis is no longer available: an analysis lasts an hour and belongs to the visit "
    "that asked for it. Analyze the case again."
)


class CaseText(BaseModel):
    text: str = Field(min_length=1, max_length=RAW_TEXT_LIMIT)
    provider: Provider = "scripted"


class AnswerIn(BaseModel):
    id: str = Field(pattern=r"^q[1-5]$")
    answer: str = Field(max_length=2 * ANSWER_LIMIT)


class CaseStart(BaseModel):
    answers: list[AnswerIn] = Field(default_factory=list, max_length=QUESTIONS_MAX)
    # A single run reads it; a pair is always one of each.
    memory: bool = False
    # Assumption id -> value. Anything that is not a number inside its range is refused (see
    # `assumptions_for`), so the type is left open here and the check says why.
    assumptions: dict[str, object] = Field(default_factory=dict, max_length=len(KNOBS))


def asked(questions: list[Question]) -> list[AskedQuestion]:
    """The analyst's questions as the visitor sees them: numbered, with 'Not sure' always last."""
    return [
        AskedQuestion(
            id=f"q{number}",
            question=question.question,
            suggestions=[*question.suggestions, NOT_SURE],
        )
        for number, question in enumerate(questions, 1)
    ]


def assumption_views(analysis: CaseAnalysis, plan: CasePlan) -> list[AssumptionView]:
    """The assumptions a visitor may change for this plan, from the registry: the knobs of the
    tests that will run, each with the analyst's suggestion when it made one that applies."""
    test_ids = [test.id for test in plan.tests]
    proposed = {item.knob: item for item in analysis.assumptions}
    views: list[AssumptionView] = []
    for knob in knobs_for(test_ids):
        suggestion = proposed.get(knob.id)
        views.append(
            AssumptionView(
                knob=knob.id,
                label=knob.label,
                meaning=knob.meaning,
                default=knob.default,
                default_words=knob.default_words,
                minimum=knob.minimum,
                maximum=knob.maximum,
                integer=knob.integer,
                applies_to=applicable(knob, test_ids),
                suggested=suggestion.value if suggestion else None,
                reason=suggestion.reason if suggestion else "",
            )
        )
    return views


def view_of(
    outcome: Outcome, *, analysis_id: str, expires_at: float, provider: Provider, requests: int
) -> AnalysisView:
    analysis = outcome.analysis
    plan = plan_for(analysis)
    return AnalysisView(
        id=analysis_id,
        expires_at=iso(expires_at),
        provider=provider,
        source=outcome.source,
        model=outcome.model,
        note=outcome.note,
        requests=requests,
        restatement=analysis.restatement,
        questions=asked(analysis.questions),
        classes=analysis.classes,
        unknowns=analysis.unknowns,
        cannot_test=analysis.cannot_test,
        plan=plan,
        assumptions=assumption_views(analysis, plan),
    )


def answers_for(view: AnalysisView, given: list[AnswerIn]) -> list[CaseAnswer]:
    """The answers that count: each to one of this analysis's questions, once, on one line, and
    not 'Not sure' (an unanswered question). A `ValueError` says what is wrong, never what was
    sent."""
    questions = {question.id: question.question for question in view.questions}
    answers: list[CaseAnswer] = []
    seen: set[str] = set()
    for item in given:
        if item.id not in questions:
            raise ValueError("An answer names a question this analysis did not ask.")
        if item.id in seen:
            raise ValueError("A question is answered once.")
        seen.add(item.id)
        text = " ".join(clean(item.answer).split())
        if len(text) > ANSWER_LIMIT:
            raise ValueError(f"An answer is at most {ANSWER_LIMIT} characters.")
        if text and squash(text) != squash(NOT_SURE):
            answers.append(CaseAnswer(question=questions[item.id], answer=text))
    return answers


def assumptions_for(view: AnalysisView, given: dict[str, object]) -> list[CaseAssumption]:
    """The assumptions a run starts with: each one this analysis offers, once, a number inside its
    range. A `KnobError` says what is wrong, never what was sent. A value equal to the one the
    analyst suggested is the suggestion; any other is the visitor's own."""
    offered = {item.knob: item for item in view.assumptions}
    chosen: list[CaseAssumption] = []
    for name, raw in given.items():
        entry = offered.get(name)
        if entry is None:
            raise KnobError("An assumption names something this case's tests do not use.")
        knob = KNOBS[name]
        value = checked(knob, raw)
        suggested = entry.suggested is not None and value == entry.suggested
        try:
            chosen.append(
                CaseAssumption(
                    knob=name,
                    label=knob.label,
                    value=value,
                    phrase=knob.say(value),
                    source="suggested" if suggested else "visitor",
                )
            )
        except Exception:
            # Whatever went wrong, the words are fixed: a value that was sent is never repeated.
            raise KnobError("An assumption could not be read.") from None
    return sorted(chosen, key=lambda item: list(KNOBS).index(item.knob))


def context_of(
    view: AnalysisView, answers: list[CaseAnswer], assumptions: list[CaseAssumption] | None = None
) -> CaseContext:
    return CaseContext(
        analysis_id=view.id,
        source=view.source,
        model=view.model,
        restatement=view.restatement,
        classes=view.classes,
        unknowns=view.unknowns,
        cannot_test=view.cannot_test,
        plan=view.plan,
        answers=answers,
        assumptions=assumptions or [],
    )


def decision_for(stored: StoredAnalysis, decision_text: str, *, memory: bool) -> Decision:
    """The decision of a custom run: the closest world's, the analysis's provider (the page chose
    the agents once, before the analysis), and no Swarm narration for a real model, which costs
    a request per failure (as on the Home)."""
    view = stored.view
    extra: dict[str, object] = {} if view.provider == "scripted" else {"swarm": False}
    return Decision(
        decision=decision_text,
        domain=view.plan.world,
        memory=memory,
        provider=view.provider,
        **extra,
    )
