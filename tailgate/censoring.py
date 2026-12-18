"""A repetition that did not finish, said as the measured outcome it is.

`Rounds required` has no number for a repetition that did not get every catalog test selected and
passing within the round budget. That is not a missing value: the run ended, and what happened is
known ("it did not finish in 3 rounds"). The report, the README and the Lab say it in words and
counts instead of a placeholder: how many repetitions finished, and among those the median rounds.
Nothing is imputed and no mean is taken over repetitions that did not finish.

The Lab says the same sentences (`frontend/src/lib/lab/metrics.ts`); both are tested against the
published v2 values, so the two cannot drift apart.
"""

import statistics
from collections.abc import Sequence


def finished(values: Sequence[float | int | None]) -> list[float]:
    """The values of the repetitions that finished, in order."""
    return [float(value) for value in values if value is not None]


def median_text(numbers: Sequence[float]) -> str:
    return f"{statistics.median(numbers):.3g}"


def short(values: Sequence[float | int | None]) -> str:
    """A table cell: "0 of 5 finished", or "3 of 5 finished, median 3"."""
    done = finished(values)
    base = f"{len(done)} of {len(values)} finished"
    return f"{base}, median {median_text(done)}" if done else base


def long(values: Sequence[float | int | None], tests: int, rounds: int) -> str:
    """A sentence: "0 of 5 reached all 5 tests within 3 rounds", or
    "4 of 5 finished, median 2 rounds among those that did"."""
    done = finished(values)
    if not done:
        return f"{len(done)} of {len(values)} reached all {tests} tests within {rounds} rounds"
    return (
        f"{len(done)} of {len(values)} finished, median {median_text(done)} "
        f"round{'' if statistics.median(done) == 1 else 's'} among those that did"
    )


def has_censored(values: Sequence[float | int | None]) -> bool:
    return any(value is None for value in values)
