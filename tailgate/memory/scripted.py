from tailgate.memory.models import Experience, VerifiedExperience


class ScriptedMemory:
    """In-process test fixture, never represented as Hindsight or benchmark evidence."""

    def __init__(self) -> None:
        self.experiences: list[Experience] = []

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

    def recall(self, query: str, domain: str | None = None) -> list[Experience]:
        return [item for item in self.experiences if domain is None or item.domain == domain]

    def reflect(self, query: str) -> str:
        return "\n".join(item.lesson for item in self.experiences)

    def close(self) -> None:
        pass
