"""Paired synthetic experiment. Scripted runs test plumbing, not model improvement.

Protocol per repetition (identical settings in both arms, only the recalled-lessons section of
the Nemesis prompt differs):
  1. Memory ON arm: an e-commerce run seeds a fresh disposable memory bank with verified lessons.
  2. Memory ON arm: the ticketing run, which may recall those lessons.
  3. Memory OFF arm: the same ticketing run with no memory at all (it needs no seeding).
Swarm narration and LLM reflection are off, so only the Strategist and Nemesis call the model, and a
run ends early once every catalog test has run and passed. These choices exist to fit the Groq free
tier (about 100 requests per day, 8,000 tokens per minute); they apply equally to both arms.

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

Progress is persisted after every event, so an interrupted run resumes where it stopped.
"""

import argparse
import hashlib
import json
import re
import signal
import statistics
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field

from tailgate.agents.historian import Historian
from tailgate.config import Settings
from tailgate.llm.base import LLM
from tailgate.llm.groq import GroqLLM
from tailgate.llm.pacer import Pacer
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.base import Memory
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.null import NullMemory
from tailgate.memory.scripted import ScriptedMemory
from tailgate.models import Decision, Run, timestamp
from tailgate.orchestrator import Orchestrator, discoveries
from tailgate.protocol import PROTOCOLS, Protocol, ProtocolVersion
from tailgate.provenance import REVISION, code_provenance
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
DECISIONS = {
    "ecommerce": "Launch a festival flash sale with a large burst of orders.",
    "ticketing": "Launch a ticket platform holding seats while customers pay.",
}
Evidence = Literal["real-model", "mock-transport", "scripted"]
MIN_REAL_PAIRS = 5
RESERVE_REQUESTS = 15
MEMORY_EVENTS = {"recalled", "retained", "memory_op"}
NOTE_START, NOTE_END = "<!-- benchmark-note:start -->", "<!-- benchmark-note:end -->"
UNMEASURED_WARNING = re.compile(
    r"> \[!WARNING\]\n> Nothing in this table has been measured yet\.[^\n]*\n"
)


class BenchmarkRequest(BaseModel):
    provider: Literal["scripted", "groq"] = "scripted"
    repetitions: int = Field(default=5, ge=1, le=20)
    seed: int = Field(default=42, ge=0, le=2**31 - 21)
    attempts: int = Field(default=3, ge=1, le=5)
    protocol: ProtocolVersion = "v1"


def registered_request(protocol: Protocol) -> BenchmarkRequest:
    """The one request a protocol was pre-registered with (v1 predates registration)."""
    return BenchmarkRequest(
        provider="groq",
        repetitions=protocol.repetitions,
        seed=protocol.seed,
        attempts=3,
        protocol=protocol.version,
    )


@dataclass(frozen=True)
class Backends:
    """Where a benchmark gets its model and memory; `evidence` says what its numbers mean."""

    evidence: Evidence
    memory_backend: Literal["hindsight", "scripted"]
    make_llm: Callable[[int], LLM]
    make_memory: Callable[[str], Memory]
    pacer: Pacer | None = None


def default_backends(
    provider: str,
    settings: Settings,
    pacer: Pacer | None = None,
    protocol: Protocol = PROTOCOLS["v1"],
) -> Backends:
    if provider == "groq":
        return Backends(
            "real-model",
            "hindsight",
            lambda seed: GroqLLM(
                settings, seed=seed, temperature=protocol.temperature, pacer=pacer
            ),
            lambda bank: HindsightMemory(bank, settings),
            pacer,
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
            if run.request.swarm or run.request.reflect:
                raise ValueError("Benchmark protocol: Swarm narration and reflection are off")
        if not on.lessons:
            raise ValueError("Memory ON benchmark recalled no seeding evidence")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def decision_for(domain: str, request: BenchmarkRequest, seed: int, memory: bool) -> Decision:
    return Decision(
        decision=DECISIONS[domain],
        domain=domain,  # type: ignore[arg-type]
        provider=request.provider,
        memory=memory,
        seed=seed,
        swarm=False,
        reflect=False,
        protocol=request.protocol,
    )


def replay_retention(record: Run, memory: Memory) -> None:
    """Re-store a finished seeding run's verified lessons; ids are stable, so this is idempotent."""
    historian = Historian(memory)
    found = discoveries([result for round_ in record.rounds for result in round_.results])
    for test_id, failure in found.items():
        fixed = next(
            (r for r in record.final_regression if r.test_id == test_id and r.passed), None
        )
        historian.retain_verified(record.id, failure, fixed)
    # Restoring a bank after an interruption is not an operation of any recorded run.
    memory.drain_operations()


def run_to_completion(
    path: Path,
    decision: Decision,
    backends: Backends,
    memory: Memory,
    checkpoint: Callable[[Path, Run], None],
) -> Run:
    """Run one benchmark run, continuing a partly recorded one and persisting after every event."""
    record: Run | None = None
    if path.is_file():
        previous = Run.model_validate_json(path.read_text())
        if previous.request == decision:
            if previous.status in {"completed", "failed"}:
                return previous
            record = previous
    llm = backends.make_llm(decision.seed)
    try:
        record = record or Run(request=decision, source=llm.source, model=llm.model)
        return Orchestrator(llm, memory).run(
            decision, record, on_event=lambda event: checkpoint(path, record)
        )
    finally:
        llm.close()


def run_pair(
    identifier: str,
    folder: Path,
    request: BenchmarkRequest,
    backends: Backends,
    repetition: int,
    attempt: int,
    checkpoint: Callable[[Path, Run], None],
) -> dict[str, str]:
    """One paired repetition: seed memory on e-commerce, then ticketing with memory ON and OFF."""
    seed = request.seed + repetition
    names = {
        "seed": f"{repetition}-on-ecommerce.json",
        "on": f"{repetition}-on-ticketing.json",
        "off": f"{repetition}-off-ticketing.json",
    }
    memory = backends.make_memory(f"tg-bench-{identifier}-{repetition}-{attempt}-on")
    try:
        if isinstance(memory, HindsightMemory):
            memory.reset_bank()
        seeded = folder / names["seed"]
        if seeded.is_file() and Run.model_validate_json(seeded.read_text()).status == "completed":
            replay_retention(Run.model_validate_json(seeded.read_text()), memory)
        plan = (
            ("seed", "ecommerce", True, memory),
            ("on", "ticketing", True, memory),
            ("off", "ticketing", False, NullMemory()),
        )
        runs: dict[str, Run] = {}
        for key, domain, memory_on, arm_memory in plan:
            decision = decision_for(domain, request, seed, memory_on)
            runs[key] = run_to_completion(
                folder / names[key], decision, backends, arm_memory, checkpoint
            )
            if key == "seed" and (runs[key].status != "completed" or runs[key].errors):
                raise ValueError("E-commerce seeding did not complete successfully")
    finally:
        try:
            if isinstance(memory, HindsightMemory):
                memory.delete_bank()
        finally:
            memory.close()
    validate_pair(runs["off"], runs["on"], real=backends.evidence != "scripted")
    return names


def find_unfinished(results_dir: Path, request: BenchmarkRequest) -> str | None:
    """The newest paused or interrupted benchmark started with exactly this request."""
    found: list[tuple[str, str]] = []
    for path in results_dir.glob("*/manifest.json"):
        try:
            manifest = json.loads(path.read_text())
        except (OSError, ValueError):
            continue
        if manifest.get("request") == request.model_dump() and manifest.get("status") in {
            "running",
            "paused",
        }:
            found.append((str(manifest.get("created_at")), str(manifest["id"])))
    return max(found)[1] if found else None


def run_benchmark(
    request: BenchmarkRequest,
    settings: Settings,
    benchmark_id: str | None = None,
    backends: Backends | None = None,
    resume: bool = False,
    provenance: dict[str, object] | None = None,
) -> dict[str, object]:
    real = request.provider == "groq"
    protocol = PROTOCOLS[request.protocol]
    if real and request.repetitions < MIN_REAL_PAIRS:
        raise ValueError("Real benchmarks require at least five repetitions per arm")
    if real and protocol.registration and request != registered_request(protocol):
        raise ValueError(
            f"Protocol {protocol.version} is pre-registered and runs only with "
            f"{registered_request(protocol).model_dump()}"
        )
    if (
        real
        and backends is None
        and not (
            settings.groq_api_key.get_secret_value()
            and settings.hindsight_api_key.get_secret_value()
        )
    ):
        raise ValueError("Real benchmarks require GROQ_API_KEY and HINDSIGHT_API_KEY")
    identifier = benchmark_id or f"{request.provider}-{uuid4().hex}"
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", identifier):
        raise ValueError("Invalid benchmark ID")
    folder = settings.results_dir / identifier
    manifest_path = folder / "manifest.json"
    manifest: dict[str, object]
    code = provenance if provenance is not None else code_provenance()
    registration = protocol.registration_digest()

    def save() -> None:
        pacer = backends.pacer if backends else None
        progress = manifest["progress"]
        assert isinstance(progress, dict)
        if pacer is not None:
            progress["requests_this_session"] = pacer.requests
            progress["quota"] = pacer.snapshot()
            progress["waited_seconds"] = round(pacer.waited)
            progress["provider_incidents"] = dict(pacer.incidents)
            manifest["requests_used"] = int(manifest["requests_before"]) + pacer.requests  # type: ignore[call-overload]
        manifest["updated_at"] = timestamp()
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")

    def announce(message: str) -> None:
        print(message, flush=True)
        progress = manifest["progress"]
        assert isinstance(progress, dict)
        progress["waiting"] = message
        save()

    if backends is None:
        pacer = (
            Pacer(
                reserve=RESERVE_REQUESTS,
                state_path=settings.runs_dir / "groq-quota.json",
                announce=announce,
            )
            if real
            else None
        )
        backends = default_backends(request.provider, settings, pacer, protocol)
    if backends.evidence == "real-model" and protocol.registration:
        if not (REVISION.fullmatch(str(code.get("git_revision"))) and code.get("git_clean")):
            raise ValueError(
                f"Protocol {protocol.version} evidence must come from a clean, committed checkout "
                "(run it from a git worktree pinned at the registered commit)"
            )
    if resume:
        manifest = json.loads(manifest_path.read_text())
        if manifest.get("request") != request.model_dump():
            raise ValueError("Resume needs the same benchmark request as the original run")
        recorded = manifest.get("provenance", {}).get("git_revision")
        if recorded and recorded != code.get("git_revision"):
            raise ValueError("Resume needs the same code revision as the original run")
        manifest["status"] = "running"
        manifest["requests_before"] = manifest.get("requests_used", 0)
    else:
        folder.mkdir(parents=True, exist_ok=False)
        notices = {
            "real-model": "Real model on deterministic synthetic systems.",
            "mock-transport": "MOCK TRANSPORT rehearsal: scripted stand-in for Groq. "
            "Not model output and not evidence.",
            "scripted": "SCRIPTED fixture: not model output and not evidence of improvement.",
        }
        manifest = {
            "id": identifier,
            "created_at": timestamp(),
            "source": request.provider,
            "evidence": backends.evidence,
            "memory_backend": backends.memory_backend,
            "request": request.model_dump(),
            "protocol_version": protocol.version,
            "status": "running",
            "temperature": protocol.temperature,
            "nemesis_guidance": protocol.nemesis_guidance,
            "provenance": {**code, "preregistration_sha256": registration},
            "max_rounds": 3,
            "tests_per_round": 2,
            "models": settings.groq_models if real else [],
            "protocol": {
                "seeding": "Memory ON arm only, e-commerce",
                "swarm": False,
                "reflect": False,
                "early_stop": "once every catalog test has run and passed",
                "reserve_requests": RESERVE_REQUESTS,
            },
            "pairs": [],
            "discarded": [],
            "files": {},
            "summary": {},
            "notice": notices[backends.evidence],
            "in_progress": None,
            "requests_before": 0,
            "requests_used": 0,
            "progress": {"waiting": None},
        }
    progress = manifest["progress"]
    pairs: list[dict[str, str]] = manifest["pairs"]  # type: ignore[assignment]
    discarded: list[dict[str, object]] = manifest["discarded"]  # type: ignore[assignment]
    assert isinstance(progress, dict)

    def checkpoint(path: Path, record: Run) -> None:
        path.write_text(record.model_dump_json(indent=2) + "\n")
        progress["waiting"] = None
        save()

    def discard(repetition: int, attempt: int, exc: Exception) -> None:
        graveyard = folder / "discarded"
        graveyard.mkdir(exist_ok=True)
        for path in folder.glob(f"{repetition}-*-*.json"):
            path.rename(graveyard / f"attempt{attempt}-{path.name}")
        reason = str(exc) if isinstance(exc, ValueError) else type(exc).__name__
        discarded.append({"repetition": repetition, "attempt": attempt, "reason": reason[:300]})
        manifest["in_progress"] = {"repetition": repetition, "attempt": attempt + 1}
        save()

    def seal() -> None:
        """Checksum every accepted pair and summarise them, so partial evidence verifies too."""
        arms: dict[str, list[Run]] = {"off": [], "on": []}
        for pair in pairs:
            for arm, records in arms.items():
                records.append(Run.model_validate_json((folder / pair[arm]).read_text()))
        manifest["files"] = {
            name: digest(folder / name) for pair in pairs for name in sorted(pair.values())
        }
        manifest["summary"] = {arm: aggregate(records) for arm, records in arms.items()}

    save()
    try:
        for repetition in range(len(pairs), request.repetitions):
            running = manifest.get("in_progress")
            first = running["attempt"] if running and running["repetition"] == repetition else 1
            for attempt in range(first, request.attempts + 1):
                manifest["in_progress"] = {"repetition": repetition, "attempt": attempt}
                save()
                try:
                    pairs.append(
                        run_pair(
                            identifier, folder, request, backends, repetition, attempt, checkpoint
                        )
                    )
                    break
                except Exception as exc:
                    discard(repetition, attempt, exc)
                    if attempt == request.attempts:
                        raise
            manifest["in_progress"] = None
            progress["repetitions_done"] = len(pairs)
            seal()
            save()
        seal()
        manifest["status"] = "completed"
        manifest["completed_at"] = timestamp()
    except KeyboardInterrupt:
        manifest["status"] = "paused"
        save()
        raise
    except Exception as exc:
        manifest["status"] = "failed"
        manifest["error"] = f"Benchmark failed ({type(exc).__name__}); inspect recorded run errors."
        manifest["completed_at"] = timestamp()
        save()
        raise
    save()
    return manifest


def validate_evidence(
    folder: Path, *, allow_mock: bool = False, partial: bool = False
) -> dict[str, list[Run]]:
    """Reload published evidence and re-check everything a published number depends on.

    `partial` also accepts a benchmark that is still running or paused and checks only its accepted
    pairs; the returned records are then not a finished benchmark.
    """
    if not folder.is_dir():
        raise ValueError("Benchmark evidence directory does not exist")
    manifest = json.loads((folder / "manifest.json").read_text())
    classes = {"real-model", "mock-transport"} if allow_mock else {"real-model"}
    backend = "hindsight" if manifest.get("evidence") == "real-model" else "scripted"
    statuses = {"completed", "running", "paused", "failed"} if partial else {"completed"}
    pairs = manifest.get("pairs", [])
    if (
        manifest.get("source") != "groq"
        or manifest.get("evidence") not in classes
        or manifest.get("status") not in statuses
        or manifest.get("memory_backend") != backend
        or len(pairs) < (1 if partial else MIN_REAL_PAIRS)
    ):
        raise ValueError("README metrics require completed real-model Hindsight evidence")
    version = manifest.get("protocol_version", "v1")
    if version not in PROTOCOLS or manifest["request"].get("protocol", "v1") != version:
        raise ValueError("Evidence names an unknown or inconsistent protocol version")
    protocol = PROTOCOLS[version]
    if (
        manifest.get("temperature") != protocol.temperature
        or manifest.get("nemesis_guidance", "") != protocol.nemesis_guidance
    ):
        raise ValueError(f"Evidence does not use the declared protocol {version} settings")
    if protocol.registration:
        code = manifest.get("provenance") or {}
        if manifest["request"] != registered_request(protocol).model_dump():
            raise ValueError(f"Evidence differs from the pre-registered {version} request")
        if code.get("preregistration_sha256") != protocol.registration_digest():
            raise ValueError("The pre-registration changed after the run")
        if manifest["evidence"] == "real-model" and not (
            REVISION.fullmatch(str(code.get("git_revision"))) and code.get("git_clean") is True
        ):
            raise ValueError("Evidence must come from a clean, committed checkout")
    files = manifest.get("files", {})
    records: dict[str, list[Run]] = {"off": [], "on": []}
    for index, pair in enumerate(pairs):
        loaded = {}
        for name in pair.values():
            path = (folder / name).resolve()
            if path.parent != folder.resolve():
                raise ValueError("Evidence record must be inside benchmark directory")
            if files.get(name) != digest(path):
                raise ValueError(f"Evidence record changed after the run: {name}")
        for arm in ("seed", *records):
            loaded[arm] = Run.model_validate_json((folder / pair[arm]).read_text())
            if loaded[arm].request.seed != manifest["request"]["seed"] + index:
                raise ValueError("Evidence record seed does not match its repetition")
            if loaded[arm].request.protocol != version:
                raise ValueError("Evidence record was produced under a different protocol")
        seeding = loaded["seed"]
        if (
            seeding.request.domain != "ecommerce"
            or not seeding.request.memory
            or seeding.status != "completed"
            or seeding.errors
            or not seeding.retained
        ):
            raise ValueError("Evidence seeding run is not a complete error-free e-commerce run")
        off = loaded["off"]
        if off.lessons or off.retained or any(e.kind in MEMORY_EVENTS for e in off.events):
            raise ValueError("The Memory OFF arm touched memory")
        validate_pair(off, loaded["on"], real=True)
        for arm in records:
            records[arm].append(loaded[arm])
    if manifest.get("summary") != {arm: aggregate(runs) for arm, runs in records.items()}:
        raise ValueError("The recorded summary does not match the raw records")
    return records


def readme_note(manifest: dict[str, object], records: dict[str, list[Run]]) -> str:
    """The caption printed next to the numbers: what was measured, with what, under which limits."""
    models = sorted({run.model for runs in records.values() for run in runs})
    limits = manifest.get("progress", {}).get("quota") or {}  # type: ignore[union-attr]
    quota = (
        f"{limits['limit']:,.0f} requests per day, "
        f"{limits['tokens_per_minute']:,.0f} tokens per minute"
        if limits.get("limit") and limits.get("tokens_per_minute")
        else "about 100 requests per day, 8,000 tokens per minute"
    )
    pairs = len(manifest["pairs"])  # type: ignore[arg-type]
    discarded = len(manifest["discarded"])  # type: ignore[arg-type]
    label = (
        "MOCK TRANSPORT rehearsal, not evidence: "
        if manifest["evidence"] == "mock-transport"
        else "Measured, not estimated: "
    )
    return (
        f"{NOTE_START}\n> [!NOTE]\n> {label}{', '.join(f'`{m}`' for m in models)} on the Groq free "
        f"tier ({quota}), {pairs} paired repetitions ({discarded} attempts discarded), "
        f"up to 3 rounds with 2 tests per round, temperature 0. Cells are mean "
        f"[min, max]. Repetitions share nearly the same model behaviour, so the ranges "
        f"understate real variability and the sample is indicative, not conclusive. Memory ON and "
        f"OFF prompts differ only in the recalled-lessons section. Raw records and checksums: "
        f"`results/{manifest['id']}/`. Analysis: [docs/BENCHMARK.md](docs/BENCHMARK.md).\n"
        f"{NOTE_END}\n"
    )


def update_readme(
    folder: Path, readme: Path = Path("README.md"), *, allow_mock: bool = False
) -> None:
    records = validate_evidence(folder, allow_mock=allow_mock)
    manifest = json.loads((folder / "manifest.json").read_text())
    if manifest.get("protocol_version", "v1") != "v1":
        raise ValueError("This README table is written for protocol v1 evidence only")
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
    note = readme_note(manifest, records)
    managed = re.compile(re.escape(NOTE_START) + r".*?" + re.escape(NOTE_END) + r"\n", re.DOTALL)
    for pattern in (managed, UNMEASURED_WARNING):
        text, count = pattern.subn(lambda _: note, text, count=1)
        if count:
            break
    else:
        raise ValueError("README benchmark note anchor missing")
    readme.write_text(text)


def describe(manifest: dict[str, object]) -> str:
    summary = manifest["summary"]
    assert isinstance(summary, dict)
    lines = [
        f"{manifest['id']}  evidence={manifest['evidence']}  status={manifest['status']}  "
        f"protocol={manifest.get('protocol_version', 'v1')}  temperature={manifest['temperature']}"
    ]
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
    lines.append(
        f"  pairs accepted: {len(pairs)}  attempts discarded: {len(discarded)}  "
        f"model requests: {manifest.get('requests_used', 0)}"
    )
    return "\n".join(lines)


def stop(signum: int, frame: object) -> None:
    raise KeyboardInterrupt


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    parser.add_argument("--provider", choices=["scripted", "groq"], default="scripted")
    parser.add_argument(
        "--protocol", choices=sorted(PROTOCOLS), default="v1", help="declared protocol version"
    )
    parser.add_argument("--repetitions", type=int, default=5)
    parser.add_argument("--seed", type=int, help="first seed; defaults to the protocol's seed")
    parser.add_argument("--attempts", type=int, default=3, help="tries per repetition")
    parser.add_argument("--benchmark-id", help="Name for a new run")
    parser.add_argument("--fresh", action="store_true", help="Do not resume an unfinished run")
    parser.add_argument("--evidence", help="Use existing results/<ID> instead of running")
    parser.add_argument("--validate", action="store_true", help="Re-validate evidence only")
    parser.add_argument("--update-readme", action="store_true")
    parser.add_argument("--readme", type=Path, default=Path("README.md"))
    args = parser.parse_args(argv)
    settings = Settings()
    signal.signal(signal.SIGTERM, stop)
    try:
        if args.evidence:
            folder = settings.results_dir / args.evidence
        else:
            request = BenchmarkRequest(
                provider=args.provider,
                repetitions=args.repetitions,
                seed=PROTOCOLS[args.protocol].seed if args.seed is None else args.seed,
                attempts=args.attempts,
                protocol=args.protocol,
            )
            unfinished = (
                None
                if args.fresh or args.benchmark_id
                else find_unfinished(settings.results_dir, request)
            )
            if unfinished:
                print(f"resuming unfinished benchmark {unfinished}", flush=True)
            manifest = run_benchmark(
                request, settings, unfinished or args.benchmark_id, resume=bool(unfinished)
            )
            print(describe(manifest))
            folder = settings.results_dir / str(manifest["id"])
        if args.validate or args.update_readme:
            validate_evidence(folder)
            print(f"validated: {folder}")
        if args.update_readme:
            update_readme(folder, args.readme)
            print(f"updated metric rows in {args.readme}")
    except KeyboardInterrupt:
        print("paused; run the same command again to resume where it stopped", file=sys.stderr)
        return 130
    except (ValueError, FileNotFoundError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
