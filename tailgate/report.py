"""Publishes every benchmark that was run, side by side, from validated evidence only.

    python -m tailgate.report                     print what would be written
    python -m tailgate.report --write             README.md, docs/BENCHMARK.md, docs/BENCHMARK_V2.md
    python -m tailgate.report --write --publish-incomplete
                                                  also list the per-repetition values of a benchmark
                                                  that stopped early, labelled incomplete (section 6
                                                  of docs/BENCHMARK_V2.md)

A number appears only for a benchmark that is complete and passed the evidence gate. One that is
unfinished, invalid or not published yet shows `TBD` in every cell and says why; nothing is
extrapolated. Only the text between a pair of markers is replaced.
"""

import argparse
import re
import sys
import textwrap
from collections.abc import Callable, Iterable
from datetime import datetime
from pathlib import Path

from tailgate.benchmark import METRIC_LABELS
from tailgate.config import Settings
from tailgate.evidence import Arm, Entry, MetricRow, RoundSequence, list_entries, version_of
from tailgate.protocol import PROTOCOLS, ROOT, ProtocolVersion

COMPARE = ("<!-- benchmark-compare:start -->", "<!-- benchmark-compare:end -->")
RESULTS = ("<!-- results:start -->", "<!-- results:end -->")
TBD = "`TBD`"
MOCK_NOTE = "MOCK TRANSPORT rehearsal, not evidence"
MetricRows = dict[str, MetricRow]


def number(value: float | int | None) -> str:
    return TBD if value is None else f"{value:.3g}"


def signed(value: float | int | None) -> str:
    return TBD if value is None else f"{value:+.3g}"


def cell(arm: Arm, suffix: str = "") -> str:
    """Mean [min, max]; TBD when any repetition has no value (a censored mean is never a number)."""
    if arm.mean is None or arm.minimum is None or arm.maximum is None:
        return TBD
    return f"{arm.mean:.3g} [{arm.minimum:.3g}, {arm.maximum:.3g}]{suffix}"


def created(entry: Entry) -> str:
    return str((entry.manifest or {}).get("created_at", ""))


def pick(entries: Iterable[Entry], version: ProtocolVersion) -> Entry | None:
    """The benchmark that speaks for a protocol: the newest complete one, else the newest."""
    mine = [e for e in entries if e.manifest and version_of(e) == version]
    complete = sorted((e for e in mine if e.state == "complete"), key=created)
    if complete:
        return complete[-1]
    return sorted(mine, key=created)[-1] if mine else None


def is_mock(entry: Entry | None) -> bool:
    return bool(entry and entry.manifest and entry.manifest.get("evidence") == "mock-transport")


def published(entry: Entry | None) -> MetricRows | None:
    """The metric rows of a benchmark whose numbers may be shown, else None."""
    if entry is not None and entry.state == "complete" and entry.analysis is not None:
        return {row.key: row for row in entry.analysis.metrics}
    return None


def day(entry: Entry | None) -> str:
    stamp = str(((entry.manifest if entry else None) or {}).get("created_at", ""))
    try:
        return datetime.fromisoformat(stamp).strftime("%Y-%m-%d")
    except ValueError:
        return TBD


def minutes(seconds: object) -> str:
    if not isinstance(seconds, int | float):
        return TBD
    return f"{seconds:.0f} s" if seconds < 120 else f"{seconds / 60:.0f} min"


def state_line(entry: Entry | None, version: ProtocolVersion) -> str:
    if entry is None:
        return "not published yet"
    pairs = entry.analysis.pairs if entry.analysis else 0
    target = entry.analysis.target if entry.analysis else PROTOCOLS[version].repetitions
    if entry.state == "complete":
        return "complete, validated"
    if entry.state == "partial":
        return f"unfinished, {pairs} of {target} pairs so far, so every cell stays {TBD}"
    return f"stopped early, {pairs} of {target} pairs, so every cell stays {TBD}"


Facts = Callable[[Entry | None, ProtocolVersion], str]


def legend(
    entries: list[Entry], committed: set[str], to_root: str, to_docs: str
) -> list[tuple[str, list[str]]]:
    """One row per fact, one column per protocol: how each benchmark was measured."""
    versions = list(PROTOCOLS)
    chosen = [pick(entries, version) for version in versions]

    def per(fact: Facts) -> list[str]:
        return [fact(entry, version) for entry, version in zip(chosen, versions, strict=True)]

    def protocol(_: Entry | None, version: ProtocolVersion) -> str:
        registered = PROTOCOLS[version].registration
        if registered:
            return f"[`{version}`, pre-registered]({to_docs}{Path(registered).name})"
        return f"`{version}` (measured before protocols were versioned)"

    def model(entry: Entry | None, _: ProtocolVersion) -> str:
        models = (entry.manifest or {}).get("models") if entry else None
        return f"`{models[0]}`" if isinstance(models, list) and models else TBD

    def temperature(entry: Entry | None, version: ProtocolVersion) -> str:
        value = (entry.manifest or {}).get("temperature") if entry else None
        if isinstance(value, int | float):
            return number(value)
        return f"{number(PROTOCOLS[version].temperature)} (registered)"

    def pairs(entry: Entry | None, version: ProtocolVersion) -> str:
        if entry is None or entry.analysis is None:
            return f"{TBD} of {PROTOCOLS[version].repetitions}"
        return f"{entry.analysis.pairs} of {entry.analysis.target}"

    def requests(entry: Entry | None, _: ProtocolVersion) -> str:
        used = (entry.manifest or {}).get("requests_used") if entry else None
        return str(used) if isinstance(used, int) and published(entry) else TBD

    def waited(entry: Entry | None, _: ProtocolVersion) -> str:
        progress = (entry.manifest or {}).get("progress") if entry else None
        seconds = progress.get("waited_seconds") if isinstance(progress, dict) else None
        return minutes(seconds) if published(entry) else TBD

    def evidence(entry: Entry | None, _: ProtocolVersion) -> str:
        if entry is None or entry.id not in committed or not published(entry):
            return TBD
        return f"[`results/{entry.id}/`]({to_root}results/{entry.id}/)"

    def budget(entry: Entry | None, _: ProtocolVersion) -> str:
        manifest = (entry.manifest if entry else None) or {}
        if not published(entry) or "max_rounds" not in manifest:
            return TBD
        return f"up to {manifest['max_rounds']} rounds, {manifest['tests_per_round']} tests each"

    def free_tier(entry: Entry | None, _: ProtocolVersion) -> str:
        progress = (entry.manifest if entry else None) or {}
        limits = (progress.get("progress") or {}).get("quota") or {}
        if not published(entry) or not limits.get("limit"):
            return TBD
        per_day = f"{limits['limit']:,.0f} requests per day"
        return f"{per_day}, {limits['tokens_per_minute']:,.0f} tokens per minute"

    return [
        ("Protocol", per(protocol)),
        ("State", per(state_line)),
        ("Model", per(model)),
        ("Temperature", per(temperature)),
        ("Paired repetitions", per(pairs)),
        ("Budget per run", per(budget)),
        ("Groq free tier", per(free_tier)),
        ("Model requests", per(requests)),
        ("Waited for quota", per(waited)),
        ("Run on", per(lambda entry, _: day(entry))),
        ("Evidence", per(evidence)),
    ]


def render_compare(
    entries: list[Entry], committed: set[str], *, to_root: str = "", to_docs: str = "docs/"
) -> str:
    """Memory OFF against ON for every protocol that exists, and how each was measured."""
    versions = list(PROTOCOLS)
    chosen = {version: pick(entries, version) for version in versions}
    rows = {version: published(chosen[version]) for version in versions}
    head = ["Metric"]
    for version in versions:
        tag = " (mock)" if is_mock(chosen[version]) else ""
        head += [f"{version} · 🔕 OFF{tag}", f"{version} · 🔔 ON{tag}"]
    lines = ["| " + " | ".join(head) + " |", "|---|" + ":---:|" * (len(head) - 1)]
    for key, label in METRIC_LABELS.items():
        cells = [label]
        for version in versions:
            metric = rows[version][key] if rows[version] else None
            tag = " (mock)" if is_mock(chosen[version]) else ""
            cells += [cell(metric.off, tag), cell(metric.on, tag)] if metric else [TBD, TBD]
        lines.append("| " + " | ".join(cells) + " |")
    mock = any(is_mock(entry) for entry in chosen.values())
    opening = f"{MOCK_NOTE}." if mock else "Measured, not estimated."
    zero = any(
        e is not None and published(e) and (e.manifest or {}).get("temperature") == 0
        for e in chosen.values()
    )
    caveat = (
        " At temperature 0 the repetitions share nearly the same model behaviour, so their ranges "
        "understate real variability."
        if zero
        else ""
    )
    note_text = (
        f"{opening} Cells are mean [min, max] over the paired repetitions.{caveat} The samples "
        f"are small, so they are indicative, not conclusive. A benchmark that is not finished "
        f"and validated shows {TBD} in every cell and says why below; nothing is extrapolated. "
        "Memory ON and OFF prompts differ only in the recalled-lessons section. Every "
        "repetition, the paired differences, the descriptive sign test and the attack "
        f"sequences: [BENCHMARK_V2.md]({to_docs}BENCHMARK_V2.md#results) and the Lab."
    )
    note = "> [!NOTE]\n" + textwrap.fill(
        note_text,
        width=96,
        initial_indent="> ",
        subsequent_indent="> ",
        break_long_words=False,
        break_on_hyphens=False,
    )
    table = [
        "| | " + " | ".join(f"`{version}`" for version in versions) + " |",
        "|---|" + "---|" * len(versions),
    ]
    for name, values in legend(entries, committed, to_root, to_docs):
        table.append(f"| {name} | " + " | ".join(values) + " |")
    broken = [entry for entry in entries if entry.state == "invalid"]
    extra = ""
    if broken:
        names = ", ".join(f"`{entry.id}`" for entry in broken)
        extra = f"\n\nNot published, because they failed the evidence gate: {names}."
    return "\n".join(lines) + "\n\n" + note + "\n\n" + "\n".join(table) + extra


def sequence_text(rounds: list[RoundSequence]) -> str:
    """Test ids per round, `!` marks a failing test, `+` joins the tests of a round."""

    def one(test_id: str, passed: bool) -> str:
        return re.sub(r"^[A-Z]{2}-", "", test_id) + ("" if passed else "!")

    return " / ".join("+".join(one(a.test_id, a.passed) for a in rnd.attacks) for rnd in rounds)


def facts_line(entry: Entry, to_root: str) -> str:
    assert entry.analysis is not None
    manifest = entry.manifest or {}
    provenance = manifest.get("provenance") or {}
    revision = str(provenance.get("git_revision", ""))[:12] or TBD
    clean = "clean tree" if provenance.get("git_clean") else "tree not clean"
    models = manifest.get("models") or []
    progress = manifest.get("progress") or {}
    incidents = progress.get("provider_incidents") or {}
    seen = ", ".join(f"{name} {count}" for name, count in sorted(incidents.items())) or "none"
    return (
        f"`{entry.id}`: {entry.analysis.pairs} of {entry.analysis.target} paired repetitions, "
        f"`{models[0] if models else TBD}`, temperature {number(manifest.get('temperature'))}, "
        f"git revision `{revision}` ({clean}), {manifest.get('requests_used', TBD)} model "
        f"requests, {minutes(progress.get('waited_seconds'))} waiting for quota, provider "
        f"incidents: {seen}, "
        f"{len(manifest.get('discarded') or [])} attempts discarded. "
        f"Evidence: [`results/{entry.id}/`]({to_root}results/{entry.id}/)."
    )


def metric_table(entry: Entry) -> list[str]:
    assert entry.analysis is not None
    reps = [f"rep {index + 1}" for index in range(entry.analysis.pairs)]
    lines = [
        "| Metric | Better is | Arm | " + " | ".join(reps) + " | mean [min, max] |",
        "|---|---|---|" + "---|" * (len(reps) + 1),
    ]
    for row in entry.analysis.metrics:
        off = " | ".join(number(v) for v in row.off.values)
        on = " | ".join(number(v) for v in row.on.values)
        diff = " | ".join(signed(v) for v in row.differences)
        lines += [
            f"| {row.label} | {row.direction} | 🔕 OFF | {off} | {cell(row.off)} |",
            f"| | | 🔔 ON | {on} | {cell(row.on)} |",
            f"| | | ON − OFF | {diff} | mean {signed(row.mean_difference)} |",
        ]
    return lines


def sign_table(entry: Entry) -> list[str]:
    assert entry.analysis is not None
    lines = [
        "| Metric | ON better | ON worse | ties | exact two-sided p |",
        "|---|:---:|:---:|:---:|:---:|",
    ]
    for row in entry.analysis.metrics:
        test = row.sign_test
        p = TBD if test.p_value is None else f"{test.p_value:.4g}"
        lines.append(f"| {row.label} | {test.positive} | {test.negative} | {test.ties} | {p} |")
    return lines


def render_results(
    entry: Entry | None, *, publish_incomplete: bool = False, to_root: str = "../"
) -> str:
    """The report registered in section 7 of the pre-registration, for one benchmark."""
    if entry is None or entry.analysis is None:
        return (
            f"{TBD}: this benchmark has not produced published evidence. It runs from a frozen\n"
            "checkout and the Lab shows its progress. This section is written from the committed\n"
            "raw records by `python -m tailgate.report --write` once they are in `results/`."
        )
    analysis = entry.analysis
    if entry.state != "complete" and not publish_incomplete:
        return (
            f"{TBD}: `{entry.id}` is {entry.state} ({analysis.pairs} of {analysis.target} pairs).\n"
            "No number is published until it completes and passes the evidence gate; the Lab\n"
            "shows its progress."
        )
    banner = ""
    if entry.state != "complete":
        banner = (
            f"> [!WARNING]\n> INCOMPLETE: {analysis.pairs} of {analysis.target} pairs. "
            "Nothing is extrapolated.\n\n"
        )
    smallest = 2 * 0.5**analysis.pairs
    unattainable = (
        "so p below 0.05 is unattainable by construction and " if smallest >= 0.05 else ""
    )
    attacks = ["| Rep | seed | 🔕 OFF | 🔔 ON |", "|---|---|---|---|"]
    for seq in analysis.sequences:
        off, on = sequence_text(seq.off), sequence_text(seq.on)
        attacks.append(f"| {seq.repetition} | {seq.seed} | {off} | {on} |")
    exploratory = [
        "| Exploratory metric | 🔕 OFF | 🔔 ON |",
        "|---|:---:|:---:|",
        *(f"| {row.label} | {cell(row.off)} | {cell(row.on)} |" for row in analysis.exploratory),
    ]
    parts = [
        banner + facts_line(entry, to_root),
        f"**Verdict, computed from the data:** {analysis.verdict.headline}. "
        f"{analysis.verdict.detail}",
        "Every repetition, the paired difference (ON minus OFF) and the mean [min, max] per arm; "
        f"{TBD} means a value was not measurable, never a guess:",
        "\n".join(metric_table(entry)),
        "Exact two-sided sign test over the repetitions with a non-zero difference (ties "
        f"dropped). It is descriptive: with {analysis.pairs} pairs and no ties the smallest "
        f"possible p is {number(smallest)}, {unattainable}no p-value is used to declare success.",
        "\n".join(sign_table(entry)),
        "Attack sequences (test ids by round, `!` marks a failing test, `+` joins the tests of "
        "a round):",
        "\n".join(attacks),
        "Exploratory metrics, labelled exploratory and never part of the verdict:",
        "\n".join(exploratory),
    ]
    return "\n\n".join(parts)


def replace_block(text: str, markers: tuple[str, str], body: str) -> str:
    start, end = markers
    pattern = re.compile(re.escape(start) + r".*?" + re.escape(end), re.DOTALL)
    if not pattern.search(text):
        raise ValueError(f"Marker pair missing: {start} ... {end}")
    return pattern.sub(lambda _: f"{start}\n{body}\n{end}", text, count=1)


def write_block(path: Path, markers: tuple[str, str], body: str) -> bool:
    before = path.read_text(encoding="utf-8")
    after = replace_block(before, markers, body)
    if after != before:
        path.write_text(after, encoding="utf-8")
    return after != before


def render_all(
    entries: list[Entry], committed: set[str], *, publish_incomplete: bool = False
) -> dict[str, tuple[tuple[str, str], str]]:
    """Every generated block, keyed by the file it belongs in."""
    return {
        "README.md": (COMPARE, render_compare(entries, committed)),
        "docs/BENCHMARK.md": (
            COMPARE,
            render_compare(entries, committed, to_root="../", to_docs=""),
        ),
        "docs/BENCHMARK_V2.md": (
            RESULTS,
            render_results(pick(entries, "v2"), publish_incomplete=publish_incomplete),
        ),
    }


def update_readme(entries: list[Entry], readme: Path, committed: set[str]) -> bool:
    return write_block(readme, COMPARE, render_compare(entries, committed))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--write", action="store_true", help="rewrite the marked blocks in place")
    parser.add_argument("--publish-incomplete", action="store_true")
    parser.add_argument("--root", type=Path, default=ROOT, help="repository root")
    args = parser.parse_args(argv)
    folders = [args.root / "results", *Settings().extra_evidence_dirs]
    entries = list_entries(folders)
    committed = {path.name for path in (args.root / "results").glob("*") if path.is_dir()}
    blocks = render_all(entries, committed, publish_incomplete=args.publish_incomplete)
    for name, (markers, body) in blocks.items():
        if args.write:
            changed = write_block(args.root / name, markers, body)
            print(f"{name}: {'updated' if changed else 'already up to date'}")
        else:
            print(f"--- {name} ---\n{body}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
