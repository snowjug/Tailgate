from tailgate.memory.base import Memory
from tailgate.memory.models import Experience, VerifiedExperience
from tailgate.verifier.engine import TestResult

LESSONS = {
    "capacity-overload": "Bound demand admission to sustainable processing capacity.",
    "async-payment-after-reservation-expiry": (
        "Asynchronous payment completion must be coordinated with the lifecycle "
        "of the reserved resource."
    ),
    "duplicate-event": (
        "Repeated deliveries must not repeat business effects or resource allocations."
    ),
    "concurrent-allocation": "Resource ownership must be updated atomically under concurrency.",
    "payment-without-resource": (
        "A payment without its promised resource needs automatic compensation."
    ),
    "race": (
        "Lifecycle transitions and ownership updates must remain consistent under interleaving."
    ),
}


class Historian:
    def __init__(self, memory: Memory) -> None:
        self.memory = memory

    def lessons_for(self, decision: str, domain: str) -> tuple[list[Experience], str]:
        # Do not filter by target domain: the purpose is to transfer neutral lessons.
        return self.memory.recall(decision), self.memory.reflect(decision)

    def retain_verified(
        self, run_id: str, failure: TestResult, resolution: TestResult | None = None
    ) -> str:
        identifier = f"{run_id}-{failure.test_id}"
        self.memory.retain(
            VerifiedExperience(
                id=identifier,
                run_id=run_id,
                failure=failure,
                resolution=resolution,
                lesson=LESSONS[failure.failure_class],
            )
        )
        return identifier
