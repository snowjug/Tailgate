import hashlib
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from tailgate.models import timestamp
from tailgate.verifier.catalog import LESSONS
from tailgate.verifier.engine import TestResult, execute

OperationName = Literal["recall", "retain", "reflect", "create_bank", "overview"]


class Experience(BaseModel):
    id: str
    domain: str
    failure_class: str
    lesson: str
    text: str
    run_id: str = ""
    test_id: str = ""


class MemoryOperation(BaseModel):
    """One call to the memory backend, recorded by the adapter that made it (never rebuilt)."""

    op: OperationName
    source: Literal["hindsight", "scripted"]
    bank: str
    tags: list[str] = Field(default_factory=list)
    document_ids: list[str] = Field(default_factory=list)
    results: int | None = None
    latency_ms: int
    ok: bool
    error: str | None = None
    detail: str = ""
    query: str = ""
    at: str = Field(default_factory=timestamp)


def experience_id(failure: TestResult) -> str:
    """The same executed failure always maps to the same document, so repeats upsert."""
    key = f"{failure.test_id}|{failure.seed}|{','.join(failure.countermeasures)}"
    return f"{failure.test_id}-{hashlib.sha256(key.encode()).hexdigest()[:10]}"


class VerifiedExperience(BaseModel):
    """The only shape the memory boundary accepts: proof is recomputed, never trusted."""

    id: str
    run_id: str
    failure: TestResult
    resolution: TestResult | None = None
    lesson: str

    @classmethod
    def of(
        cls, run_id: str, failure: TestResult, resolution: TestResult | None = None
    ) -> "VerifiedExperience":
        return cls(
            id=experience_id(failure),
            run_id=run_id,
            failure=failure,
            resolution=resolution,
            lesson=LESSONS.get(failure.failure_class, ""),
        )

    @model_validator(mode="after")
    def require_executed_proof(self) -> "VerifiedExperience":
        if not self.failure.executed or self.failure.passed:
            raise ValueError("A retained failure must have executed and failed")
        if self.failure.assumptions or (self.resolution and self.resolution.assumptions):
            # The proof below is recomputed at the simulators' defaults, so only a result at the
            # defaults can be reproduced; a visitor's assumptions are not a lesson.
            raise ValueError("A result run under assumptions is not stored")
        if (
            execute(self.failure.test_id, self.failure.countermeasures, self.failure.seed)
            != self.failure
        ):
            raise ValueError("Failure evidence does not match deterministic execution")
        if self.resolution:
            fixed = self.resolution
            if (
                not fixed.executed
                or not fixed.passed
                or fixed.test_id != self.failure.test_id
                or fixed.seed != self.failure.seed
                or execute(fixed.test_id, fixed.countermeasures, fixed.seed) != fixed
            ):
                raise ValueError("Resolution must be a matching executed passing result")
        if self.lesson != LESSONS.get(self.failure.failure_class):
            raise ValueError(
                "Lesson text must be the verifier-authored lesson for the failure class"
            )
        if self.id != experience_id(self.failure):
            raise ValueError("Experience id must be derived from the executed test and strategy")
        return self
