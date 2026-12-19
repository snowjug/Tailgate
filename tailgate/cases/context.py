"""From an analysis to what a run proves: the plan, the decision text and the hints for the Nemesis.

Nothing here is written by a model. The plan is computed from the catalog and from which failure
classes the analysis named, and the fit the analyst claimed is lowered to what the catalog can back.
"""

from tailgate.cases.models import (
    CONFIDENCE_RANK,
    FIT_RANK,
    CaseAnalysis,
    CaseAnswer,
    CaseContext,
    CasePlan,
    PlannedTest,
)
from tailgate.verifier.catalog import LESSONS, catalog

DECISION_LIMIT = 4000
ANSWERS_HEADER = "Answers to the analyst's questions:"
GENERAL_RECALL = "Verified failures, countermeasures, and transferable lessons."


def backed_fit(claimed: str, covered: int, wanted: int) -> tuple[str, str]:
    """The fit the catalog can back: strong only when every named class has a test in the world,
    partial when at least half do, weak otherwise. A fit the analyst claimed above that is lowered,
    with the reason; a more cautious claim stands."""
    if wanted == 0:
        allowed = "weak"
    elif covered == wanted:
        allowed = "strong"
    elif covered * 2 >= wanted:
        allowed = "partial"
    else:
        allowed = "weak"
    if FIT_RANK[claimed] <= FIT_RANK[allowed]:
        return claimed, ""
    named = "no failure class" if wanted == 0 else f"{covered} of {wanted} failure classes"
    verb = "has" if covered == 1 or wanted == 0 else "have"
    return allowed, (
        f"The analyst called the fit {claimed}, but {named} named for this case {verb} a test "
        f"in this world, so it is {allowed}."
    )


def plan_for(analysis: CaseAnalysis) -> CasePlan:
    world = analysis.world.world
    entries = catalog(world)
    available = {entry.failure_class for entry in entries}
    strength = {hint.failure_class: CONFIDENCE_RANK[hint.confidence] for hint in analysis.classes}
    wanted = list(strength)
    covers = [name for name in wanted if name in available]
    untestable = [name for name in wanted if name not in available]
    matched = sorted(
        (entry for entry in entries if entry.failure_class in covers),
        key=lambda entry: -strength[entry.failure_class],
    )
    closest_only = not matched
    fit, note = backed_fit(analysis.world.fit, len(covers), len(wanted))
    return CasePlan(
        world=world,
        world_reason=analysis.world.reason,
        fit=fit,  # type: ignore[arg-type]
        analyst_fit=analysis.world.fit,
        fit_note=note,
        tests=[
            PlannedTest(
                id=entry.id, failure_class=entry.failure_class, description=entry.description
            )
            for entry in (entries if closest_only else matched)
        ],
        covers=covers,  # type: ignore[arg-type]
        untestable=untestable,  # type: ignore[arg-type]
        closest_only=closest_only,
    )


def compose_decision(text: str, answers: list[CaseAnswer]) -> str:
    """The decision the planning agents read: the case, then the answers as 'question: answer'
    lines. The whole stays within the decision's 4,000 characters; when it would not, the case is
    cut at a word (with an ellipsis) and the answers are kept."""
    if not answers:
        return text
    block = f"\n\n{ANSWERS_HEADER}\n" + "\n".join(
        f"{given.question}: {given.answer}" for given in answers
    )
    room = DECISION_LIMIT - len(block)
    if len(text) <= room:
        return text + block
    cut = text[: room - 1].rsplit(" ", 1)[0] or text[: room - 1]
    return f"{cut.rstrip(' ,;:.')}…{block}"


def recall_query(case: CaseContext) -> str:
    """What Hindsight is asked for a custom case: the authored lesson of each failure class the
    analysis named. It is built from the closed sets, so no word the visitor wrote is sent to it."""
    lessons = [LESSONS[hint.failure_class] for hint in case.classes]
    return " ".join(lessons) or GENERAL_RECALL


def nemesis_hint(case: CaseContext) -> str:
    """Extra guidance for the Nemesis on the custom path, and only there: the classes the analysis
    named for this world, strongest first, as hypotheses."""
    strength = {hint.failure_class: hint for hint in case.classes}
    named = sorted(
        (name for name in case.plan.covers),
        key=lambda name: -CONFIDENCE_RANK[strength[name].confidence],
    )
    if case.plan.closest_only or not named:
        return (
            "This is a visitor's own case, mapped to the closest world. None of the failure "
            "classes it was read as has a test here, so choose the tests most likely to break "
            "the plan."
        )
    listing = ", ".join(f"{name} ({strength[name].confidence})" for name in named)
    return (
        "This is a visitor's own case. An analyst read it as most likely involving these failure "
        f"classes, strongest first (hypotheses, not results): {listing}. Choose tests of those "
        "classes."
    )
