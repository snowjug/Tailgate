from pydantic import BaseModel, model_validator

from tailgate.verifier.engine import TestResult, execute


class Experience(BaseModel):
    id: str
    domain: str
    failure_class: str
    lesson: str
    text: str
    run_id: str = ""
    test_id: str = ""


class VerifiedExperience(BaseModel):
    id: str
    run_id: str
    failure: TestResult
    resolution: TestResult | None = None
    lesson: str

    @model_validator(mode="after")
    def require_executed_proof(self) -> "VerifiedExperience":
        if not self.failure.executed or self.failure.passed:
            raise ValueError("A retained failure must have executed and failed")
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
        return self
