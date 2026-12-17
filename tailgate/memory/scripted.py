from tailgate.memory.models import (
    Experience,
    MemoryOperation,
    OperationName,
    VerifiedExperience,
)

BANK = "scripted fixture (in process, not Hindsight)"


class ScriptedMemory:
    """In-process test fixture, never represented as Hindsight or benchmark evidence."""

    def __init__(self) -> None:
        self.experiences: list[Experience] = []
        self.operations: list[MemoryOperation] = []

    def note(
        self, op: OperationName, document_ids: list[str] | None = None, results: int | None = None
    ) -> None:
        self.operations.append(
            MemoryOperation(
                op=op,
                source="scripted",
                bank=BANK,
                document_ids=document_ids or [],
                results=results,
                latency_ms=0,
                ok=True,
            )
        )

    def retain(self, experience: VerifiedExperience) -> None:
        proof = VerifiedExperience.model_validate(experience.model_dump())
        self.experiences.append(
            Experience(
                id=proof.id,
                domain=proof.failure.domain,
                failure_class=proof.failure.failure_class,
                lesson=proof.lesson,
                text=proof.lesson,
                run_id=proof.run_id,
                test_id=proof.failure.test_id,
            )
        )
        self.note("retain", document_ids=[proof.id])

    def recall(self, query: str, domain: str | None = None) -> list[Experience]:
        found = [item for item in self.experiences if domain is None or item.domain == domain]
        self.note("recall", document_ids=[item.id for item in found], results=len(found))
        return found

    def reflect(self, query: str) -> str:
        self.note("reflect")
        return "\n".join(item.lesson for item in self.experiences)

    def drain_operations(self) -> list[MemoryOperation]:
        drained, self.operations = self.operations, []
        return drained

    def close(self) -> None:
        pass
