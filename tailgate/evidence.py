"""Everything published from benchmark evidence: analysis, verification and static export.

Every number here is computed from the raw records under results/ and from nothing else. The
evidence gate (`validate_evidence`) must pass before a folder is analysed. A benchmark that is
still running is analysed only over its checksummed accepted pairs and is always labelled partial.
The verdict directions and the sign test follow docs/BENCHMARK_V2.md, written before any v2 data
existed.
"""

import argparse
import json
import math
import shutil
import statistics
from collections.abc import Iterable
from pathlib import Path
from typing import Any, Literal, get_args

from pydantic import BaseModel, Field

from tailgate.benchmark import (
    METRIC_LABELS,
    digest,
    metrics,
    validate_evidence,
)
from tailgate.models import Run, timestamp
from tailgate.protocol import PROTOCOLS, ProtocolVersion

Direction = Literal["higher", "lower"]
Outcome = Literal["better", "equal", "worse", "unmeasurable"]
State = Literal["complete", "partial", "incomplete", "invalid"]
OUTCOMES: tuple[Outcome, ...] = get_args(Outcome)

# Fixed in the v2 pre-registration before any v2 data existed; it decides what "better" means.
METRIC_DIRECTIONS: dict[str, Direction] = {
    "known_failure_modes": "higher",
    "failure_detection_rate": "higher",
    "repeated_failed_approaches": "lower",
    "valid_executable_tests": "higher",
    "regression_tests_passed": "higher",
    "rounds_required": "lower",
    "cross_domain_transfer": "higher",
}
EXPLORATORY_LABELS = {
    "redundant_selections": "Redundant selections (exploratory)",
    "distinct_tests_selected": "Distinct tests selected (exploratory)",
}
SINGLE_FILE = "manifest.json"


class Arm(BaseModel):
    """One arm of one metric: each repetition's value; an aggregate only when all are defined."""

    values: list[float | int | None]
    mean: float | None
    minimum: float | None
    maximum: float | None


class SignTest(BaseModel):
    """Exact two-sided sign test on the paired differences: descriptive, never a success rule."""

    pairs: int
    positive: int
    negative: int
    ties: int
    p_value: float | None
    smallest_possible_p: float | None


class MetricRow(BaseModel):
    key: str
    label: str
    direction: Direction
    off: Arm
    on: Arm
    differences: list[float | None]
    mean_difference: float | None
    outcome: Outcome
    sign_test: SignTest


class Verdict(BaseModel):
    better: int
    equal: int
    worse: int
    unmeasurable: int
    total: int
    not_better: int
    headline: str
    detail: str


class Attack(BaseModel):
    test_id: str
    passed: bool
    transferred: bool


class RoundSequence(BaseModel):
    number: int
    attacks: list[Attack]


class RepetitionSequence(BaseModel):
    repetition: int
    seed: int
    off: list[RoundSequence]
    on: list[RoundSequence]
    transfer_round_off: int | None
    transfer_round_on: int | None


class ExploratoryRow(BaseModel):
    key: str
    label: str
    off: Arm
    on: Arm


class Analysis(BaseModel):
    pairs: int
    target: int
    metrics: list[MetricRow]
    verdict: Verdict
    sequences: list[RepetitionSequence]
    exploratory: list[ExploratoryRow]


class Entry(BaseModel):
    """One benchmark folder as the Lab, the README and the docs see it."""

    id: str
    state: State
    reason: str | None = None
    manifest: dict[str, Any] | None = None
    analysis: Analysis | None = Field(default=None)


def sign_test(differences: Iterable[float | None]) -> SignTest:
    """Exact two-sided sign test; ties are dropped. With n pairs the smallest p is 2 x (1/2)^n."""
    paired = [d for d in differences if d is not None]
    positive = sum(d > 0 for d in paired)
    negative = sum(d < 0 for d in paired)
    pairs = positive + negative
    if not pairs:
        return SignTest(
            pairs=0,
            positive=0,
            negative=0,
            ties=len(paired),
            p_value=None,
            smallest_possible_p=None,
        )
    tail = sum(math.comb(pairs, k) for k in range(min(positive, negative) + 1)) / 2**pairs
    return SignTest(
        pairs=pairs,
        positive=positive,
        negative=negative,
        ties=len(paired) - pairs,
        p_value=min(1.0, 2 * tail),
        smallest_possible_p=min(1.0, 2 / 2**pairs),
    )


def arm_of(values: list[float | int | None]) -> Arm:
    """A mean only exists when every repetition has a value; a censored one is never averaged."""
    if values and all(value is not None for value in values):
        numbers = [float(value) for value in values if value is not None]
        return Arm(
            values=values,
            mean=sum(numbers) / len(numbers),
            minimum=min(numbers),
            maximum=max(numbers),
        )
    return Arm(values=values, mean=None, minimum=None, maximum=None)


def outcome_of(direction: Direction, off: Arm, on: Arm) -> Outcome:
    if off.mean is None or on.mean is None:
        return "unmeasurable"
    if math.isclose(off.mean, on.mean, rel_tol=1e-9, abs_tol=1e-12):
        return "equal"
    improved = on.mean > off.mean if direction == "higher" else on.mean < off.mean
    return "better" if improved else "worse"


def finished_first(off: Arm, on: Arm) -> Outcome:
    """Protocol v3's rule for "Rounds required" (docs/BENCHMARK_V3.md, section 5): the arm in
    which more repetitions finished is better; with the same number above zero, the lower median
    among the finished is better; when none finished in either arm the two are equal."""
    done_off = [float(value) for value in off.values if value is not None]
    done_on = [float(value) for value in on.values if value is not None]
    if len(done_off) != len(done_on):
        return "better" if len(done_on) > len(done_off) else "worse"
    if not done_on:
        return "equal"
    median_off, median_on = statistics.median(done_off), statistics.median(done_on)
    if math.isclose(median_off, median_on, rel_tol=1e-9, abs_tol=1e-12):
        return "equal"
    return "better" if median_on < median_off else "worse"


def metric_rows(records: dict[str, list[Run]], version: ProtocolVersion = "v1") -> list[MetricRow]:
    derived = {arm: [metrics(run) for run in runs] for arm, runs in records.items()}
    rounds_rule = PROTOCOLS[version].rounds_rule
    rows = []
    for key, label in METRIC_LABELS.items():
        off = arm_of([entry[key] for entry in derived["off"]])
        on = arm_of([entry[key] for entry in derived["on"]])
        differences = [
            None if a is None or b is None else float(b) - float(a)
            for a, b in zip(off.values, on.values, strict=True)
        ]
        known = [d for d in differences if d is not None]
        by_rule = key == "rounds_required" and rounds_rule == "finished-first"
        rows.append(
            MetricRow(
                key=key,
                label=label,
                direction=METRIC_DIRECTIONS[key],
                off=off,
                on=on,
                differences=differences,
                mean_difference=(
                    sum(known) / len(known) if known and len(known) == len(differences) else None
                ),
                outcome=finished_first(off, on)
                if by_rule
                else outcome_of(METRIC_DIRECTIONS[key], off, on),
                sign_test=sign_test(differences),
            )
        )
    return rows


def verdict_of(rows: list[MetricRow]) -> Verdict:
    counts = {name: sum(row.outcome == name for row in rows) for name in OUTCOMES}
    total = len(rows)
    not_better = total - counts["better"]
    headline = (
        f"Memory ON was better on all {total} metrics"
        if not not_better
        else f"Memory ON was not better on {not_better} of {total} metrics"
    )
    detail = (
        f"better on {counts['better']}, equal on {counts['equal']}, worse on {counts['worse']}, "
        f"not measurable on {counts['unmeasurable']}"
    )
    return Verdict(
        better=counts["better"],
        equal=counts["equal"],
        worse=counts["worse"],
        unmeasurable=counts["unmeasurable"],
        total=total,
        not_better=not_better,
        headline=headline,
        detail=detail,
    )


def recalled_classes(run: Run) -> set[str]:
    return {
        str(lesson.get("failure_class"))
        for lesson in run.lessons
        if lesson.get("domain") != run.request.domain
    }


def sequence_of(run: Run, classes: set[str]) -> tuple[list[RoundSequence], int | None]:
    """Test ids by round with their first verdict; `transferred` marks the lesson's class."""
    rounds = []
    first: int | None = None
    for round_ in run.rounds:
        verdicts = {result.test_id: result for result in round_.results}
        attacks = []
        for test_id in round_.attack.test_ids:
            result = verdicts.get(test_id)
            transferred = bool(result and result.failure_class in classes)
            if transferred and first is None:
                first = round_.number
            attacks.append(
                Attack(
                    test_id=test_id,
                    passed=bool(result and result.passed),
                    transferred=transferred,
                )
            )
        rounds.append(RoundSequence(number=round_.number, attacks=attacks))
    return rounds, first


def exploratory_of(run: Run) -> dict[str, int]:
    """Defined in the v2 pre-registration: redundant selections count a test chosen again."""
    seen: set[str] = set()
    redundant = 0
    for round_ in run.rounds:
        redundant += sum(test_id in seen for test_id in round_.attack.test_ids)
        seen.update(round_.attack.test_ids)
    return {"redundant_selections": redundant, "distinct_tests_selected": len(seen)}


def analyse(
    records: dict[str, list[Run]], target: int, version: ProtocolVersion = "v1"
) -> Analysis:
    rows = metric_rows(records, version)
    sequences = []
    for index, (off, on) in enumerate(zip(records["off"], records["on"], strict=True)):
        classes = recalled_classes(on)
        off_rounds, off_first = sequence_of(off, classes)
        on_rounds, on_first = sequence_of(on, classes)
        sequences.append(
            RepetitionSequence(
                repetition=index + 1,
                seed=on.request.seed,
                off=off_rounds,
                on=on_rounds,
                transfer_round_off=off_first,
                transfer_round_on=on_first,
            )
        )
    extra = {arm: [exploratory_of(run) for run in runs] for arm, runs in records.items()}
    return Analysis(
        pairs=len(records["on"]),
        target=target,
        metrics=rows,
        verdict=verdict_of(rows),
        sequences=sequences,
        exploratory=[
            ExploratoryRow(
                key=key,
                label=label,
                off=arm_of([entry[key] for entry in extra["off"]]),
                on=arm_of([entry[key] for entry in extra["on"]]),
            )
            for key, label in EXPLORATORY_LABELS.items()
        ],
    )


def load_entry(folder: Path, *, allow_mock: bool = False) -> Entry | None:
    """Analyse one results folder. Non-benchmark folders return None; failed gates are reported."""
    try:
        manifest = json.loads((folder / SINGLE_FILE).read_text())
    except (OSError, ValueError):
        return None
    if not isinstance(manifest, dict) or "pairs" not in manifest or "request" not in manifest:
        return None
    classes = {"real-model", "mock-transport"} if allow_mock else {"real-model"}
    if manifest.get("evidence") not in classes:
        return None
    identifier = str(manifest.get("id", folder.name))
    target = int(manifest["request"].get("repetitions", 0))
    complete = manifest.get("status") == "completed"
    try:
        records = validate_evidence(folder, allow_mock=allow_mock, partial=not complete)
    except (ValueError, KeyError, TypeError, OSError) as exc:
        if not complete and not manifest.get("pairs"):
            return Entry(id=identifier, state="partial", manifest=manifest)
        return Entry(id=identifier, state="invalid", reason=str(exc)[:300])
    state: State = (
        "complete"
        if complete
        else "incomplete"
        if manifest.get("status") == "failed"
        else "partial"
    )
    return Entry(
        id=identifier,
        state=state,
        manifest=manifest,
        analysis=analyse(records, target, manifest.get("protocol_version", "v1")),
    )


def list_entries(folders: Iterable[Path], *, allow_mock: bool = False) -> list[Entry]:
    """Every benchmark under the given results folders, oldest first (the first folder wins)."""
    entries: dict[str, Entry] = {}
    for results in folders:
        for path in sorted(results.glob(f"*/{SINGLE_FILE}")):
            entry = load_entry(path.parent, allow_mock=allow_mock)
            if entry is not None:
                entries.setdefault(entry.id, entry)

    def created(entry: Entry) -> str:
        return str((entry.manifest or {}).get("created_at", ""))

    return sorted(entries.values(), key=lambda entry: (version_of(entry), created(entry)))


def version_of(entry: Entry) -> str:
    return str((entry.manifest or {}).get("protocol_version", "v1"))


def find_folder(identifier: str, folders: Iterable[Path]) -> Path | None:
    for results in folders:
        candidate = results / identifier
        if candidate.is_dir() and (candidate / SINGLE_FILE).is_file():
            return candidate
    return None


class EvidenceIndex:
    """Entries for a set of results folders, re-analysed only after a manifest changes."""

    def __init__(self, folders: Iterable[Path], *, allow_mock: bool = False) -> None:
        self.folders = list(folders)
        self.allow_mock = allow_mock
        self.cache: dict[Path, tuple[tuple[int, int], Entry | None]] = {}

    def entries(self) -> list[Entry]:
        found: dict[str, Entry] = {}
        for results in self.folders:
            for path in sorted(results.glob(f"*/{SINGLE_FILE}")):
                try:
                    stat = path.stat()
                except OSError:
                    continue
                key = (stat.st_mtime_ns, stat.st_size)
                cached = self.cache.get(path)
                if cached is None or cached[0] != key:
                    cached = (key, load_entry(path.parent, allow_mock=self.allow_mock))
                    self.cache[path] = cached
                if cached[1] is not None:
                    found.setdefault(cached[1].id, cached[1])
        return sorted(
            found.values(),
            key=lambda entry: (version_of(entry), str((entry.manifest or {}).get("created_at"))),
        )

    def folder_of(self, identifier: str) -> Path | None:
        return find_folder(identifier, self.folders)


def running_benchmark(folders: Iterable[Path]) -> dict[str, Any] | None:
    """Progress of the most recently saved real-model benchmark that has not finished, if any."""
    newest: dict[str, Any] | None = None
    for results in folders:
        for path in sorted(results.glob(f"*/{SINGLE_FILE}")):
            try:
                manifest = json.loads(path.read_text())
                if manifest.get("evidence") != "real-model" or manifest.get("status") not in {
                    "running",
                    "paused",
                }:
                    continue
                progress = manifest.get("progress") or {}
                candidate = {
                    "id": manifest["id"],
                    "status": manifest["status"],
                    "pairs_done": len(manifest.get("pairs", [])),
                    "repetitions": manifest["request"]["repetitions"],
                    "requests_used": manifest.get("requests_used", 0),
                    "waiting": progress.get("waiting"),
                    "updated_at": manifest.get("updated_at", ""),
                    "protocol_version": manifest.get("protocol_version", "v1"),
                }
            except (OSError, ValueError, KeyError, TypeError):
                continue
            if newest is None or candidate["updated_at"] > newest["updated_at"]:
                newest = candidate
    return newest


class FileCheck(BaseModel):
    name: str
    expected: str | None
    actual: str | None
    ok: bool


class Verification(BaseModel):
    id: str
    ok: bool
    message: str | None
    files: list[FileCheck]
    rules: list[str]
    partial: bool


GATE_RULES = [
    "evidence class, completion and the Hindsight memory backend",
    "protocol version, temperature and instructions declared for that protocol",
    "pre-registered request, pre-registration hash and clean code provenance (v2)",
    "SHA-256 of every raw record against the manifest",
    "seed of every record, and one protocol across all records",
    "seeding runs complete and error-free",
    "the Memory OFF arm never touched memory",
    "paired fairness: same model, settings and seed, only memory differs",
    "the stored summary equals the one recomputed from the raw records",
]


def verify(folder: Path, *, allow_mock: bool = False) -> Verification:
    """Recompute every checksum and re-run the whole evidence gate."""
    manifest = json.loads((folder / SINGLE_FILE).read_text())
    expected: dict[str, str] = manifest.get("files", {})
    complete = manifest.get("status") == "completed"
    files = []
    for name, wanted in sorted(expected.items()):
        path = (folder / name).resolve()
        actual = digest(path) if path.parent == folder.resolve() and path.is_file() else None
        files.append(FileCheck(name=name, expected=wanted, actual=actual, ok=actual == wanted))
    try:
        validate_evidence(folder, allow_mock=allow_mock, partial=not complete)
        message = None
    except (ValueError, KeyError, TypeError, OSError) as exc:
        message = str(exc)[:300]
    ok = message is None and all(check.ok for check in files)
    return Verification(
        id=str(manifest.get("id", folder.name)),
        ok=ok,
        message=message,
        files=files,
        rules=GATE_RULES,
        partial=not complete,
    )


def export_static(entries: list[Entry], sources: Iterable[Path], destination: Path) -> list[str]:
    """Write what a backend-less page needs: index.json plus the raw records for verification."""
    shutil.rmtree(destination, ignore_errors=True)
    destination.mkdir(parents=True)
    folders = list(sources)
    shown = [entry for entry in entries if entry.state != "invalid"]
    for entry in shown:
        source = find_folder(entry.id, folders)
        if source is None or not entry.manifest:
            continue
        target = destination / entry.id
        target.mkdir()
        for name in [SINGLE_FILE, *entry.manifest.get("files", {})]:
            shutil.copyfile(source / name, target / name)
    index = {
        "generated_at": timestamp(),
        "benchmarks": [entry.model_dump(mode="json") for entry in entries],
    }
    (destination / "index.json").write_text(json.dumps(index, indent=2) + "\n")
    return [entry.id for entry in shown]


def main(argv: list[str] | None = None) -> int:
    """Export the published evidence for the static page (`python -m tailgate.evidence`)."""
    parser = argparse.ArgumentParser(description=main.__doc__)
    parser.add_argument(
        "--results",
        type=Path,
        action="append",
        help="a folder of benchmark folders (default: results); may be repeated",
    )
    parser.add_argument(
        "--export-static",
        type=Path,
        required=True,
        metavar="DIR",
        help="write index.json and every raw record here, replacing DIR",
    )
    args = parser.parse_args(argv)
    folders = args.results or [Path("results")]
    shown = export_static(list_entries(folders), folders, args.export_static)
    print(f"exported {len(shown)} benchmark(s) to {args.export_static}: {', '.join(shown) or '-'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
