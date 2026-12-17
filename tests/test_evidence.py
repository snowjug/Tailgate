"""Analysis, verification and export of benchmark evidence, from handmade records and real files."""

import json
import shutil
from pathlib import Path

import pytest
from groq_mock import FakeClock, MockGroq, interrupt, rehearsal_backends, settings_in

from tailgate.benchmark import METRIC_LABELS, BenchmarkRequest, run_benchmark
from tailgate.evidence import (
    METRIC_DIRECTIONS,
    Arm,
    arm_of,
    exploratory_of,
    export_static,
    list_entries,
    load_entry,
    main,
    outcome_of,
    sequence_of,
    sign_test,
    verdict_of,
    verify,
)
from tailgate.models import Attack, Decision, Round, Run, Strategy
from tailgate.verifier.engine import execute

V1_FOLDER = Path("results/groq-ffcfecf0cc12480eb84dc225eb0179c9")
CLEAN = {"git_revision": "a" * 40, "git_clean": True, "dirty_paths": []}


@pytest.mark.parametrize(
    "differences,pairs,positive,negative,ties,p_value,smallest",
    [
        ([1, 1, 1, 1, 1], 5, 5, 0, 0, 0.0625, 0.0625),
        ([-2, -2, -2, -2, -2], 5, 0, 5, 0, 0.0625, 0.0625),
        ([1, 1, 1, 1, -1], 5, 4, 1, 0, 0.375, 0.0625),
        ([1, -1, 1, 0, 1], 4, 3, 1, 1, 0.625, 0.125),
        ([0, 0, 1, 1, 1], 3, 3, 0, 2, 0.25, 0.25),
        ([1, -1], 2, 1, 1, 0, 1.0, 0.5),
        ([1] * 10, 10, 10, 0, 0, 2 / 1024, 2 / 1024),
        ([1, 1, 1, None, None], 3, 3, 0, 0, 0.25, 0.25),
    ],
)
def test_the_sign_test_is_exact_and_drops_ties_and_gaps(
    differences, pairs, positive, negative, ties, p_value, smallest
):
    result = sign_test(differences)
    assert (result.pairs, result.positive, result.negative, result.ties) == (
        pairs,
        positive,
        negative,
        ties,
    )
    assert result.p_value == pytest.approx(p_value)
    assert result.smallest_possible_p == pytest.approx(smallest)


def test_without_any_non_zero_difference_there_is_no_p_value():
    for differences in ([0, 0, 0], [None, None], []):
        result = sign_test(differences)
        assert result.p_value is None and result.smallest_possible_p is None


def test_the_directions_are_the_registered_table_and_cover_every_metric():
    assert set(METRIC_DIRECTIONS) == set(METRIC_LABELS)
    assert METRIC_DIRECTIONS == {
        "known_failure_modes": "higher",
        "failure_detection_rate": "higher",
        "repeated_failed_approaches": "lower",
        "valid_executable_tests": "higher",
        "regression_tests_passed": "higher",
        "rounds_required": "lower",
        "cross_domain_transfer": "higher",
    }
    registration = (
        Path("docs/BENCHMARK_V2.md").read_text().rpartition("\n<!-- registered:end -->\n")[0]
    )
    for key, label in METRIC_LABELS.items():
        row = next(line for line in registration.splitlines() if line.startswith(f"| {label} |"))
        assert METRIC_DIRECTIONS[key] in row, "the code disagrees with the registered direction"


def test_a_mean_exists_only_when_every_repetition_has_a_value():
    assert arm_of([4, 4, 5]).mean == pytest.approx(13 / 3)
    censored = arm_of([2, None, 3])
    assert censored.values == [2, None, 3] and censored.mean is None and censored.maximum is None
    assert arm_of([]).mean is None


@pytest.mark.parametrize(
    "direction,off,on,expected",
    [
        ("higher", [4, 4], [2, 2], "worse"),
        ("higher", [2, 2], [4, 4], "better"),
        ("lower", [2, 2], [1, 1], "better"),
        ("lower", [1, 1], [2, 2], "worse"),
        ("higher", [3, 3], [3, 3], "equal"),
        ("higher", [0.1, 0.2], [0.2, 0.1], "equal"),
        ("lower", [None, None], [1, 1], "unmeasurable"),
        ("higher", [1, 1], [None, 1], "unmeasurable"),
    ],
)
def test_better_means_the_registered_direction_of_the_mean(direction, off, on, expected):
    assert outcome_of(direction, arm_of(off), arm_of(on)) == expected


def arm(value) -> Arm:
    return arm_of([] if value is None else [value, value])


def test_the_verdict_counts_every_metric_once_and_says_not_better_plainly():
    from tailgate.evidence import MetricRow, SignTest

    def row(key, outcome):
        return MetricRow(
            key=key,
            label=key,
            direction="higher",
            off=arm(1),
            on=arm(1),
            differences=[],
            mean_difference=None,
            outcome=outcome,
            sign_test=sign_test([]),
        )

    outcomes = ["better", "better", "equal", "worse", "worse", "worse", "unmeasurable"]
    verdict = verdict_of([row(f"m{i}", o) for i, o in enumerate(outcomes)])
    assert (verdict.better, verdict.equal, verdict.worse, verdict.unmeasurable) == (2, 1, 3, 1)
    assert verdict.headline == "Memory ON was not better on 5 of 7 metrics"
    assert verdict.detail == "better on 2, equal on 1, worse on 3, not measurable on 1"
    best = verdict_of([row(f"m{i}", "better") for i in range(7)])
    assert best.headline == "Memory ON was better on all 7 metrics" and best.not_better == 0
    assert SignTest  # the model is part of the public surface


def run_of(selections, *, lessons=None, seed=7, domain="ticketing") -> Run:
    """A handmade record whose rounds select exactly the given test ids."""
    rounds = []
    plan = Strategy(plan_summary="p", countermeasures=[], rationale="r")
    for number, ids in enumerate(selections, start=1):
        rounds.append(
            Round(
                number=number,
                strategy=plan,
                attack=Attack(test_ids=ids, hypothesis="h", rationale="r"),
                results=[execute(test_id, [], seed) for test_id in ids],
                revised_strategy=plan,
                regression=[],
            )
        )
    return Run(
        request=Decision(decision="Launch a ticket platform", domain=domain, seed=seed),
        source="groq",
        model="m",
        status="completed",
        rounds=rounds,
        lessons=lessons or [],
    )


def test_exploratory_metrics_follow_the_registered_definitions():
    run = run_of(
        [["TK-PAY-AFTER-EXPIRY", "TK-PAID-NO-SEAT"], ["TK-PAY-AFTER-EXPIRY"], ["TK-PAID-NO-SEAT"]]
    )
    assert exploratory_of(run) == {"redundant_selections": 2, "distinct_tests_selected": 2}
    fresh = run_of([["TK-PAY-AFTER-EXPIRY", "TK-PAID-NO-SEAT"], ["TK-DUP-ALLOCATION"]])
    assert exploratory_of(fresh) == {"redundant_selections": 0, "distinct_tests_selected": 3}
    assert exploratory_of(run_of([])) == {"redundant_selections": 0, "distinct_tests_selected": 0}


def test_sequences_mark_the_first_attack_of_the_transferred_failure_class():
    lesson = {"failure_class": "async-payment-after-reservation-expiry", "domain": "ecommerce"}
    on = run_of(
        [["TK-PAY-AFTER-EXPIRY", "TK-PAID-NO-SEAT"], ["TK-DUP-ALLOCATION"]], lessons=[lesson]
    )
    off = run_of([["TK-DUP-ALLOCATION"], ["TK-PAY-AFTER-EXPIRY"]])
    classes = {"async-payment-after-reservation-expiry"}
    on_rounds, on_first = sequence_of(on, classes)
    off_rounds, off_first = sequence_of(off, classes)
    assert on_first == 1 and off_first == 2
    assert [(a.test_id, a.passed, a.transferred) for a in on_rounds[0].attacks] == [
        ("TK-PAY-AFTER-EXPIRY", False, True),
        ("TK-PAID-NO-SEAT", False, False),
    ]
    assert [a.transferred for r in off_rounds for a in r.attacks] == [False, True]
    assert sequence_of(on, set())[1] is None, "no lesson, no transfer"


def test_the_published_v1_benchmark_is_analysed_from_its_raw_records():
    entry = load_entry(V1_FOLDER)
    assert entry and entry.state == "complete" and entry.analysis
    analysis = entry.analysis
    assert analysis.pairs == analysis.target == 5
    assert analysis.verdict.headline == "Memory ON was not better on 5 of 7 metrics"
    assert analysis.verdict.detail == "better on 2, equal on 1, worse on 3, not measurable on 1"
    rows = {row.key: row for row in analysis.metrics}
    assert {key: row.outcome for key, row in rows.items()} == {
        "known_failure_modes": "worse",
        "failure_detection_rate": "worse",
        "repeated_failed_approaches": "equal",
        "valid_executable_tests": "better",
        "regression_tests_passed": "worse",
        "rounds_required": "unmeasurable",
        "cross_domain_transfer": "better",
    }
    assert rows["known_failure_modes"].off.values == [4, 4, 4, 4, 4]
    assert rows["known_failure_modes"].on.values == [2, 2, 2, 2, 2]
    assert rows["known_failure_modes"].sign_test.p_value == pytest.approx(0.0625)
    assert rows["valid_executable_tests"].off.values == [4, 6, 5, 5, 4]
    assert rows["valid_executable_tests"].sign_test.p_value == pytest.approx(0.625)
    assert rows["rounds_required"].off.mean is None and rows["rounds_required"].on.mean is None
    published = json.loads((V1_FOLDER / "manifest.json").read_text())["summary"]
    for key, row in rows.items():
        for arm_name, summary in (("off", published["off"][key]), ("on", published["on"][key])):
            computed = getattr(row, arm_name)
            if summary is None:
                assert computed.mean is None
            else:
                assert computed.mean == pytest.approx(summary["mean"])
                assert (computed.minimum, computed.maximum) == (summary["min"], summary["max"])
    assert [s.transfer_round_on for s in analysis.sequences] == [1] * 5
    assert all(s.transfer_round_off != 1 for s in analysis.sequences)
    redundant = next(x for x in analysis.exploratory if x.key == "redundant_selections")
    assert redundant.off.values == [0, 2, 1, 1, 0] and redundant.on.values == [2, 2, 4, 2, 2]
    assert "exploratory" in redundant.label


@pytest.fixture(scope="module")
def mock_results(tmp_path_factory):
    """A complete, a paused and a corrupted labelled mock-transport benchmark side by side."""
    base = tmp_path_factory.mktemp("evidence")
    settings = settings_in(base)
    request = BenchmarkRequest(provider="groq", repetitions=5)
    clock = FakeClock()
    run_benchmark(
        request, settings, "complete", rehearsal_backends(MockGroq(), clock), provenance=CLEAN
    )
    run_benchmark(request, settings, "reference", rehearsal_backends(MockGroq(), clock))
    cut = len(MockGroq().requests) + 70
    with pytest.raises(KeyboardInterrupt):
        run_benchmark(
            request, settings, "paused", rehearsal_backends(MockGroq({cut: interrupt}), clock)
        )
    shutil.copytree(settings.results_dir / "complete", settings.results_dir / "corrupt")
    corrupt = settings.results_dir / "corrupt"
    manifest = json.loads((corrupt / "manifest.json").read_text())
    manifest["id"] = "corrupt"
    (corrupt / "manifest.json").write_text(json.dumps(manifest))
    victim = corrupt / "2-on-ticketing.json"
    victim.write_text(victim.read_text().replace('"passed": false', '"passed": true', 1))
    (settings.results_dir / "not-a-benchmark").mkdir()
    (settings.results_dir / "not-a-benchmark" / "manifest.json").write_text('{"hello": 1}')
    return settings.results_dir


def test_mock_evidence_is_never_listed_unless_explicitly_allowed(mock_results):
    assert list_entries([mock_results]) == []
    assert load_entry(mock_results / "complete") is None


def test_entries_say_whether_they_are_complete_partial_or_invalid(mock_results):
    entries = {e.id: e for e in list_entries([mock_results], allow_mock=True)}
    assert set(entries) == {"complete", "reference", "paused", "corrupt"}, "non-benchmarks skipped"
    assert entries["complete"].state == "complete" and entries["complete"].analysis
    assert entries["complete"].analysis.pairs == 5
    paused = entries["paused"]
    assert paused.state == "partial" and paused.analysis
    assert 0 < paused.analysis.pairs < 5 and paused.analysis.target == 5
    assert len(paused.analysis.sequences) == paused.analysis.pairs
    corrupt = entries["corrupt"]
    assert corrupt.state == "invalid" and corrupt.analysis is None and corrupt.manifest is None
    assert "changed after the run" in (corrupt.reason or "")


def test_a_second_results_folder_adds_entries_but_never_overrides_the_first(mock_results, tmp_path):
    other = tmp_path / "frozen"
    shutil.copytree(mock_results / "paused", other / "paused")
    shutil.copytree(mock_results / "complete", other / "complete")
    manifest = json.loads((other / "complete" / "manifest.json").read_text())
    manifest["notice"] = "the other copy"
    (other / "complete" / "manifest.json").write_text(json.dumps(manifest))
    merged = {e.id: e for e in list_entries([mock_results, other], allow_mock=True)}
    assert merged["complete"].manifest["notice"] != "the other copy"


def test_verification_recomputes_every_checksum_and_the_whole_gate(mock_results):
    good = verify(mock_results / "complete", allow_mock=True)
    assert good.ok and good.message is None and len(good.files) == 15
    assert all(check.ok and check.actual == check.expected for check in good.files)
    assert any("SHA-256" in rule for rule in good.rules)
    bad = verify(mock_results / "corrupt", allow_mock=True)
    assert not bad.ok and "changed after the run" in (bad.message or "")
    assert [c.name for c in bad.files if not c.ok] == ["2-on-ticketing.json"]
    assert (
        next(c for c in bad.files if not c.ok).actual
        != next(c for c in bad.files if not c.ok).expected
    )


def test_a_missing_record_is_reported_as_missing_not_skipped(mock_results, tmp_path):
    copy = tmp_path / "complete"
    shutil.copytree(mock_results / "complete", copy)
    (copy / "0-off-ticketing.json").unlink()
    report = verify(copy, allow_mock=True)
    missing = [c for c in report.files if c.name == "0-off-ticketing.json"][0]
    assert not report.ok and missing.actual is None and not missing.ok


def test_the_static_export_is_self_contained_and_hides_invalid_folders(mock_results, tmp_path):
    entries = list_entries([mock_results], allow_mock=True)
    shown = export_static(entries, [mock_results], tmp_path / "evidence")
    assert set(shown) == {"complete", "reference", "paused"}
    index = json.loads((tmp_path / "evidence" / "index.json").read_text())
    assert {b["id"] for b in index["benchmarks"]} == {"complete", "reference", "paused", "corrupt"}
    complete = next(b for b in index["benchmarks"] if b["id"] == "complete")
    assert complete["analysis"]["verdict"]["total"] == 7
    assert not (tmp_path / "evidence" / "corrupt").exists()
    exported = tmp_path / "evidence" / "complete"
    assert sorted(p.name for p in exported.glob("*.json")) == sorted(
        [*json.loads((exported / "manifest.json").read_text())["files"], "manifest.json"]
    )
    assert verify(exported, allow_mock=True).ok, "the exported copy verifies without the original"


def test_the_command_line_exports_the_published_evidence_and_the_copy_still_verifies(
    tmp_path, capsys
):
    assert main(["--results", str(V1_FOLDER.parent), "--export-static", str(tmp_path / "out")]) == 0
    assert V1_FOLDER.name in capsys.readouterr().out
    index = json.loads((tmp_path / "out" / "index.json").read_text())
    published = next(b for b in index["benchmarks"] if b["id"] == V1_FOLDER.name)
    assert published["state"] == "complete"
    assert published["analysis"]["verdict"]["headline"] == (
        "Memory ON was not better on 5 of 7 metrics"
    )
    assert verify(tmp_path / "out" / V1_FOLDER.name).ok
