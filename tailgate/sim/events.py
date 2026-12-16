import heapq
from collections.abc import Callable
from dataclasses import dataclass, field


@dataclass(order=True)
class Event:
    time: float
    sequence: int
    label: str = field(compare=False)
    action: Callable[[], None] = field(compare=False)


class Timeline:
    """Ordered discrete-event queue; ties run in scheduling order, so results are reproducible."""

    def __init__(self, trace_limit: int = 16) -> None:
        self.pending: list[Event] = []
        self.trace: list[str] = []
        self.trace_limit = trace_limit
        self.sequence = 0

    def at(self, time: float, label: str, action: Callable[[], None]) -> None:
        heapq.heappush(self.pending, Event(time, self.sequence, label, action))
        self.sequence += 1

    def note(self, time: float, label: str) -> None:
        """Record a milestone for simulations with too many events to list one by one."""
        self.trace.append(f"{time:.4f}: {label}")

    def run(self) -> None:
        recorded = 0
        while self.pending:
            event = heapq.heappop(self.pending)
            event.action()
            if recorded < self.trace_limit:
                self.note(event.time, event.label)
                recorded += 1
