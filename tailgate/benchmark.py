"""Paired synthetic experiment. Scripted runs test plumbing, not model improvement.

Metrics use ticketing attack executions (not hypothetical Swarm outputs):
* known_failure_modes: distinct supported test IDs observed failing.
* failure_detection_rate: failing attack executions / all attack executions.
* repeated_failed_approaches: additional failures of the same (test ID, strategy set).
* valid_executable_tests: count of selected catalog tests actually executed.
* regression_tests_passed: passing final re-executions of previously selected tests.
* rounds_required: earliest round after which EVERY domain catalog test has been selected
  and its latest regression passed; null means not reached within budget.
* cross_domain_transfer: distinct tests failing in the first attack round whose class
  occurs in actually recalled experiences from another domain.

Aggregate cells report mean [minimum, maximum]; if any repetition did not reach
all-pass coverage, rounds_required remains null (TBD), rather than hiding censoring.

Evidence classes, recorded in every manifest and enforced before any number is published:
* real-model: a live Groq model and a live Hindsight bank. The only class that may reach the README.
* mock-transport: the real client code against a scripted stand-in server (pipeline rehearsal).
* scripted: the offline fixtures. Neither of the last two is ever evidence of improvement.
"""

import argparse
import hashlib
import json
import re
import statistics
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field

from tailgate.config import Settings
from tailgate.llm.base import LLM
from tailgate.llm.groq import GroqLLM
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.base import Memory
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.null import NullMemory
from tailgate.memory.scripted import ScriptedMemory
from tailgate.models import Decision, Run, timestamp
from tailgate.orchestrator import Orchestrator
from tailgate.verifier.catalog import catalog

METRIC_LABELS = {
    "known_failure_modes": "Known failure modes discovered",
    "failure_detection_rate": "Failure detection rate",
    "repeated_failed_approaches": "Repeated failed approaches",
    "valid_executable_tests": "Valid executable tests",
    "regression_tests_passed": "Regression tests passed",
    "rounds_required": "Rounds required",
    "cross_domain_transfer": "Cross-domain lesson transfer",
}
Evidence = Literal["real-model", "mock-transport", "scripted"]
MIN_REAL_PAIRS = 5


class BenchmarkRequest(BaseModel):
    provider: Literal["scripted", "groq"] = "scripted"
    repetitions: int = Field(default=5, ge=1, le=20)
    seed: int = Field(default=42, ge=0, le=2**31 - 21)
    attempts: int = Field(default=3, ge=1, le=5)


@dataclass(frozen=True)
class Backends:
    """Where a benchmark gets its model and memory; `evidence` says what its numbers mean."""

    evidence: Evidence
    memory_backend: Literal["hindsight", "scripted"]
    make_llm: Callable[[int], LLM]
    make_memory: Callable[[str], Memory]


def default_backends(provider: str, settings: Settings) -> Backends:
    if provider == "groq":
        return Backends(
            "real-model",
            "hindsight",
            lambda seed: GroqLLM(settings, seed=seed),
            lambda bank: HindsightMemory(bank, settings),
        )
    return Backends(
        "scripted", "scripted", lambda seed: ScriptedLLM(), lambda bank: ScriptedMemory()
    )


def metrics(run: Run) -> dict[str, float | int | None]:
    executions = [result for round_ in run.rounds for result in round_.results]
    failures = [result for result in executions if not result.passed]
    approaches = [(r.test_id, tuple(sorted(r.countermeasures))) for r in failures]
    supported = {spec.id for spec in catalog(run.request.domain)}
    seen: set[str] = set()
    rounds_required = None
    for round_ in run.rounds:
        seen.update(result.test_id for result in round_.results)
        if supported <= seen and all(r.passed for r in round_.regression):
            rounds_required = round_.number
            break
    classes = {
        lesson.get("failure_class")
        for lesson in run.lessons
        if lesson.get("domain") != run.request.domain
    }
    first_failures = run.rounds[0].results if run.rounds else []
    return {
        "known_failure_modes": len({r.test_id for r in failures}),
        "failure_detection_rate": len(failures) / len(executions) if executions else 0,
        "repeated_failed_approaches": len(approaches) - len(set(approaches)),
        "valid_executable_tests": len(executions),
        "regression_tests_passed": sum(r.passed for r in run.final_regression),
        "rounds_required": rounds_required,
        "cross_domain_transfer": len(
            {r.test_id for r in first_failures if not r.passed and r.failure_class in classes}
        ),
    }


def aggregate(records: list[Run]) -> dict[str, dict[str, float] | None]:
    derived = [metrics(record) for record in records]
    result: dict[str, dict[str, float] | None] = {}
    for key in METRIC_LABELS:
        values = [entry[key] for entry in derived]
        result[key] = (
            {"mean": statistics.mean(values), "min": min(values), "max": max(values)}
            if values and all(value is not None for value in values)
            else None
        )
    return result


def validate_pair(off: Run, on: Run, real: bool = False) -> None:
    off_request = off.request.model_dump(exclude={"memory"})
    on_request = on.request.model_dump(exclude={"memory"})
    if off_request != on_request or off.request.memory or not on.request.memory:
        raise ValueError("Unfair benchmark: paired settings must differ only in memory")
    if off.model != on.model or off.source != on.source:
        raise ValueError("Unfair benchmark: models/providers differ")
    if real:
        for run in (off, on):
            if (
                run.source != "groq"
                or run.model == "scripted"
                or run.status != "completed"
                or run.errors
                or any(event.data.get("model", run.model) != run.model for event in run.events)
            ):
                raise ValueError("Real benchmark needs complete, error-free, same-model records")
        if not on.lessons:
            raise ValueError("Memory ON benchmark recalled no seeding evidence")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run_pair(
    identifier: str,
    folder: Path,
    request: BenchmarkRequest,
    backends: Backends,
    repetition: int,
    attempt: int,
) -> dict[str, str]:
    """One paired repetition: seed memory on e-commerce, then evaluate ticketing, per arm."""
    seed = request.seed + repetition
    pair: dict[str, str] = {}
    targets: dict[str, Run] = {}
    for arm in ("off", "on"):
        memory = backends.make_memory(f"tg-bench-{identifier}-{repetition}-{attempt}-{arm}")
        llm = backends.make_llm(seed)
        try:
            if isinstance(memory, HindsightMemory):
                memory.create_bank()
            orchestrator = Orchestrator(llm, memory if arm == "on" else NullMemory())
            source = orchestrator.run(
                Decision(
                    decision="Launch a festival flash sale with a large burst of orders.",
                    domain="ecommerce",
                    provider=request.provider,
                    memory=arm == "on",
                    seed=seed,
                )
            )
            (folder / f"{repetition}-{arm}-ecommerce.json").write_text(
                source.model_dump_json(indent=2) + "\n"
            )
            if source.status != "completed" or source.errors:
                raise ValueError("E-commerce seeding did not complete successfully")
            target = orchestrator.run(
                Decision(
                    decision="Launch a ticket platform holding seats while customers pay.",
                    domain="ticketing",
                    provider=request.provider,
                    memory=arm == "on",
                    seed=seed,
                )
            )
            filename = f"{repetition}-{arm}-ticketing.json"
            (folder / filename).write_text(target.model_dump_json(indent=2) + "\n")
            targets[arm] = target
            pair[arm] = filename
        finally:
            try:
                if isinstance(memory, HindsightMemory):
                    memory.delete_bank()
            finally:
                memory.close()
                llm.close()
    validate_pair(targets["off"], targets["on"], real=backends.evidence != "scripted")
    return pair


def run_benchmark(
    request: BenchmarkRequest,
    settings: Settings,
    benchmark_id: str | None = None,
    backends: Backends | None = None,
) -> dict[str, object]:
    real = request.provider == "groq"
    if real and request.repetitions < MIN_REAL_PAIRS:
        raise ValueError("Real benchmarks require at least five repetitions per arm")
    if (
        real
        and backends is None
        and not (
            settings.groq_api_key.get_secret_value()
            and settings.hindsight_api_key.get_secret_value()
        )
    ):
        raise ValueError("Real benchmarks require GROQ_API_KEY and HINDSIGHT_API_KEY")
    backends = backends or default_backends(request.provider, settings)
    identifier = benchmark_id or f"{request.provider}-{uuid4().hex}"
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", identifier):
        raise ValueError("Invalid benchmark ID")
    folder = settings.results_dir / identifier
    folder.mkdir(parents=True, exist_ok=False)
    notices = {
        "real-model": "Real model on deterministic synthetic systems.",
        "mock-transport": "MOCK TRANSPORT rehearsal: scripted stand-in for Groq. "
        "Not model output and not evidence.",
        "scripted": "SCRIPTED fixture: not model output and not evidence of memory improvement.",
    }
    manifest: dict[str, object] = {
        "id": identifier,
        "created_at": timestamp(),
        "source": request.provider,
        "evidence": backends.evidence,
        "memory_backend": backends.memory_backend,
        "request": request.model_dump(),
        "status": "running",
        "temperature": 0,
        "max_rounds": 3,
        "tests_per_round": 2,
        "pairs": [],
        "discarded": [],
        "files": {},
        "summary": {},
        "notice": notices[backends.evidence],
    }
    manifest_path = folder / "manifest.json"

    def save() -> None:
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")

    def discard(repetition: int, attempt: int, exc: Exception) -> None:
        graveyard = folder / "discarded"
        graveyard.mkdir(exist_ok=True)
        for path in folder.glob(f"{repetition}-*-*.json"):
            path.rename(graveyard / f"attempt{attempt}-{path.name}")
        reason = str(exc) if isinstance(exc, ValueError) else type(exc).__name__
        discarded = manifest["discarded"]
        assert isinstance(discarded, list)
        discarded.append({"repetition": repetition, "attempt": attempt, "reason": reason[:300]})
        save()

    save()
    pairs: list[dict[str, str]] = []
    try:
        for repetition in range(request.repetitions):
            for attempt in range(1, request.attempts + 1):
                try:
                    pairs.append(
                        run_pair(identifier, folder, request, backends, repetition, attempt)
                    )
                    break
                except Exception as exc:
                    discard(repetition, attempt, exc)
                    if attempt == request.attempts:
                        raise
            manifest["pairs"] = pairs
            save()
        arms: dict[str, list[Run]] = {"off": [], "on": []}
        for pair in pairs:
            for arm, records in arms.items():
                records.append(Run.model_validate_json((folder / pair[arm]).read_text()))
        manifest["files"] = {
            name: digest(folder / name) for pair in pairs for name in sorted(pair.values())
        }
        manifest["summary"] = {arm: aggregate(records) for arm, records in arms.items()}
        manifest["status"] = "completed"
    except Exception as exc:
        manifest["status"] = "failed"
        manifest["error"] = f"Benchmark failed ({type(exc).__name__}); inspect recorded run errors."
        raise
    finally:
        manifest["completed_at"] = timestamp()
        save()
    return manifest


def validate_evidence(folder: Path, *, allow_mock: bool = False) -> dict[str, list[Run]]:
    """Reload published evidence and re-check everything a README number depends on."""
    if not folder.is_dir():
        raise ValueError("Benchmark evidence directory does not exist")
    manifest = json.loads((folder / "manifest.json").read_text())
    classes = {"real-model", "mock-transport"} if allow_mock else {"real-model"}
    backend = "hindsight" if manifest.get("evidence") == "real-model" else "scripted"
    if (
        manifest.get("source") != "groq"
        or manifest.get("evidence") not in classes
        or manifest.get("status") != "completed"
        or manifest.get("memory_backend") != backend
        or len(manifest.get("pairs", [])) < MIN_REAL_PAIRS
    ):
        raise ValueError("README metrics require completed real-model Hindsight evidence")
    files = manifest.get("files", {})
    records: dict[str, list[Run]] = {"off": [], "on": []}
    for index, pair in enumerate(manifest["pairs"]):
        loaded = {}
        for arm in records:
            path = (folder / pair[arm]).resolve()
            if path.parent != folder.resolve():
                raise ValueError("Evidence record must be inside benchmark directory")
            if files.get(pair[arm]) != digest(path):
                raise ValueError(f"Evidence record changed after the run: {pair[arm]}")
            loaded[arm] = Run.model_validate_json(path.read_text())
            if loaded[arm].request.seed != manifest["request"]["seed"] + index:
                raise ValueError("Evidence record seed does not match its repetition")
            records[arm].append(loaded[arm])
        validate_pair(loaded["off"], loaded["on"], real=True)
    return records


def update_readme(
    folder: Path, readme: Path = Path("README.md"), *, allow_mock: bool = False
) -> None:
    records = validate_evidence(folder, allow_mock=allow_mock)
    manifest = json.loads((folder / "manifest.json").read_text())
    suffix = " (mock)" if manifest["evidence"] == "mock-transport" else ""
    summary = {arm: aggregate(runs) for arm, runs in records.items()}

    def cell(arm: str, key: str) -> str:
        value = summary[arm][key]
        if value is None:
            return "`TBD`"
        return f"{value['mean']:.3g} [{value['min']:.3g}, {value['max']:.3g}]{suffix}"

    text = readme.read_text()
    for key, label in METRIC_LABELS.items():
        pattern = rf"^\| {re.escape(label)} \|.*$"
        replacement = f"| {label} | {cell('off', key)} | {cell('on', key)} |"
        text, count = re.subn(pattern, replacement, text, count=1, flags=re.MULTILINE)
        if count != 1:
            raise ValueError(f"README metric row missing: {label}")
    readme.write_text(text)


def describe(manifest: dict[str, object]) -> str:
    summary = manifest["summary"]
    assert isinstance(summary, dict)
    lines = [f"{manifest['id']}  evidence={manifest['evidence']}  status={manifest['status']}"]
    for key, label in METRIC_LABELS.items():
        cells = []
        for arm in ("off", "on"):
            value = summary[arm][key]
            cells.append(
                "TBD"
                if value is None
                else f"{value['mean']:.3g} [{value['min']:.3g}, {value['max']:.3g}]"
            )
        lines.append(f"  {label:<34} OFF {cells[0]:<22} ON {cells[1]}")
    pairs, discarded = manifest["pairs"], manifest["discarded"]
    assert isinstance(pairs, list) and isinstance(discarded, list)
    lines.append(f"  pairs accepted: {len(pairs)}  attempts discarded: {len(discarded)}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    parser.add_argument("--provider", choices=["scripted", "groq"], default="scripted")
    parser.add_argument("--repetitions", type=int, default=5)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--attempts", type=int, default=3, help="tries per repetition")
    parser.add_argument("--benchmark-id", help="Name for a new run")
    parser.add_argument("--evidence", help="Use existing results/<ID> instead of running")
    parser.add_argument("--validate", action="store_true", help="Re-validate evidence only")
    parser.add_argument("--update-readme", action="store_true")
    parser.add_argument("--readme", type=Path, default=Path("README.md"))
    args = parser.parse_args(argv)
    settings = Settings()
    try:
        if args.evidence:
            folder = settings.results_dir / args.evidence
        else:
            manifest = run_benchmark(
                BenchmarkRequest(
                    provider=args.provider,
                    repetitions=args.repetitions,
                    seed=args.seed,
                    attempts=args.attempts,
                ),
                settings,
                args.benchmark_id,
            )
            print(describe(manifest))
            folder = settings.results_dir / str(manifest["id"])
        if args.validate or args.update_readme:
            validate_evidence(folder)
            print(f"validated: {folder}")
        if args.update_readme:
            update_readme(folder, args.readme)
            print(f"updated metric rows in {args.readme}")
    except (ValueError, FileNotFoundError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
