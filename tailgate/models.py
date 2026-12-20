from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field, field_validator, model_validator

from tailgate.cases.models import CaseContext
from tailgate.live import LiveLever
from tailgate.llm.providers import Provider
from tailgate.protocol import ProtocolVersion
from tailgate.verifier.catalog import Domain
from tailgate.verifier.engine import TestResult

DEFAULT_OBJECTIVES: dict[str, str] = {
    "devops": "Keep environments, release records and artifacts consistent.",
    "banking": "Keep balances, ledger postings and transfers consistent.",
    "logistics": "Keep stock records, allocations and shipments consistent.",
}


def timestamp() -> str:
    return datetime.now(UTC).isoformat()


class Decision(BaseModel):
    decision: str = Field(min_length=8, max_length=4000)
    objectives: str = Field(
        default="Keep payments and resource allocations consistent.", max_length=2000
    )
    constraints: str = Field(default="Use existing infrastructure where possible.", max_length=2000)
    domain: Domain = "ecommerce"
    memory: bool = False
    provider: Provider = "scripted"
    seed: int = Field(default=42, ge=0, le=2**31 - 1)
    # The API refuses more than three (tailgate/api.py): only protocol v3's benchmark runs use five.
    max_rounds: int = Field(default=3, ge=1, le=5)
    tests_per_round: int = Field(default=2, ge=1, le=2)
    swarm: bool = True
    reflect: bool = True
    initial_plan: Literal["baseline", "strategist"] = "baseline"
    protocol: ProtocolVersion = "v1"
    # The live-profile levers this run used (tailgate/live.py); empty is the standard orchestration.
    live: list[LiveLever] = Field(default_factory=list)

    @field_validator("live")
    @classmethod
    def live_levers_once_each(cls, value: list[LiveLever]) -> list[LiveLever]:
        return list(dict.fromkeys(value))

    @model_validator(mode="after")
    def domain_default_objectives(self) -> "Decision":
        # The default objective speaks of payments; the other worlds get their own unless stated.
        if self.domain in DEFAULT_OBJECTIVES and "objectives" not in self.model_fields_set:
            self.objectives = DEFAULT_OBJECTIVES[self.domain]
        return self


class Strategy(BaseModel):
    plan_summary: str = Field(min_length=1)
    countermeasures: list[str]
    rationale: str = Field(min_length=1)


class Attack(BaseModel):
    test_ids: list[str] = Field(min_length=1, max_length=2)
    hypothesis: str = Field(min_length=1)
    rationale: str = Field(min_length=1)


class Stakeholder(BaseModel):
    stakeholder: str
    consequence: str


class Consequences(BaseModel):
    stakeholders: list[Stakeholder]
    label: Literal["hypothetical"] = "hypothetical"


class Event(BaseModel):
    sequence: int
    kind: str
    timestamp: str = Field(default_factory=timestamp)
    data: dict[str, object]


class Round(BaseModel):
    number: int
    strategy: Strategy
    attack: Attack
    results: list[TestResult]
    revised_strategy: Strategy
    regression: list[TestResult]
    consequences: list[Consequences] = Field(default_factory=list)


class Run(BaseModel):
    id: str = Field(default_factory=lambda: uuid4().hex)
    created_at: str = Field(default_factory=timestamp)
    completed_at: str | None = None
    request: Decision
    source: Provider
    model: str
    status: Literal["queued", "running", "completed", "failed", "interrupted"] = "queued"
    rounds: list[Round] = Field(default_factory=list)
    events: list[Event] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
    lessons: list[dict[str, object]] = Field(default_factory=list)
    reflection: str = ""
    retained: list[str] = Field(default_factory=list)
    final_regression: list[TestResult] = Field(default_factory=list)
    final_strategy: Strategy | None = None
    report: dict[str, object] = Field(default_factory=dict)
    # Memory OFF and Memory ON runs of one decision, started together from the Home ("Both"):
    # the two records share this id. It is not part of the Decision, so no protocol sees it.
    pair_id: str | None = Field(default=None, pattern=r"^[0-9a-f]{32}$")
    # A run of the visitor's own case: the analysis it was started from. Like `pair_id` it is not
    # part of the Decision, so no protocol, golden request or benchmark record carries it.
    case: CaseContext | None = None
