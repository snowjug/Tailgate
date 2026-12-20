"""The assumptions a visitor may change, and the ranges that bound them.

Every simulator keeps its constants as its defaults. A knob replaces one of them for the tests it
names, and only inside its range: the range is checked here, on the server, for every value that
reaches the Verifier, whoever suggested it. A model's suggestion is a suggestion until it passes
the same check. A knob whose default is "drawn from the seed" is a quantity the simulator drew
at random; stating it fixes it.
"""

import math
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

KnobValue = int | float


class KnobError(ValueError):
    """A value is not one a case may assume. The message never repeats what was sent."""


@dataclass(frozen=True)
class Knob:
    id: str
    label: str
    # The words printed next to a result, with the value in `{value}`: "{value}x load".
    phrase: str
    meaning: str
    default: float | None
    default_words: str
    minimum: float
    maximum: float
    integer: bool
    tests: tuple[str, ...]

    def say(self, value: KnobValue) -> str:
        return self.phrase.format(value=number_words(value))


def number_words(value: KnobValue) -> str:
    """A number as a person writes it: 3, 1.5, 1,000."""
    if float(value).is_integer():
        return f"{int(value):,}"
    return f"{value:g}"


KNOBS: dict[str, Knob] = {
    knob.id: knob
    for knob in (
        Knob(
            id="load_multiplier",
            label="Load",
            phrase="{value}x load",
            meaning="How many payments arrive in the burst, as a multiple of the default 10,000.",
            default=1,
            default_words="1",
            minimum=0.5,
            maximum=5,
            integer=False,
            tests=("EC-LOAD-TIMEOUT",),
        ),
        Knob(
            id="workers",
            label="Payment workers",
            phrase="{value} workers",
            meaning="How many payments the processor serves at once, before any countermeasure.",
            default=1_000,
            default_words="1,000",
            minimum=250,
            maximum=4_000,
            integer=True,
            tests=("EC-LOAD-TIMEOUT",),
        ),
        Knob(
            id="confirmation_ratio",
            label="Confirmation time",
            phrase="confirmation {value}x the hold",
            meaning=(
                "How long the payment takes to confirm, as a multiple of how long the hold lasts. "
                "Below 1 it confirms before the hold expires and this failure cannot happen."
            ),
            default=None,
            default_words="3 to 4, drawn from the seed",
            minimum=0.1,
            maximum=10,
            integer=False,
            tests=("EC-RESERVATION-EXPIRY", "TK-PAY-AFTER-EXPIRY", "BK-LATE-SETTLEMENT"),
        ),
        Knob(
            id="redeliveries",
            label="Repeated deliveries",
            phrase="{value} redeliveries",
            meaning="How many times the provider redelivers the identical confirmation.",
            default=None,
            default_words="1 to 3, drawn from the seed",
            minimum=1,
            maximum=50,
            integer=True,
            tests=(
                "EC-DUPLICATE-CALLBACK",
                "TK-REPEATED-CALLBACK",
                "DO-RETRIED-JOB",
                "BK-DOUBLE-POSTING",
                "LG-DUPLICATE-SHIPMENT",
            ),
        ),
        Knob(
            id="concurrency",
            label="Concurrent actors",
            phrase="{value} at once",
            meaning=(
                "How many customers, pipelines or workers act on the same resource at the same "
                "moment."
            ),
            default=None,
            default_words=(
                "2 to 4, drawn from the seed (2 to 3 for the allocation workers of a payment)"
            ),
            minimum=2,
            maximum=100,
            integer=True,
            tests=(
                "TK-DUP-ALLOCATION",
                "EC-DUPLICATE-CALLBACK",
                "DO-ENV-CLAIM",
                "BK-DUPLICATE-TRANSFER",
                "LG-DOUBLE-ALLOCATION",
            ),
        ),
    )
}


def knobs_for(test_ids: Iterable[str]) -> list[Knob]:
    """The knobs that change at least one of these tests, in the registry's order."""
    wanted = set(test_ids)
    return [knob for knob in KNOBS.values() if wanted & set(knob.tests)]


def applicable(knob: Knob, test_ids: Iterable[str]) -> list[str]:
    """The tests of this list that the knob changes, in the list's order."""
    return [test_id for test_id in dict.fromkeys(test_ids) if test_id in knob.tests]


def checked(knob: Knob, value: object) -> KnobValue:
    """The value as the Verifier will use it, or a `KnobError` saying what is wrong."""
    if isinstance(value, bool) or not isinstance(value, int | float):
        raise KnobError(f"{knob.label} must be a number.")
    if isinstance(value, float):
        if not math.isfinite(value):
            raise KnobError(f"{knob.label} must be a number.")
        if knob.integer:
            if not value.is_integer():
                raise KnobError(f"{knob.label} must be a whole number.")
            value = int(value)
        else:
            value = round(value, 3)
    if not knob.minimum <= value <= knob.maximum:
        low, high = number_words(knob.minimum), number_words(knob.maximum)
        raise KnobError(f"{knob.label} is {low} to {high}.")
    return value


def check_all(values: Mapping[str, object], test_ids: Iterable[str]) -> dict[str, KnobValue]:
    """Every value checked against its knob, for a case whose tests are `test_ids`. A knob that is
    unknown or that none of those tests uses is refused, never ignored."""
    tests = list(test_ids)
    kept: dict[str, KnobValue] = {}
    for name, value in values.items():
        knob = KNOBS.get(name)
        if knob is None or not applicable(knob, tests):
            raise KnobError("An assumption names something this case's tests do not use.")
        kept[name] = checked(knob, value)
    return kept


def for_test(values: Mapping[str, object], test_id: str) -> dict[str, KnobValue]:
    """What one test is run with: every value is checked (a name the registry does not have is an
    error), and only those that change this test are kept."""
    kept: dict[str, KnobValue] = {}
    for name, value in values.items():
        knob = KNOBS.get(name)
        if knob is None:
            raise KnobError("An assumption names something this case's tests do not use.")
        value = checked(knob, value)
        if test_id in knob.tests:
            kept[name] = value
    return kept
