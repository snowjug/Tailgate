"""Publishes every benchmark that was run, side by side, from validated evidence only.

    python -m tailgate.report                     print what would be written
    python -m tailgate.report --write             README.md, docs/BENCHMARK.md, docs/BENCHMARK_V2.md
    python -m tailgate.report --write --publish-incomplete
                                                  also list the per-repetition values of a benchmark
                                                  that stopped early, labelled incomplete (section 6
                                                  of docs/BENCHMARK_V2.md)

A number appears only for a benchmark that is complete and passed the evidence gate. One that is
unfinished, invalid or not run yet has no numbers: it is described in words, with its state and why;
nothing is extrapolated. A repetition that did not finish has no number of rounds, which is a
measured outcome and is said as one ("3 of 5 finished, median 3", tailgate/censoring.py). Only the
text between a pair of markers is replaced.
"""

import argparse
import re
import sys
import textwrap
from collections.abc import Callable, Iterable
from datetime import datetime
from pathlib import Path

from tailgate import censoring
from tailgate.benchmark import METRIC_LABELS
from tailgate.config import Settings
from tailgate.evidence import Arm, Entry, MetricRow, RoundSequence, list_entries, version_of
from tailgate.protocol import PROTOCOLS, ROOT, ProtocolVersion

COMPARE = ("<!-- benchmark-compare:start -->", "<!-- benchmark-compare:end -->")
RESULTS = ("<!-- results:start -->", "<!-- results:end -->")
# A repetition that did not finish has no number of rounds; the tables say what the dash means.
DASH = "—"
NOT_RUN = "not run yet"
NOT_PUBLISHED = "not published yet"
UNRECORDED = "not recorded"
MOCK_NOTE = "MOCK TRANSPORT rehearsal, not evidence"
MetricRows = dict[str, MetricRow]


def number(value: float | int | None) -> str:
    return DASH if value is None else f"{value:.3g}"


def signed(value: float | int | None) -> str:
    return DASH if value is None else f"{value:+.3g}"


def cell(arm: Arm, suffix: str = "") -> str:
    """Mean [min, max]; when a repetition did not finish there is no mean, and the cell says how
    many did (a censored mean is never a number)."""
    if arm.mean is None or arm.minimum is None or arm.maximum is None:
        return censoring.short(arm.values) + suffix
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
        return absent(entry)


def minutes(seconds: object) -> str:
    if not isinstance(seconds, int | float):
        return UNRECORDED
    return f"{seconds:.0f} s" if seconds < 120 else f"{seconds / 60:.0f} min"


def absent(entry: Entry | None) -> str:
    """What to say where a benchmark has nothing to show: it was not run, or it is not published."""
    return NOT_RUN if entry is None else NOT_PUBLISHED


def state_line(entry: Entry | None, version: ProtocolVersion) -> str:
    if entry is None:
        return "pre-registered, not run yet" if PROTOCOLS[version].registration else NOT_RUN
    pairs = entry.analysis.pairs if entry.analysis else 0
    target = entry.analysis.target if entry.analysis else PROTOCOLS[version].repetitions
    if entry.state == "complete":
        return "complete, validated"
    if entry.state == "partial":
        return (
            f"unfinished, {pairs} of {target} pairs so far: "
            "no numbers until it is finished and validated"
        )
    return f"stopped early, {pairs} of {target} pairs: no numbers are published for it"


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
        return f"`{models[0]}`" if isinstance(models, list) and models else absent(entry)

    def temperature(entry: Entry | None, version: ProtocolVersion) -> str:
        value = (entry.manifest or {}).get("temperature") if entry else None
        if isinstance(value, int | float):
            return number(value)
        return f"{number(PROTOCOLS[version].temperature)} (registered)"

    def pairs(entry: Entry | None, version: ProtocolVersion) -> str:
        if entry is None or entry.analysis is None:
            return f"none of {PROTOCOLS[version].repetitions} yet"
        return f"{entry.analysis.pairs} of {entry.analysis.target}"

    def requests(entry: Entry | None, _: ProtocolVersion) -> str:
        used = (entry.manifest or {}).get("requests_used") if entry else None
        return str(used) if isinstance(used, int) and published(entry) else absent(entry)

    def waited(entry: Entry | None, _: ProtocolVersion) -> str:
        progress = (entry.manifest or {}).get("progress") if entry else None
        seconds = progress.get("waited_seconds") if isinstance(progress, dict) else None
        return minutes(seconds) if published(entry) else absent(entry)

    def evidence(entry: Entry | None, _: ProtocolVersion) -> str:
        if entry is None or entry.id not in committed or not published(entry):
            return absent(entry)
        return f"[`results/{entry.id}/`]({to_root}results/{entry.id}/)"

    def budget(entry: Entry | None, _: ProtocolVersion) -> str:
        manifest = (entry.manifest if entry else None) or {}
        if not published(entry) or "max_rounds" not in manifest:
            return absent(entry)
        return f"up to {manifest['max_rounds']} rounds, {manifest['tests_per_round']} tests each"

    def limits(entry: Entry | None, _: ProtocolVersion) -> str:
        progress = (entry.manifest if entry else None) or {}
        quota = (progress.get("progress") or {}).get("quota") or {}
        if not published(entry) or not quota.get("limit"):
            return absent(entry)
        per_day = f"{quota['limit']:,.0f} requests per day"
        if quota.get("tokens_per_minute"):
            return f"{per_day}, {quota['tokens_per_minute']:,.0f} tokens per minute"
        return per_day

    return [
        ("Protocol", per(protocol)),
        ("State", per(state_line)),
        ("Model", per(model)),
        ("Temperature", per(temperature)),
        ("Paired repetitions", per(pairs)),
        ("Budget per run", per(budget)),
        ("Provider limits", per(limits)),
        ("Model requests", per(requests)),
        ("Waited for quota", per(waited)),
        ("Run on", per(lambda entry, _: day(entry))),
        ("Evidence", per(evidence)),
    ]


def render_compare(
    entries: list[Entry], committed: set[str], *, to_root: str = "", to_docs: str = "docs/"
) -> str:
    """Memory OFF against ON for every protocol that has published numbers, and how every protocol
    was measured or what state it is in."""
    versions = list(PROTOCOLS)
    chosen = {version: pick(entries, version) for version in versions}
    rows = {version: published(chosen[version]) for version in versions}
    shown = [version for version in versions if rows[version] is not None]
    mock = any(is_mock(chosen[version]) for version in shown)
    lines: list[str] = []
    if shown:
        head = ["Metric"]
        for version in shown:
            tag = " (mock)" if is_mock(chosen[version]) else ""
            head += [f"{version} · 🔕 OFF{tag}", f"{version} · 🔔 ON{tag}"]
        lines = ["| " + " | ".join(head) + " |", "|---|" + ":---:|" * (len(head) - 1)]
        for key, label in METRIC_LABELS.items():
            cells = [label]
            for version in shown:
                metric = (rows[version] or {})[key]
                tag = " (mock)" if is_mock(chosen[version]) else ""
                cells += [cell(metric.off, tag), cell(metric.on, tag)]
            lines.append("| " + " | ".join(cells) + " |")
    else:
        lines = ["No benchmark has published numbers yet; the table below says where each one is."]
    opening = f"{MOCK_NOTE}." if mock else "Measured, not estimated."
    zero = any((chosen[v].manifest or {}).get("temperature") == 0 for v in shown if chosen[v])
    caveat = (
        " At temperature 0 the repetitions share nearly the same model behaviour, so their ranges "
        "understate real variability."
        if zero
        else ""
    )
    censored = any(
        censoring.has_censored(arm.values)
        for version in shown
        for metric in [(rows[version] or {})["rounds_required"]]
        for arm in (metric.off, metric.on)
    )
    rounds_note = (
        " Rounds required is how many rounds passed until every test of the scenario had been run "
        "and passed; where a repetition did not get there within the round budget it has no number "
        "of rounds, which is a measured outcome, so the cell says how many repetitions finished "
        '("3 of 5 finished, median 3") and no mean is taken over the others.'
        if censored
        else ""
    )
    note_text = (
        f"{opening} Cells are mean [min, max] over the paired repetitions.{caveat} The samples "
        f"are small, so they are indicative, not conclusive.{rounds_note} A benchmark that is not "
        "finished and validated has no numbers; its state is in the second table, and nothing is "
        "extrapolated. Memory ON and OFF prompts differ only in the recalled-lessons section. "
        "Every repetition, the paired differences, the descriptive sign test and the attack "
        f"sequences: [v2]({to_docs}BENCHMARK_V2.md#results), "
        f"[v3]({to_docs}BENCHMARK_V3.md#results) and the Lab."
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
    revision = str(provenance.get("git_revision", ""))[:12] or UNRECORDED
    clean = "clean tree" if provenance.get("git_clean") else "tree not clean"
    models = manifest.get("models") or []
    progress = manifest.get("progress") or {}
    incidents = progress.get("provider_incidents") or {}
    seen = ", ".join(f"{name} {count}" for name, count in sorted(incidents.items())) or "none"
    temperature = number(manifest.get("temperature"))
    return (
        f"`{entry.id}`: {entry.analysis.pairs} of {entry.analysis.target} paired repetitions, "
        f"`{models[0] if models else UNRECORDED}`, temperature {temperature}, "
        f"git revision `{revision}` ({clean}), {manifest.get('requests_used', UNRECORDED)} model "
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
        gap = f"mean {signed(row.mean_difference)}" if row.mean_difference is not None else DASH
        lines += [
            f"| {row.label} | {row.direction} | 🔕 OFF | {off} | {cell(row.off)} |",
            f"| | | 🔔 ON | {on} | {cell(row.on)} |",
            f"| | | ON − OFF | {diff} | {gap} |",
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
        p = "undefined" if test.p_value is None else f"{test.p_value:.4g}"
        lines.append(f"| {row.label} | {test.positive} | {test.negative} | {test.ties} | {p} |")
    return lines


def render_results(
    entry: Entry | None, *, publish_incomplete: bool = False, to_root: str = "../"
) -> str:
    """The report registered in section 7 of the pre-registration, for one benchmark."""
    if entry is None or entry.analysis is None:
        return (
            "This benchmark has not produced published evidence yet. It runs from a frozen\n"
            "checkout and the Lab shows its progress. This section is written from the committed\n"
            "raw records by `python -m tailgate.report --write` once they are in `results/`."
        )
    analysis = entry.analysis
    if entry.state != "complete" and not publish_incomplete:
        return (
            f"`{entry.id}` is {entry.state} ({analysis.pairs} of {analysis.target} pairs).\n"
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
    rounds = next(row for row in analysis.metrics if row.key == "rounds_required")
    budget = (entry.manifest or {}).get("max_rounds")
    within = f" ({budget} rounds)" if budget else ""
    off_words, on_words = censoring.short(rounds.off.values), censoring.short(rounds.on.values)
    rounds_words = (
        [
            "**Rounds required.** A repetition that did not get every test of the scenario "
            f"selected and passing within the round budget{within} has no number of rounds "
            f"({DASH} in the table): that is a measured outcome, not a missing value, and nothing "
            f"is imputed. Memory OFF: {off_words}. Memory ON: {on_words}."
        ]
        if censoring.has_censored(rounds.off.values) or censoring.has_censored(rounds.on.values)
        else []
    )
    parts = [
        banner + facts_line(entry, to_root),
        f"**Verdict, computed from the data:** {analysis.verdict.headline}. "
        f"{analysis.verdict.detail}",
        "Every repetition, the paired difference (ON minus OFF) and the mean [min, max] per arm:",
        "\n".join(metric_table(entry)),
        *rounds_words,
        "Exact two-sided sign test over the repetitions with a non-zero difference (ties "
        f"dropped). It is descriptive: with {analysis.pairs} pairs and no ties the smallest "
        f"possible p is {number(smallest)}, {unattainable}no p-value is used to declare success. "
        "The p-value is undefined when no pair differs.",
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
        "docs/BENCHMARK_V3.md": (
            RESULTS,
            render_results(pick(entries, "v3"), publish_incomplete=publish_incomplete),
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
