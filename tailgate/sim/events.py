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
    def __init__(self) -> None:
        self.pending: list[Event] = []
        self.trace: list[str] = []
        self.sequence = 0

    def at(self, time: float, label: str, action: Callable[[], None]) -> None:
        heapq.heappush(self.pending, Event(time, self.sequence, label, action))
        self.sequence += 1

    def run(self) -> None:
        while self.pending:
            event = heapq.heappop(self.pending)
            event.action()
            if len(self.trace) < 16:
                self.trace.append(f"{event.time:.4f}: {event.label}")
