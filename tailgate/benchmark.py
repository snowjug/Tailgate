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
"""

import argparse
import json
import re
import statistics
from pathlib import Path
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field

from tailgate.config import Settings
from tailgate.llm.groq import GroqLLM
from tailgate.llm.scripted import ScriptedLLM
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


class BenchmarkRequest(BaseModel):
    provider: Literal["scripted", "groq"] = "scripted"
    repetitions: int = Field(default=5, ge=1, le=20)
    seed: int = Field(default=42, ge=0, le=2**31 - 21)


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


def run_benchmark(
    request: BenchmarkRequest,
    settings: Settings,
    benchmark_id: str | None = None,
) -> dict[str, object]:
    real = request.provider == "groq"
    if real and request.repetitions < 5:
        raise ValueError("Real benchmarks require at least five repetitions per arm")
    if real and not (
        settings.groq_api_key.get_secret_value() and settings.hindsight_api_key.get_secret_value()
    ):
        raise ValueError("Real benchmarks require GROQ_API_KEY and HINDSIGHT_API_KEY")
    identifier = benchmark_id or f"{request.provider}-{uuid4().hex}"
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", identifier):
        raise ValueError("Invalid benchmark ID")
    folder = settings.results_dir / identifier
    folder.mkdir(parents=True, exist_ok=False)
    manifest: dict[str, object] = {
        "id": identifier,
        "created_at": timestamp(),
        "source": request.provider,
        "memory_backend": "hindsight" if real else "scripted",
        "request": request.model_dump(),
        "status": "running",
        "temperature": 0,
        "max_rounds": 3,
        "tests_per_round": 2,
        "pairs": [],
        "summary": {},
        "notice": (
            "Real model on deterministic synthetic systems."
            if real
            else "SCRIPTED fixture: not model output and not evidence of memory improvement."
        ),
    }
    manifest_path = folder / "manifest.json"

    def save() -> None:
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")

    save()
    arms: dict[str, list[Run]] = {"off": [], "on": []}
    pairs = []
    try:
        for repetition in range(request.repetitions):
            seed = request.seed + repetition
            pair = {}
            for arm in ("off", "on"):
                memory = (
                    HindsightMemory(f"tg-bench-{identifier}-{repetition}-{arm}", settings)
                    if real
                    else ScriptedMemory()
                )
                llm = GroqLLM(settings, seed=seed) if real else ScriptedLLM()
                try:
                    if real:
                        memory.create_bank()
                    selected_memory = memory if arm == "on" else NullMemory()
                    orchestrator = Orchestrator(llm, selected_memory)
                    source_decision = Decision(
                        decision="Launch a festival flash sale with a large burst of orders.",
                        domain="ecommerce",
                        provider=request.provider,
                        memory=arm == "on",
                        seed=seed,
                    )
                    source = orchestrator.run(source_decision)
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
                    arms[arm].append(target)
                    pair[arm] = filename
                finally:
                    try:
                        if real:
                            memory.delete_bank()
                    finally:
                        memory.close()
                        llm.close()
            validate_pair(arms["off"][-1], arms["on"][-1], real=real)
            pairs.append(pair)
            manifest["pairs"] = pairs
            save()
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


def update_readme(folder: Path, readme: Path = Path("README.md")) -> None:
    if not folder.is_dir():
        raise ValueError("Benchmark evidence directory does not exist")
    manifest = json.loads((folder / "manifest.json").read_text())
    if (
        manifest.get("source") != "groq"
        or manifest.get("status") != "completed"
        or manifest.get("memory_backend") != "hindsight"
        or len(manifest.get("pairs", [])) < 5
    ):
        raise ValueError("README metrics require completed real-model Hindsight evidence")
    records: dict[str, list[Run]] = {"off": [], "on": []}
    for pair in manifest["pairs"]:
        loaded = {}
        for arm in records:
            path = (folder / pair[arm]).resolve()
            if path.parent != folder.resolve():
                raise ValueError("Evidence record must be inside benchmark directory")
            loaded[arm] = Run.model_validate_json(path.read_text())
            records[arm].append(loaded[arm])
        validate_pair(loaded["off"], loaded["on"], real=True)
    summary = {arm: aggregate(runs) for arm, runs in records.items()}

    def cell(arm: str, key: str) -> str:
        value = summary[arm][key]
        if value is None:
            return "`TBD`"
        return f"{value['mean']:.3g} [{value['min']:.3g}, {value['max']:.3g}]"

    text = readme.read_text()
    for key, label in METRIC_LABELS.items():
        pattern = rf"^\| {re.escape(label)} \|.*$"
        replacement = f"| {label} | {cell('off', key)} | {cell('on', key)} |"
        text, count = re.subn(pattern, replacement, text, count=1, flags=re.MULTILINE)
        if count != 1:
            raise ValueError(f"README metric row missing: {label}")
    readme.write_text(text)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", choices=["scripted", "groq"], default="scripted")
    parser.add_argument("--repetitions", type=int, default=5)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--update-readme", action="store_true")
    parser.add_argument("--benchmark-id", help="Existing evidence ID when updating README")
    args = parser.parse_args()
    settings = Settings()
    if args.update_readme and args.benchmark_id:
        update_readme(settings.results_dir / args.benchmark_id)
        return
    manifest = run_benchmark(
        BenchmarkRequest(provider=args.provider, repetitions=args.repetitions, seed=args.seed),
        settings,
    )
    print(json.dumps(manifest, indent=2))
    if args.update_readme:
        update_readme(settings.results_dir / str(manifest["id"]))


if __name__ == "__main__":
    main()
