import heapq
import time
from collections.abc import Callable
from dataclasses import dataclass, field

# What one simulation may spend. The default scenarios use about 20,000 events and a tenth of a
# second; the assumptions a visitor may change are bounded so that the largest case (five times the
# load) stays several times below both limits, and these stop anything that is not.
MAX_EVENTS = 250_000
MAX_SECONDS = 20.0
CHECK_EVERY = 1_024


class SimulationLimit(RuntimeError):
    """A simulation reached the number of steps or the time it is held to. It proves nothing."""


@dataclass(order=True)
class Event:
    time: float
    sequence: int
    label: str = field(compare=False)
    action: Callable[[], None] = field(compare=False)


class Timeline:
    """Ordered discrete-event queue; ties run in scheduling order, so results are reproducible."""

    def __init__(
        self,
        trace_limit: int = 16,
        *,
        max_events: int | None = None,
        max_seconds: float | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.pending: list[Event] = []
        self.trace: list[str] = []
        self.trace_limit = trace_limit
        self.sequence = 0
        # Read when the timeline is made, so the limits are one place to change (and to test).
        self.max_events = MAX_EVENTS if max_events is None else max_events
        self.max_seconds = MAX_SECONDS if max_seconds is None else max_seconds
        self.clock = clock

    def at(self, time: float, label: str, action: Callable[[], None]) -> None:
        heapq.heappush(self.pending, Event(time, self.sequence, label, action))
        self.sequence += 1

    def note(self, time: float, label: str) -> None:
        """Record a milestone for simulations with too many events to list one by one."""
        self.trace.append(f"{time:.4f}: {label}")

    def run(self) -> None:
        recorded = 0
        steps = 0
        started = self.clock()
        while self.pending:
            steps += 1
            if steps > self.max_events:
                raise SimulationLimit(
                    f"The simulation passed its limit of {self.max_events:,} steps."
                )
            if steps % CHECK_EVERY == 0 and self.clock() - started > self.max_seconds:
                raise SimulationLimit(
                    f"The simulation passed its limit of {self.max_seconds:g} seconds."
                )
            event = heapq.heappop(self.pending)
            event.action()
            if recorded < self.trace_limit:
                self.note(event.time, event.label)
                recorded += 1
