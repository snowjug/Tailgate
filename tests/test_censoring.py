from pathlib import Path

import pytest

from tailgate import censoring
from tailgate.evidence import load_entry

RESULTS = Path(__file__).resolve().parents[1] / "results"
V1 = RESULTS / "groq-ffcfecf0cc12480eb84dc225eb0179c9"
V2 = RESULTS / "groq-675a440fb8114180843473ca8ffc316b"


def test_a_repetition_that_did_not_finish_is_counted_never_averaged():
    values = [3, None, 3, 3, None]
    assert censoring.finished(values) == [3.0, 3.0, 3.0]
    assert censoring.short(values) == "3 of 5 finished, median 3"
    assert censoring.has_censored(values) and not censoring.has_censored([2, 3])


def test_none_of_them_finishing_says_what_the_budget_was():
    assert censoring.short([None] * 5) == "0 of 5 finished"
    assert censoring.long([None] * 5, tests=5, rounds=3) == (
        "0 of 5 reached all 5 tests within 3 rounds"
    )


def test_some_finishing_names_the_median_of_those_that_did():
    assert censoring.long([2, 2, 3, 2, None], tests=5, rounds=3) == (
        "4 of 5 finished, median 2 rounds among those that did"
    )
    assert censoring.long([1, None], tests=5, rounds=3) == (
        "1 of 2 finished, median 1 round among those that did"
    )
    assert censoring.short([2, 3, None]) == "2 of 3 finished, median 2.5"


@pytest.mark.parametrize(
    ("folder", "off", "on"),
    [
        (V1, "0 of 5 finished", "0 of 5 finished"),
        (V2, "0 of 5 finished", "3 of 5 finished, median 3"),
    ],
)
def test_the_published_benchmarks_say_it_in_these_words(folder, off, on):
    entry = load_entry(folder)
    assert entry is not None and entry.analysis is not None
    row = next(row for row in entry.analysis.metrics if row.key == "rounds_required")
    assert (censoring.short(row.off.values), censoring.short(row.on.values)) == (off, on)
    assert row.off.mean is None, "the evidence itself is untouched: still no mean"
