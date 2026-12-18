"""The benchmark report: v1, v2 and v3 side by side, written only from validated evidence."""

import shutil
from pathlib import Path

import pytest
from groq_mock import FakeClock, MockGroq, interrupt, rehearsal_backends, settings_in

from tailgate.benchmark import METRIC_LABELS, run_benchmark
from tailgate.benchmark import registered_request as registered
from tailgate.evidence import list_entries
from tailgate.protocol import PROTOCOLS
from tailgate.report import (
    COMPARE,
    DASH,
    MOCK_NOTE,
    RESULTS,
    main,
    pick,
    render_all,
    render_compare,
    render_results,
    replace_block,
)

ROOT = Path(__file__).resolve().parents[1]
V1_ID = "groq-ffcfecf0cc12480eb84dc225eb0179c9"
V2_ID = "groq-675a440fb8114180843473ca8ffc316b"
V3_ID = "gemini-95b590af0e8a4b5dba9f50e226c28e58"
V2 = PROTOCOLS["v2"]
CLEAN = {"git_revision": "a" * 40, "git_clean": True, "dirty_paths": []}

# What the README showed for v1 before the table was generated: mean [min, max] over 5 pairs.
# No v1 repetition got every test within its three rounds, which is a result and is said as one.
V1_CELLS = {
    "Known failure modes discovered": ("4 [4, 4]", "2 [2, 2]"),
    "Failure detection rate": ("0.853 [0.667, 1]", "0.58 [0.5, 0.6]"),
    "Repeated failed approaches": ("0 [0, 0]", "0 [0, 0]"),
    "Valid executable tests": ("4.8 [4, 6]", "5.2 [5, 6]"),
    "Regression tests passed": ("3.4 [3, 4]", "2.8 [2, 3]"),
    "Rounds required": ("0 of 5 finished", "0 of 5 finished"),
    "Cross-domain lesson transfer": ("0 [0, 0]", "1 [1, 1]"),
}
V2_ROUNDS = ["0 of 5 finished", "3 of 5 finished, median 3"]
# What the third benchmark (Gemini, five rounds) published, from its committed raw records. Every
# repetition finished within five rounds, so Rounds required is a mean like the other metrics.
V3_CELLS = {
    "Known failure modes discovered": ("2.8 [2, 4]", "2.8 [2, 3]"),
    "Failure detection rate": ("0.526 [0.4, 0.8]", "0.466 [0.4, 0.571]"),
    "Repeated failed approaches": ("0 [0, 0]", "0 [0, 0]"),
    "Valid executable tests": ("5.4 [5, 7]", "6.4 [5, 7]"),
    "Regression tests passed": ("5 [5, 5]", "5 [5, 5]"),
    "Rounds required": ("3.2 [3, 4]", "3.6 [3, 4]"),
    "Cross-domain lesson transfer": ("0 [0, 0]", "1 [1, 1]"),
}


def flat(block: str) -> str:
    """The block with the wrapped lines of its note joined, so a sentence can be searched for."""
    return block.replace("\n> ", " ")


def rows_of(block: str) -> dict[str, list[str]]:
    """The metric table of a rendered block: label to its cells."""
    table = [line for line in block.splitlines() if line.startswith("| ")]
    result = {}
    for line in table[1:]:
        cells = [part.strip() for part in line.strip("|").split(" | ")]
        if cells[0] in METRIC_LABELS.values():
            result[cells[0]] = cells[1:]
    return result


@pytest.fixture(scope="module")
def mock_v2(tmp_path_factory):
    """A complete and an interrupted v2 rehearsal: real pipeline, scripted stand-in provider."""
    settings = settings_in(tmp_path_factory.mktemp("report"))
    clock = FakeClock()

    def backends(server):
        return rehearsal_backends(server, clock, temperature=V2.temperature)

    run_benchmark(registered(V2), settings, "v2-complete", backends(MockGroq()), provenance=CLEAN)
    with pytest.raises(KeyboardInterrupt):
        run_benchmark(
            registered(V2),
            settings,
            "v2-paused",
            backends(MockGroq({70: interrupt})),
            provenance=CLEAN,
        )
    return settings.results_dir


def test_the_committed_benchmarks_are_measured_and_a_censored_cell_says_how_many_finished():
    entries = list_entries([ROOT / "results"])
    block = render_compare(entries, {entry.id for entry in entries})
    rows = rows_of(block)
    assert list(rows) == list(METRIC_LABELS.values())
    for label, (off, on) in V1_CELLS.items():
        assert rows[label][:2] == [off, on], label
    assert "| State | complete, validated | complete, validated | complete, validated |" in block
    assert "| Temperature | 0 | 0.6 | 0.6 |" in block
    assert f"[`results/{V2_ID}/`](results/{V2_ID}/)" in block
    assert f"[`results/{V3_ID}/`](results/{V3_ID}/)" in block
    assert rows["Rounds required"][2:4] == V2_ROUNDS
    for label, (off, on) in V3_CELLS.items():
        assert rows[label][4:6] == [off, on], label
    for label, cells in rows.items():
        if label != "Rounds required":
            assert not any("finished" in c or DASH in c for c in cells), label
    assert "no mean is taken over the others" in flat(block)
    assert "TBD" not in block and MOCK_NOTE not in block and "(mock)" not in block


def test_a_benchmark_that_was_not_run_has_no_column_and_is_described_in_words(tmp_path):
    shutil.copytree(ROOT / "results" / V1_ID, tmp_path / "results" / V1_ID)
    entries = list_entries([tmp_path / "results"])
    block = render_compare(entries, {entry.id for entry in entries})
    rows = rows_of(block)
    assert list(rows) == list(METRIC_LABELS.values())
    for label, (off, on) in V1_CELLS.items():
        assert rows[label] == [off, on], f"only v1 is measured, so {label} has two cells"
    assert "| Metric | v1 · 🔕 OFF | v1 · 🔔 ON |" in block and "v2 ·" not in block
    assert "| State | complete, validated | pre-registered, not run yet |" in block
    assert "| Model requests | 112 | not run yet |" in block
    assert f"| Evidence | [`results/{V1_ID}/`](results/{V1_ID}/) | not run yet |" in block
    assert "| Temperature | 0 | 0.6 (registered) |" in block
    assert "At temperature 0 the repetitions share nearly the same model behaviour" in flat(block)
    assert "TBD" not in block and MOCK_NOTE not in block and "(mock)" not in block


def test_the_detail_report_says_in_words_which_repetitions_did_not_finish():
    detail = render_results(pick(list_entries([ROOT / "results"]), "v2"))
    assert "| Rounds required | lower | 🔕 OFF | — | — | — | — | — | 0 of 5 finished |" in detail
    assert "| | | 🔔 ON | 3 | — | 3 | 3 | — | 3 of 5 finished, median 3 |" in detail
    assert "within the round budget (3 rounds) has no number of rounds" in detail
    assert "Memory OFF: 0 of 5 finished. Memory ON: 3 of 5 finished, median 3." in detail
    assert "| Repeated failed approaches | 0 | 0 | 5 | undefined |" in detail
    assert "| Regression tests passed | 4 | 0 | 1 | 0.125 |" in detail
    assert "TBD" not in detail


def test_a_complete_mock_rehearsal_is_labelled_a_rehearsal_wherever_a_number_appears(mock_v2):
    entries = list_entries([mock_v2], allow_mock=True)
    entry = pick(entries, "v2")
    assert entry is not None and entry.id == "v2-complete" and entry.state == "complete"
    block = render_compare(entries, {e.id for e in entries})
    assert flat(block).count(MOCK_NOTE) == 1
    assert "| Metric | v2 · 🔕 OFF (mock) | v2 · 🔔 ON (mock) |" in block
    cells = [cell for row in rows_of(block).values() for cell in row]
    assert len(cells) == 2 * len(METRIC_LABELS) and all(c.endswith("(mock)") for c in cells)
    detail = render_results(entry)
    assert "rep 1" in detail and "rep 5" in detail and "rep 6" not in detail
    assert "**Verdict, computed from the data:**" in detail
    assert "with 5 pairs and no ties the smallest possible p is 0.0625" in detail
    assert "| Metric | ON better | ON worse | ties | exact two-sided p |" in detail
    assert "Exploratory metric" in detail and "never part of the verdict" in detail
    assert "INCOMPLETE" not in detail


def test_an_unfinished_benchmark_publishes_no_number_unless_it_is_asked_to_say_incomplete(mock_v2):
    entries = list_entries([mock_v2], allow_mock=True)
    paused = next(entry for entry in entries if entry.id == "v2-paused")
    assert paused.state == "partial" and paused.analysis and 0 < paused.analysis.pairs < 5
    block = render_compare([paused], set())
    assert rows_of(block) == {} and "No benchmark has published numbers yet" in block
    assert f"unfinished, {paused.analysis.pairs} of 5 pairs so far" in block
    assert "| Model requests | not run yet | not published yet |" in block
    assert render_results(paused).startswith("`v2-paused` is partial")
    shown = render_results(paused, publish_incomplete=True)
    assert f"INCOMPLETE: {paused.analysis.pairs} of 5 pairs. Nothing is extrapolated." in shown
    assert f"rep {paused.analysis.pairs}" in shown and "rep 5" not in shown
    assert render_results(None).startswith("This benchmark has not produced published evidence yet")


def test_only_the_marked_block_is_replaced_and_a_missing_marker_is_an_error():
    start, end = COMPARE
    text = f"before\n{start}\nold\n{end}\nafter\n"
    assert replace_block(text, COMPARE, "new") == f"before\n{start}\nnew\n{end}\nafter\n"
    with pytest.raises(ValueError, match="Marker pair missing"):
        replace_block("no markers here", COMPARE, "new")
    with pytest.raises(ValueError, match="Marker pair missing"):
        replace_block(text, RESULTS, "new")


def test_the_committed_blocks_are_what_the_evidence_says():
    """Fails when a number is edited by hand, or the evidence changes without a regenerate."""
    entries = list_entries([ROOT / "results"])
    committed = {entry.id for entry in entries}
    for name, (markers, body) in render_all(entries, committed).items():
        text = (ROOT / name).read_text(encoding="utf-8")
        start, end = markers
        written = text.split(start, 1)[1].split(end, 1)[0].strip("\n")
        assert written == body, f"{name} is out of date: run python -m tailgate.report --write"


def test_the_command_line_rewrites_only_the_markers_and_a_second_run_changes_nothing(
    tmp_path, capsys
):
    for name in render_all([], set()):
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(ROOT / name, tmp_path / name)
    shutil.copytree(ROOT / "results" / V1_ID, tmp_path / "results" / V1_ID)
    shutil.copytree(ROOT / "results" / V2_ID, tmp_path / "results" / V2_ID)
    shutil.copytree(ROOT / "results" / V3_ID, tmp_path / "results" / V3_ID)
    readme = tmp_path / "README.md"
    original = readme.read_text(encoding="utf-8")
    readme.write_text(
        original.replace("0.853 [0.667, 1]", "0.999 [0.999, 0.999]"), encoding="utf-8"
    )
    assert main(["--write", "--root", str(tmp_path)]) == 0
    assert "README.md: updated" in capsys.readouterr().out
    assert readme.read_text(encoding="utf-8") == original
    assert main(["--write", "--root", str(tmp_path)]) == 0
    assert "README.md: already up to date" in capsys.readouterr().out
    assert main(["--root", str(tmp_path)]) == 0
    assert "--- docs/BENCHMARK_V2.md ---" in capsys.readouterr().out
    (tmp_path / "README.md").write_text("no markers", encoding="utf-8")
    with pytest.raises(ValueError, match="Marker pair missing"):
        main(["--write", "--root", str(tmp_path)])
