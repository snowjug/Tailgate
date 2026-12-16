from tailgate.memory.base import Memory
from tailgate.memory.models import Experience, VerifiedExperience
from tailgate.verifier.engine import TestResult


class Historian:
    def __init__(self, memory: Memory) -> None:
        self.memory = memory

    def lessons_for(
        self, decision: str, domain: str, *, reflect: bool = True
    ) -> tuple[list[Experience], str]:
        # Do not filter by target domain: the purpose is to transfer neutral lessons.
        return self.memory.recall(decision), self.memory.reflect(decision) if reflect else ""

    def retain_verified(
        self, run_id: str, failure: TestResult, resolution: TestResult | None = None
    ) -> str:
        experience = VerifiedExperience.of(run_id, failure, resolution)
        self.memory.retain(experience)
        return experience.id
