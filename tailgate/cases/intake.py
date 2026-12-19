"""The two requests of a visitor's own case, and what the server builds from them.

`analyze` takes the text and returns an analysis, stored for an hour. A run then names that analysis
and nothing else about the case but the answers given to its questions, so the world, the failure
classes and the tests it attacks are always what the analysis (and the catalog) say.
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
    CaseAnswer,
    CaseContext,
    Question,
    squash,
)
from tailgate.cases.store import StoredAnalysis, iso
from tailgate.cases.text import CASE_MAX, clean
from tailgate.llm.providers import Provider
from tailgate.models import Decision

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


def view_of(
    outcome: Outcome, *, analysis_id: str, expires_at: float, provider: Provider, requests: int
) -> AnalysisView:
    analysis = outcome.analysis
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
        plan=plan_for(analysis),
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


def context_of(view: AnalysisView, answers: list[CaseAnswer]) -> CaseContext:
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
