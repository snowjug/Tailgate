from tailgate.memory.models import Experience, MemoryOperation, VerifiedExperience


class NullMemory:
    def recall(self, query: str, domain: str | None = None) -> list[Experience]:
        return []

    def retain(self, experience: VerifiedExperience) -> None:
        pass

    def reflect(self, query: str) -> str:
        return ""

    def drain_operations(self) -> list[MemoryOperation]:
        return []

    def close(self) -> None:
        pass
