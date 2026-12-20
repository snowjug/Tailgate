"""Records the simulated systems share: a state that moves along legal edges, and a value whose
every write names the version its author read."""

from collections.abc import Mapping


class StateRecord:
    """A record with a state; when legal moves are enforced an illegal change is refused."""

    def __init__(self, legal: Mapping[str, frozenset[str]], state: str, checked: bool) -> None:
        self.legal = legal
        self.state = state
        self.checked = checked

    def move(self, state: str) -> bool:
        if self.checked and state not in self.legal[self.state]:
            return False
        self.state = state
        return True


class VersionedRecord:
    """A shared value; every write names the version its author read.

    An atomic compare-and-set refuses a write whose read went stale; a plain write overwrites.
    """

    def __init__(self, atomic: bool, value: str | int = "") -> None:
        self.atomic = atomic
        self.value = value
        self.version = 0

    def write(self, read_version: int, value: str | int) -> bool:
        if self.atomic and read_version != self.version:
            return False
        self.value = value
        self.version += 1
        return True
