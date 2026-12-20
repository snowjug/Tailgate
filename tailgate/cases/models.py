"""The closed sets of a case analysis, and the analysis itself, validated.

Everything the analyst model can say is one of: a failure class of the catalog, a world of the
catalog, a confidence or a fit from a short list, or a line of plain words within a stated length.
Nothing else reaches a run: whatever else the model returns (a verdict, a new world, markup, a very
long answer) is dropped or refused here, and the model is asked once more before the keyword table
answers instead.
"""

from collections.abc import Callable
from typing import Annotated, Any, Literal, get_args

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StrictFloat,
    StrictInt,
    ValidationError,
    field_validator,
    model_validator,
)

from tailgate.cases.text import plain
from tailgate.llm.providers import Provider
from tailgate.verifier.catalog import Domain
from tailgate.verifier.knobs import KNOBS, KnobValue, checked

FailureClass = Literal[
    "capacity-overload",
    "async-payment-after-reservation-expiry",
    "duplicate-event",
    "concurrent-allocation",
    "payment-without-resource",
    "race",
]
Confidence = Literal["low", "medium", "high"]
Fit = Literal["strong", "partial", "weak"]
AnalysisSource = Literal["model", "fallback", "scripted"]

FAILURE_CLASSES: tuple[str, ...] = get_args(FailureClass)
WORLDS: tuple[str, ...] = get_args(Domain)
CONFIDENCES: tuple[str, ...] = get_args(Confidence)
FITS: tuple[str, ...] = get_args(Fit)
KNOB_IDS: tuple[str, ...] = tuple(KNOBS)
FIT_RANK = {"weak": 0, "partial": 1, "strong": 2}
CONFIDENCE_RANK = {"low": 0, "medium": 1, "high": 2}

# The words of each closed set, for the analyst's prompt and for the page.
CLASS_MEANINGS: dict[str, str] = {
    "capacity-overload": (
        "More demand arrives at once than the system can serve, so requests time out and "
        "retries pile on."
    ),
    "async-payment-after-reservation-expiry": (
        "A payment confirms after the hold on the resource has expired and the resource went to "
        "someone else."
    ),
    "duplicate-event": (
        "The same message, callback or request arrives more than once and its effect is applied "
        "each time."
    ),
    "concurrent-allocation": (
        "Several actors claim one resource at the same moment and more than one of them wins."
    ),
    "payment-without-resource": (
        "Money moves but the thing paid for is not delivered or recorded, and nothing makes "
        "it right."
    ),
    "race": (
        "Cancellations, bookings and confirmations interleave in an order nobody planned, and "
        "state is lost or contradicts itself."
    ),
}
WORLD_NAMES: dict[str, str] = {
    "ecommerce": "E-commerce",
    "ticketing": "Ticket booking",
    "devops": "DevOps",
    "banking": "Banking",
    "logistics": "Logistics",
}
NOT_SURE = "Not sure"

QUESTIONS_MAX = 5
SUGGESTIONS_MAX = 4
CLASSES_MAX = len(FAILURE_CLASSES)
LISTED_MAX = 5
RESTATEMENT_LIMIT = 240
REASON_LIMIT = 200
STATEMENT_LIMIT = 160
CHIP_LIMIT = 40
ANSWER_LIMIT = 160


def _strip(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


def _within(limit: int) -> Callable[[str], str]:
    def check(value: str) -> str:
        return plain(value, limit)

    return check


# A field of plain words on one line, at most so many characters (the schema says so too).
Restatement = Annotated[
    str,
    BeforeValidator(_strip),
    Field(min_length=1, max_length=RESTATEMENT_LIMIT),
    AfterValidator(_within(RESTATEMENT_LIMIT)),
]
Reason = Annotated[
    str,
    BeforeValidator(_strip),
    Field(min_length=1, max_length=REASON_LIMIT),
    AfterValidator(_within(REASON_LIMIT)),
]
Statement = Annotated[
    str,
    BeforeValidator(_strip),
    Field(min_length=1, max_length=STATEMENT_LIMIT),
    AfterValidator(_within(STATEMENT_LIMIT)),
]
Chip = Annotated[
    str,
    BeforeValidator(_strip),
    Field(min_length=1, max_length=CHIP_LIMIT),
    AfterValidator(_within(CHIP_LIMIT)),
]


def squash(text: str) -> str:
    return "".join(char for char in text.casefold() if char.isalnum())


def closed(options: tuple[str, ...], names: dict[str, str] | None = None) -> Callable[[Any], Any]:
    """Map a spelling variant ('High', 'capacity_overload', 'Ticket booking') to the one member of
    the set it names; anything else is left for the closed-set check to refuse."""
    known = {squash(option): option for option in options}
    known.update({squash(name): option for option, name in (names or {}).items()})

    def clean(value: object) -> object:
        return known.get(squash(value), value) if isinstance(value, str) else value

    return clean


class FromAModel(BaseModel):
    """Validated from what a model wrote about a stranger's case. A rejected answer is reported by
    where it went wrong, never by printing what it said: those words are the visitor's."""

    model_config = ConfigDict(hide_input_in_errors=True)


class Question(FromAModel):
    question: Statement
    suggestions: list[Chip] = Field(default_factory=list, max_length=SUGGESTIONS_MAX)

    @field_validator("suggestions", mode="before")
    @classmethod
    def a_few_distinct_answers(cls, value: object) -> object:
        """Up to four, each once, and never the 'Not sure' every question gets from the server."""
        if not isinstance(value, list):
            return value
        seen: set[str] = {squash(NOT_SURE)}
        kept: list[object] = []
        for item in value:
            key = squash(item) if isinstance(item, str) else None
            if key is not None and key in seen:
                continue
            if key is not None:
                seen.add(key)
            kept.append(item)
        return kept[:SUGGESTIONS_MAX]


class ClassHint(FromAModel):
    failure_class: Annotated[FailureClass, BeforeValidator(closed(FAILURE_CLASSES))]
    reason: Reason
    confidence: Annotated[Confidence, BeforeValidator(closed(CONFIDENCES))]


class WorldChoice(FromAModel):
    world: Annotated[Domain, BeforeValidator(closed(WORLDS, WORLD_NAMES))]
    reason: Reason
    fit: Annotated[Fit, BeforeValidator(closed(FITS))]


class SuggestedAssumption(FromAModel):
    """A value the analyst proposes for one assumption, from a number the case states. It is a
    suggestion: it has to pass the range every value passes before the Verifier uses it, and the
    visitor sees it and may change it."""

    knob: Annotated[str, BeforeValidator(closed(KNOB_IDS))]
    value: StrictInt | StrictFloat
    reason: Reason

    @model_validator(mode="after")
    def within_its_range(self) -> "SuggestedAssumption":
        if self.knob not in KNOBS:
            raise ValueError("The knob is not one of the catalog's assumptions.")
        self.value = checked(KNOBS[self.knob], self.value)
        return self


class CaseAnalysis(FromAModel):
    """What the Case Analyst returns, once validated. Keys it adds beyond these are dropped."""

    restatement: Restatement
    questions: list[Question] = Field(default_factory=list, max_length=QUESTIONS_MAX)
    classes: list[ClassHint] = Field(default_factory=list, max_length=CLASSES_MAX)
    world: WorldChoice
    unknowns: list[Statement] = Field(default_factory=list, max_length=LISTED_MAX)
    cannot_test: list[Statement] = Field(default_factory=list, max_length=LISTED_MAX)
    assumptions: list[SuggestedAssumption] = Field(default_factory=list, max_length=len(KNOBS))

    @field_validator("assumptions", mode="before")
    @classmethod
    def keep_the_valid_ones(cls, value: object) -> object:
        """A suggestion that is not an assumption of the catalog, not a number, or outside its range
        is dropped on its own: it never costs the analysis a repair. Each knob is suggested once."""
        if not isinstance(value, list):
            return []
        first: dict[str, SuggestedAssumption] = {}
        for item in value:
            try:
                suggestion = SuggestedAssumption.model_validate(item)
            except ValidationError:
                continue
            first.setdefault(suggestion.knob, suggestion)
        return list(first.values())

    @field_validator("classes", mode="after")
    @classmethod
    def each_class_once(cls, hints: list[ClassHint]) -> list[ClassHint]:
        """A class named twice keeps its first mention, which a model gives its strongest."""
        first: dict[str, ClassHint] = {}
        for hint in hints:
            first.setdefault(hint.failure_class, hint)
        return list(first.values())


class AskedQuestion(BaseModel):
    """A question as the visitor sees it: numbered by the server, with 'Not sure' always last."""

    id: str = Field(pattern=r"^q[1-5]$")
    question: str
    suggestions: list[str]


class PlannedTest(BaseModel):
    id: str
    failure_class: FailureClass
    description: str


class CasePlan(BaseModel):
    """What the run will prove: computed from the catalog and the analysis, never written by a
    model."""

    world: Domain
    world_reason: str
    fit: Fit
    analyst_fit: Fit
    # Why the fit is lower than the analyst said, or empty.
    fit_note: str = ""
    tests: list[PlannedTest]
    covers: list[FailureClass]
    untestable: list[FailureClass]
    # No candidate class has a test in this world: every test of the world runs (the closest
    # simulator, whatever its fit).
    closest_only: bool = False


class AssumptionView(BaseModel):
    """One assumption the visitor may change before the run, as the card shows it: what it is, the
    simulator's own default, the range the server enforces, which of the plan's tests it changes
    and, when the analyst proposed a value from the case, that value and its reason (the
    analyst's words)."""

    knob: str
    label: str
    meaning: str
    default: KnobValue | None
    default_words: str
    minimum: KnobValue
    maximum: KnobValue
    integer: bool
    applies_to: list[str]
    suggested: KnobValue | None = None
    reason: str = ""


class AnalysisView(BaseModel):
    """A stored analysis as the visitor reads it (the text they wrote stays on the server)."""

    id: str
    expires_at: str
    provider: Provider
    source: AnalysisSource
    model: str
    # Why the keyword table answered instead of a model, or empty.
    note: str = ""
    requests: int = 0
    restatement: str
    questions: list[AskedQuestion]
    classes: list[ClassHint]
    unknowns: list[str]
    cannot_test: list[str]
    plan: CasePlan
    assumptions: list[AssumptionView] = Field(default_factory=list)


class CaseAnswer(BaseModel):
    question: str
    answer: str


class CaseAssumption(BaseModel):
    """A value a run was started with, after the range check: from the analyst's suggestion, kept
    as it was, or the visitor's own. `phrase` is how a result names it ("3x load")."""

    # Whatever fails to validate here is reported by where, never by the value that was sent.
    model_config = ConfigDict(hide_input_in_errors=True)

    knob: str
    label: str
    value: KnobValue
    phrase: str
    source: Literal["suggested", "visitor"]


class CaseContext(BaseModel):
    """What a custom run carries beside its decision: the analysis it was started from, frozen, and
    the answers given. It is not part of the `Decision` (so no protocol or golden request sees
    it)."""

    analysis_id: str
    source: AnalysisSource
    model: str
    restatement: str
    classes: list[ClassHint]
    unknowns: list[str]
    cannot_test: list[str]
    plan: CasePlan
    answers: list[CaseAnswer] = Field(default_factory=list)
    assumptions: list[CaseAssumption] = Field(default_factory=list)

    @property
    def test_ids(self) -> list[str]:
        return [test.id for test in self.plan.tests]

    @property
    def assumed(self) -> dict[str, KnobValue]:
        """The values the Verifier runs this case's tests with (the simulators' own defaults for
        every knob that is not here)."""
        return {item.knob: item.value for item in self.assumptions}
