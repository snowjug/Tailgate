"""A real end-to-end test of the product, through its own HTTP API.

It is not part of `make verify`: it spends real model requests and writes to a real Hindsight bank.
Each command starts a throwaway backend (its own run store, a bank named `tg-test-real-...` that
is deleted afterwards, the key's one shared request budget), posts the decisions the Studio sends,
follows every run through `GET /api/runs/{id}` to its end, and writes what happened: each record
exactly as the API returned it, and `meta.json` with the provider, the models that answered,
request counts, latencies and the revision. It is one run per world, never a benchmark.

    python -m tailgate.realtest run --out results/real-test/<id>
    python -m tailgate.realtest invalid-key --out results/real-test/<id>-invalid-key
    python -m tailgate.realtest serve   # a throwaway stack for a browser test (Ctrl-C cleans up)
    python -m tailgate.realtest ui --records <folder> --pid <backend pid> --bank <bank> --out <dir>

`ui` writes the same records and `meta.json` for the session `frontend/scripts/real-run.mjs`
drove in a browser against `serve`; run it after `serve` has stopped, so it can see that the
bank is gone. `report` prints the Markdown tables of every saved session (docs/REAL_TEST.md
quotes them), computed from the committed records:

    python -m tailgate.realtest report

The live profile (tailgate/live.py) is measured in arms of Memory OFF runs of named cases: `live`
runs one arm on a throwaway backend, `adopt` saves runs the demo backend already ran (the baseline,
made before any lever existed) from its run store and ledger, and `live-report` prints the tables
docs/REAL_TEST.md quotes for them:

    python -m tailgate.realtest live --arm lever1 --levers fresh_tests --cases devops-a \\
        --out results/real-test/phase5/<session>
    python -m tailgate.realtest adopt --arm baseline --pid <demo pid> --revision <sha> \\
        --out results/real-test/phase5/<session> ecommerce-a=<run id> ...
    python -m tailgate.realtest live-report
"""

import argparse
import json
import math
import os
import secrets
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
from collections import Counter
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from pydantic import BaseModel

from tailgate.agents import strategist
from tailgate.config import Settings
from tailgate.llm.base import LLM, StepError
from tailgate.llm.gemini import (
    BASE_URL,
    GeminiLLM,
    daily_quota_hit,
    details_of,
    error_of,
    retry_delay,
    status_name,
)
from tailgate.llm.limiter import RequestLimiter
from tailgate.llm.providers import KEY_VARIABLES
from tailgate.memory.hindsight import HindsightMemory
from tailgate.models import Decision, Strategy
from tailgate.protocol import ROOT
from tailgate.provenance import code_provenance
from tailgate.story import DEVOPS, STORY
from tailgate.verifier.catalog import Domain
from tailgate.verifier.engine import TestResult, execute

LABEL = "real model, single run, not a benchmark"
# The Studio's three worlds in order, Memory ON on one throwaway bank, then one run with Memory OFF.
SEQUENCE: list[tuple[str, str, bool]] = [
    ("ecommerce-on", "ecommerce", True),
    ("ticketing-on", "ticketing", True),
    ("devops-on", "devops", True),
    ("ecommerce-off", "ecommerce", False),
]
DECISIONS = {decision.domain: decision for decision in (*STORY, DEVOPS)}
# The live-profile measurement (Phase 5): the decisions of Memory OFF runs, by name. The `-a` cases
# are the four requests the owner's assistant sent to POST /api/runs before any lever existed
# (their records are the baseline); the rest are further decisions in the same worlds.
LIVE_CASES: dict[str, tuple[Domain, str]] = {
    "ecommerce-a": (
        "ecommerce",
        "Launch a 50% festival flash sale on our existing payment and inventory infrastructure",
    ),
    "ticketing-a": (
        "ticketing",
        "Sell 5,000 concert tickets while seats are held for 10 minutes during payment",
    ),
    "devops-a": (
        "devops",
        "Roll out a new release pipeline with canary deploys and automatic rollback on our "
        "production cluster",
    ),
    "ecommerce-b": (
        "ecommerce",
        "Run a midnight limited-stock sneaker drop on our current checkout and stock service",
    ),
    "ticketing-b": (
        "ticketing",
        "Open general sale for a 20,000-seat stadium final, holding seats for eight minutes "
        "while customers pay",
    ),
    "devops-b": (
        "devops",
        "Ship a monthly infrastructure upgrade through blue-green deploys with scheduled "
        "rollbacks across our shared environments",
    ),
}
for _case in ("ecommerce-a", "ticketing-a", "devops-a"):
    LIVE_CASES[f"{_case}-r2"] = LIVE_CASES[_case]
# The baseline's four runs, which every arm repeats so that arms compare like with like.
SAME_FOUR = ("ecommerce-a", "ecommerce-a-r2", "ticketing-a", "devops-a")
# The further decisions, run only for the baseline and the full profile.
FURTHER = ("ecommerce-b", "ticketing-b", "devops-b")
TERMINAL = {"completed", "failed", "interrupted"}
# A run needs at least this many requests; with fewer left in the budget the session stops.
SMALLEST_RUN = 5
WRONG_KEY = "not-a-real-key-this-test-sends-on-purpose"


class Latency(BaseModel):
    n: int
    min: float | None = None
    p50: float | None = None
    p95: float | None = None
    max: float | None = None


class RunReport(BaseModel):
    name: str
    run_id: str
    domain: str
    memory: bool
    provider: str
    status: str
    clean: bool
    seconds: float
    errors: list[str]
    models: list[str]
    rounds: int
    # What the limiter counted for this run, and every request the backend's ledger recorded for it.
    requests: int
    ledger: list[dict[str, Any]]
    attempts: dict[str, int]
    request_seconds: Latency
    answer_seconds: Latency
    memory_calls: int
    memory_seconds: Latency
    discovered: list[str]
    unresolved: list[str]
    untested: list[str]
    retained: int
    # What the browser showed, for a run driven through the UI.
    ui: dict[str, Any] | None = None


def percentile(values: list[float], share: float) -> float | None:
    """Nearest rank: the smallest value that at least `share` of the values do not exceed."""
    if not values:
        return None
    ordered = sorted(values)
    return ordered[max(0, math.ceil(share * len(ordered)) - 1)]


def latency(values: list[float]) -> Latency:
    return Latency(
        n=len(values),
        min=min(values, default=None),
        p50=percentile(values, 0.50),
        p95=percentile(values, 0.95),
        max=max(values, default=None),
    )


def models_that_answered(record: dict[str, Any]) -> list[str]:
    """Every model a step recorded, in the order each first answered (a fallback shows here)."""
    seen: dict[str, None] = {}
    for event in record["events"]:
        model = event["data"].get("model")
        if event["kind"] != "started" and isinstance(model, str) and model != "degraded":
            seen.setdefault(model)
    return list(seen)


def is_clean(record: dict[str, Any]) -> bool:
    """Completed with nothing recorded as an error: the bar for a run worth keeping as a sample."""
    return record["status"] == "completed" and not record["errors"]


def ledger_rows(ledger: Path, pid: int, start: float, end: float) -> list[dict[str, Any]]:
    """The ledger lines one backend process wrote between two moments (epoch seconds)."""
    if not ledger.is_file():
        return []
    rows = []
    for line in ledger.read_text().splitlines():
        row = json.loads(line)
        moment = datetime.fromisoformat(row["at"]).timestamp()
        if row.get("pid") == pid and start - 1 <= moment <= end + 1:
            rows.append(row)
    return rows


def counted(state: Path) -> int:
    """Requests the limiter has counted since its state file began: the source of truth."""
    try:
        return int(json.loads(state.read_text()).get("total", 0))
    except (OSError, ValueError):
        return 0


def summarize(
    name: str,
    record: dict[str, Any],
    seconds: float,
    rows: list[dict[str, Any]],
    requests: int,
) -> RunReport:
    operations = [e["data"] for e in record["events"] if e["kind"] == "memory_op"]
    answered = [float(r["seconds"]) for r in rows if r["outcome"] == 200]
    outcomes: dict[str, int] = {}
    for row in rows:
        outcomes[str(row["outcome"])] = outcomes.get(str(row["outcome"]), 0) + 1
    report = record["report"]
    return RunReport(
        name=name,
        run_id=record["id"],
        domain=record["request"]["domain"],
        memory=record["request"]["memory"],
        provider=record["source"],
        status=record["status"],
        clean=is_clean(record),
        seconds=round(seconds, 1),
        errors=record["errors"],
        models=models_that_answered(record),
        rounds=len(record["rounds"]),
        requests=requests,
        ledger=[{k: v for k, v in row.items() if k != "pid"} for row in rows],
        attempts=dict(sorted(outcomes.items())),
        request_seconds=latency([float(r["seconds"]) for r in rows]),
        answer_seconds=latency(answered),
        memory_calls=len(operations),
        memory_seconds=latency([op["latency_ms"] / 1000 for op in operations]),
        discovered=report.get("discovered_failures", []),
        unresolved=report.get("unresolved", []),
        untested=report.get("untested", []),
        retained=len(record["retained"]),
    )


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


class Stack:
    """A throwaway backend on a free port: its own run store and bank, the key's shared budget."""

    def __init__(self, settings: Settings, extra_env: dict[str, str] | None = None) -> None:
        self.settings = settings
        self.extra_env = extra_env or {}
        self.bank = f"tg-test-real-{secrets.token_hex(4)}"
        # True once deleted, None when there was no bank to delete, False when deleting failed.
        self.bank_deleted: bool | None = None
        self.url = ""
        self.pid = 0
        self.scratch = Path()
        self.process: subprocess.Popen[bytes] | None = None

    def __enter__(self) -> "Stack":
        self.scratch = Path(tempfile.mkdtemp(prefix="tg-realtest-"))
        port = free_port()
        env = {
            **os.environ,
            "HINDSIGHT_BANK": self.bank,
            "RUNS_DIR": str(self.scratch / "runs"),
            "GEMINI_STATE_DIR": str(self.settings.gemini_state_path.parent.resolve()),
            **self.extra_env,
        }
        self.log = (self.scratch / "backend.log").open("wb")
        self.process = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "tailgate.api:app", "--host", "127.0.0.1"]
            + ["--port", str(port), "--log-level", "warning"],
            cwd=ROOT,
            env=env,
            stdout=self.log,
            stderr=subprocess.STDOUT,
        )
        self.pid = self.process.pid
        self.url = f"http://127.0.0.1:{port}"
        for _ in range(120):
            if self.process.poll() is not None:
                raise RuntimeError(f"the backend exited at start-up:\n{self.tail()}")
            try:
                if httpx.get(f"{self.url}/api/health", timeout=1).status_code == 200:
                    return self
            except httpx.HTTPError:
                pass
            time.sleep(0.5)
        raise RuntimeError(f"the backend did not become ready:\n{self.tail()}")

    def tail(self, lines: int = 15) -> str:
        self.log.flush()
        return "\n".join(
            (self.scratch / "backend.log").read_text(errors="replace").splitlines()[-lines:]
        )

    def __exit__(self, *exc: object) -> None:
        if self.process and self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                self.process.kill()
        self.log.close()
        if self.settings.hindsight_api_key.get_secret_value():
            memory = HindsightMemory(self.bank, self.settings)
            try:
                memory.delete_bank()
                self.bank_deleted = True
            except Exception as exc:
                # A 404 means no Memory ON run ever created the bank: nothing to delete.
                self.bank_deleted = None if getattr(exc, "status", None) == 404 else False
            finally:
                memory.close()
        for path in sorted(self.scratch.rglob("*"), reverse=True):
            path.unlink() if path.is_file() or path.is_symlink() else path.rmdir()
        self.scratch.rmdir()


def post_run(client: httpx.Client, decision: Decision) -> str:
    answer = client.post("/api/runs", json=decision.model_dump())
    answer.raise_for_status()
    return str(answer.json()["id"])


def follow(
    client: httpx.Client,
    run_id: str,
    name: str,
    timeout: float,
    say: Callable[[str], None],
) -> dict[str, Any]:
    """Poll a run to a terminal status, saying each time it has moved."""
    deadline = time.monotonic() + timeout
    seen = -1
    while True:
        record: dict[str, Any] = client.get(f"/api/runs/{run_id}").json()
        if len(record["events"]) != seen:
            seen = len(record["events"])
            last = record["events"][-1]["kind"] if record["events"] else "queued"
            say(f"  {name}: {record['status']}, {seen} events (last: {last})")
        if record["status"] in TERMINAL:
            return record
        if time.monotonic() > deadline:
            raise TimeoutError(f"{name} did not finish in {timeout:.0f} s")
        time.sleep(2)


def describe(report: RunReport) -> str:
    asked = report.requests
    answered = report.answer_seconds
    return (
        f"{report.name}: {report.status}{'' if report.clean else ' (not clean)'}, "
        f"{report.seconds:.0f} s, {asked} requests "
        f"(answers p50 {answered.p50} s, p95 {answered.p95} s), {report.rounds} rounds, "
        f"{report.memory_calls} Hindsight calls, models {', '.join(report.models) or 'none'}"
    )


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n")


def note(
    provider: str, reports: list[RunReport], *, browser: bool = False, persistent: bool = False
) -> str:
    models = ", ".join(f"`{m}`" for m in sorted({m for r in reports for m in r.models}))
    driver = (
        "a real browser (Playwright, 1280 x 720) through the Decision Studio"
        if browser
        else "the product's HTTP API (`POST /api/runs`, followed through `GET /api/runs/{id}`)"
    )
    screens = (
        "* `screens/` holds the screenshots the browser script took at 1280 x 720, as JPEG.\n"
        if browser
        else ""
    )
    bank = (
        "* Memory ON runs wrote to the demo's persistent Hindsight bank (`tailgate`), which is "
        "kept: this is the guided story as the owner sees it.\n"
        if persistent
        else "* Memory ON runs shared one throwaway Hindsight bank (`tg-test-real-...`), deleted "
        "afterwards. The Memory OFF run used no memory.\n"
    )
    return (
        "# Real test\n\n"
        f"Label: **{LABEL}**. Written by `python -m tailgate.realtest`.\n"
        f"Driven through {driver}.\n\n"
        f"* Provider `{provider}`; models that answered: {models or 'none'}.\n"
        "* Each `<name>.json` is the run record exactly as `GET /api/runs/{id}` returned it. The "
        "Verifier is the real deterministic Verifier; a lesson was stored only after it executed "
        "the failure.\n"
        f"{bank}"
        f"{screens}"
        "* `meta.json` holds request counts (the limiter's counter and the per-request ledger), "
        "latencies, the date and the git revision. Nothing here is aggregated into a benchmark, "
        "and the Lab does not show it.\n"
    )


def run_session(
    settings: Settings,
    provider: str,
    out: Path,
    *,
    sequence: list[tuple[str, str, bool]] | None = None,
    stop_at: int = 250,
    timeout: float = 600,
    say: Callable[[str], None] = print,
    make_decision: Callable[[str, str, bool], Decision] | None = None,
    facts: dict[str, Any] | None = None,
) -> list[RunReport]:
    """Run the sequence on a throwaway stack and write the records and meta.json into `out`.

    `make_decision(name, domain, memory)` replaces the Studio's decisions, and `facts` are added to
    meta.json (the live-profile arms name themselves and their levers there)."""
    plan = SEQUENCE if sequence is None else sequence
    if provider != "scripted" and not settings.configured(provider):
        raise SystemExit(f"{KEY_VARIABLES[provider]} is not set; a real-model test needs it.")
    state, reports = settings.gemini_state_path, []
    before = counted(state)
    started = datetime.now(UTC)
    stopped = ""
    with Stack(settings) as stack, httpx.Client(base_url=stack.url, timeout=30) as client:
        say(f"backend {stack.url}, throwaway bank {stack.bank}, counter at {before}")
        for name, domain, memory in plan:
            if provider == "gemini" and counted(state) + SMALLEST_RUN > stop_at:
                stopped = f"budget: {counted(state)} of {stop_at} requests counted"
                say(f"stopping before {name}: {stopped}")
                break
            decision = (
                make_decision(name, domain, memory)
                if make_decision
                else DECISIONS[domain].model_copy(
                    update={"provider": provider, "memory": memory, "swarm": False}
                )
            )
            run_before, begun = counted(state), time.time()
            record = follow(client, post_run(client, decision), name, timeout, say)
            ended = time.time()
            rows = ledger_rows(state.with_suffix(".jsonl"), stack.pid, begun, ended)
            report = summarize(name, record, ended - begun, rows, counted(state) - run_before)
            reports.append(report)
            write_json(out / f"{name}.json", record)
            say(describe(report))
            if record["status"] == "interrupted":
                stopped = "a run was paused by the provider's limits"
                break
        bank = stack.bank
    write_json(
        out / "meta.json",
        session_meta(
            settings,
            provider,
            reports,
            date=started.isoformat(timespec="seconds"),
            throwaway_bank=bank,
            bank_deleted=stack.bank_deleted,
            counter_before=before,
            counter_after=counted(state),
            stopped=stopped or None,
            **(facts or {}),
        ),
    )
    (out / "NOTE.md").write_text(note(provider, reports) + arm_note(facts))
    return reports


def session_meta(
    settings: Settings, provider: str, reports: list[RunReport], **facts: Any
) -> dict[str, Any]:
    """What every session's meta.json says; the facts that differ between sessions come in."""
    rows = [row for report in reports for row in report.ledger]
    return {
        "label": LABEL,
        "provider": provider,
        "model_chain": settings.models_for(provider) if provider != "scripted" else [],
        "caps": {"rpm": settings.gemini_rpm, "daily": settings.gemini_daily_cap}
        if provider == "gemini"
        else None,
        "code": code_provenance(),
        **facts,
        "requests": sum(report.requests for report in reports),
        "request_seconds": latency([float(row["seconds"]) for row in rows]).model_dump(),
        "answer_seconds": latency(
            [float(row["seconds"]) for row in rows if row["outcome"] == 200]
        ).model_dump(),
        "runs": [report.model_dump() for report in reports],
    }


def live_decision(provider: str, levers: list[str]) -> Callable[[str, str, bool], Decision]:
    """The decision of a named live case: Memory OFF, no Swarm, no reflection, these levers."""

    def make(name: str, domain: str, memory: bool) -> Decision:
        case_domain, text = LIVE_CASES[name]
        return Decision.model_validate(
            {
                "decision": text,
                "domain": case_domain,
                "provider": provider,
                "memory": False,
                "swarm": False,
                "reflect": False,
                "live": levers,
            }
        )

    return make


def arm_note(facts: dict[str, Any] | None) -> str:
    if not facts or "arm" not in facts:
        return ""
    levers = ", ".join(f"`{lever}`" for lever in facts["levers"]) or "none (standard orchestration)"
    return (
        f"\n## Live-profile arm `{facts['arm']}`\n\n"
        f"Levers: {levers}. Memory OFF, Swarm and reflection off, up to 3 rounds of at most 2 "
        "tests. A measurement of the live profile (docs/REAL_TEST.md), not a benchmark: the Lab "
        "does not show it and no benchmark counts it.\n"
    )


def live_metrics(record: dict[str, Any]) -> dict[str, Any]:
    """What one run did, read from its record: tests executed, fixed, left failing, revisions."""
    chosen = [test for round_ in record["rounds"] for test in round_["attack"]["test_ids"]]
    revisions = {e["data"]["round"]: e["data"] for e in record["events"] if e["kind"] == "revision"}
    empty = repairs = added = 0
    for round_ in record["rounds"]:
        revision = revisions.get(round_["number"])
        if revision is None:
            continue
        repair = revision.get("repair")
        before = set(round_["strategy"]["countermeasures"])
        if repair is not None:
            repairs, added, empty = repairs + 1, added + len(repair["added"]), empty + 1
        elif set(revision["plan"]["countermeasures"]) <= before:
            empty += 1
    report = record["report"]
    found, unresolved = report.get("discovered_failures", []), report.get("unresolved", [])
    return {
        "status": record["status"],
        "rounds": len(record["rounds"]),
        "executed": len({result["test_id"] for result in record["final_regression"]}),
        "found": len(found),
        "fixed": len(found) - len(unresolved),
        "unresolved": unresolved,
        "untested": report.get("untested", []),
        "redundant": len(chosen) - len(set(chosen)),
        "empty_revisions": empty,
        "repairs": repairs,
        "repair_added": added,
        "converged": any(e["kind"] == "converged" for e in record["events"]),
        "waited": sum(e["data"]["seconds"] for e in record["events"] if e["kind"] == "waiting"),
    }


def adopt(
    settings: Settings,
    database: Path,
    runs: dict[str, str],
    pid: int,
    out: Path,
    *,
    arm: str,
    revision: str,
    note: str | None = None,
    via: str | None = None,
) -> list[RunReport]:
    """Save runs another backend (the demo, process `pid`) already ran as one session.

    The records come from that backend's run store exactly as stored, and each run's requests from
    the backend's ledger, so a run made before the measurement tooling existed is still evidence.
    `note` replaces the default NOTE.md (which describes the Phase 5 baseline) and `via` says how
    the runs were driven, for sessions that are not that baseline."""
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
    ledger, reports, created = settings.gemini_state_path.with_suffix(".jsonl"), [], []
    try:
        for name, run_id in runs.items():
            row = connection.execute("select record from runs where id = ?", (run_id,)).fetchone()
            if row is None:
                raise SystemExit(f"run {run_id} is not in {database}")
            record = json.loads(row[0])
            begun = datetime.fromisoformat(record["created_at"]).timestamp()
            ended = datetime.fromisoformat(record["completed_at"]).timestamp()
            rows = ledger_rows(ledger, pid, begun, ended)
            reports.append(summarize(name, record, ended - begun, rows, len(rows)))
            created.append(record["created_at"])
            write_json(out / f"{name}.json", record)
    finally:
        connection.close()
    write_json(
        out / "meta.json",
        session_meta(
            settings,
            "gemini",
            reports,
            date=min(created)[:19],
            arm=arm,
            levers=[],
            adopted=True,
            code={"git_revision": revision, "git_clean": True, "dirty_paths": []},
            **({"via": via} if via else {}),
        ),
    )
    (out / "NOTE.md").write_text(
        note
        or (
            "# Baseline runs made before the live profile\n\n"
            f"Label: **{LABEL}**. These runs were sent to `POST /api/runs` of the demo backend "
            f"(process {pid}) at revision `{revision[:7]}`, before any live lever existed, and "
            "are kept here exactly as that backend's run store held them. `meta.json` lists each "
            "run's requests from the backend's ledger. They are the baseline of the "
            "live-profile measurement in docs/REAL_TEST.md, not a benchmark.\n"
        )
    )
    return reports


def replay_step(
    settings: Settings,
    record: dict[str, Any],
    round_number: int,
    mode: str,
    models: list[str] | None = None,
    make_llm: Callable[[list[str] | None], LLM] | None = None,
) -> dict[str, Any]:
    """Ask the Strategist again from one recorded state; the Verifier then judges its plan.

    `repair` repeats the live profile's second ask for a revision that added nothing, and `plan` is
    the ordinary revision (to try another model on a state a first model already answered). The
    answer is never fed back into a run: it is a probe, and its plan is only executed."""
    decision = Decision.model_validate({**record["request"], "live": []})
    round_ = next(r for r in record["rounds"] if r["number"] == round_number)
    current = Strategy.model_validate(round_["strategy"])
    failures = [TestResult.model_validate(r) for r in round_["results"] if not r["passed"]]
    llm = make_llm(models) if make_llm else GeminiLLM(settings, models=models)
    notes: list[str] = []
    started = time.time()
    outcome: dict[str, Any] = {"error": None}
    try:
        if mode == "repair":
            revised, model, _ = strategist.repair(llm, decision, current, failures, notes)
        else:
            revised, model = strategist.plan(llm, decision, current, failures, notes)
        outcome |= {
            "model": model,
            "plan_after": revised.countermeasures,
            "added": [
                name for name in revised.countermeasures if name not in current.countermeasures
            ],
            "passing_after": {
                f.test_id: execute(f.test_id, revised.countermeasures, decision.seed).passed
                for f in failures
            },
        }
    except StepError as exc:
        outcome["error"] = str(exc)
    finally:
        llm.close()
    return {
        "mode": mode,
        "run": record["id"],
        "round": round_number,
        "models_asked": models or settings.models_for("gemini"),
        "seconds": round(time.time() - started, 1),
        "plan_before": current.countermeasures,
        "failing_tests": [f.test_id for f in failures],
        "notes": notes,
        **outcome,
    }


def probe(
    settings: Settings,
    session: Path,
    states: list[tuple[str, int]],
    mode: str,
    models: list[str] | None,
    out: Path,
    *,
    say: Callable[[str], None] = print,
    make_llm: Callable[[list[str] | None], LLM] | None = None,
) -> list[dict[str, Any]]:
    """Replay recorded states `(run name, round)` of a saved session, one request each (or more
    when the provider retries), and write what the Verifier made of the answers into `out`."""
    state, results = settings.gemini_state_path, []
    before, started = counted(state), datetime.now(UTC)
    for name, round_number in states:
        record = json.loads((session / f"{name}.json").read_text())
        run_before, begun = counted(state), time.time()
        result = replay_step(settings, record, round_number, mode, models, make_llm)
        rows = ledger_rows(state.with_suffix(".jsonl"), os.getpid(), begun, time.time())
        results.append(
            {
                **result,
                "state": f"{name}:{round_number}",
                "session": session.name,
                "requests": counted(state) - run_before,
                "ledger": [{k: v for k, v in row.items() if k != "pid"} for row in rows],
            }
        )
        say(f"{name}:{round_number} {mode}: {describe_probe(results[-1])}")
    write_json(
        out,
        {
            "label": LABEL,
            "mode": mode,
            "date": started.isoformat(timespec="seconds"),
            "code": code_provenance(),
            "counter_before": before,
            "counter_after": counted(state),
            "probes": results,
        },
    )
    return results


def describe_probe(result: dict[str, Any]) -> str:
    if result["error"]:
        return f"no usable answer ({result['requests']} requests): {result['error'][:120]}"
    fixed = [test for test, passed in result["passing_after"].items() if passed]
    return (
        f"{result['model']} in {result['seconds']} s, added {result['added'] or 'nothing'}, "
        f"{len(fixed)} of {len(result['failing_tests'])} failing tests now pass"
    )


def quota_probe(
    settings: Settings, model: str, out: Path, *, client: httpx.Client | None = None
) -> dict[str, Any]:
    """One accounted request to a model, and what a refusal says about its quota.

    It goes around the Gemini client on purpose: a 429 there blocks the shared limiter for every
    process on the machine until Google's retry delay is over, which is the wrong price for a
    question about one model. Only identifiers and numbers are kept: no body text, no key."""
    limiter = RequestLimiter(
        rpm=settings.gemini_rpm,
        daily_cap=settings.gemini_daily_cap,
        max_wait=90.0,
        state_path=settings.gemini_state_path,
    )
    before, started = counted(settings.gemini_state_path), datetime.now(UTC)
    limiter.acquire(0)
    begun = time.perf_counter()
    http = client or httpx.Client(timeout=60)
    try:
        answer = http.post(
            f"{BASE_URL}chat/completions",
            headers={"Authorization": f"Bearer {settings.gemini_api_key.get_secret_value()}"},
            json={
                "model": model,
                "messages": [{"role": "user", "content": "{}"}],
                "max_tokens": 16,
            },
        )
    finally:
        if client is None:
            http.close()
    seconds = time.perf_counter() - begun
    limiter.log(model, answer.status_code, seconds)
    error = error_of(answer)
    violations = [
        violation
        for failure in details_of(error, "QuotaFailure")
        for violation in failure.get("violations", [])
        if isinstance(violation, dict)
    ]
    result = {
        "label": "one request about a model's quota, not a benchmark",
        "model": model,
        "http": answer.status_code,
        "status": status_name(error) or None,
        "seconds": round(seconds, 3),
        "quotas_violated": [
            {key: violation.get(key) for key in ("quotaId", "quotaMetric", "quotaDimensions")}
            for violation in violations
        ],
        "retry_delay_seconds": retry_delay(error),
        "client_would_read_a_daily_wall": daily_quota_hit(error),
        "every_violated_quota_is_this_model_s": bool(violations)
        and all("model" in (violation.get("quotaDimensions") or {}) for violation in violations),
        "date": started.isoformat(timespec="seconds"),
        "code": code_provenance(),
        "counter_before": before,
        "counter_after": counted(settings.gemini_state_path),
    }
    write_json(out, result)
    return result


def bank_gone(settings: Settings, bank: str) -> bool | None:
    """True when Hindsight no longer has the bank, False when it still does, None without a key."""
    if not settings.hindsight_api_key.get_secret_value():
        return None
    memory = HindsightMemory(bank, settings)
    try:
        return not memory.overview().bank_exists
    finally:
        memory.close()


def summarize_browser_session(
    settings: Settings,
    records: Path,
    pid: int,
    bank: str,
    out: Path,
    *,
    say: Callable[[str], None] = print,
) -> list[RunReport]:
    """Write the records and meta.json of a session `frontend/scripts/real-run.mjs` drove.

    The script kept each run's record, the screenshots and its own `summary.json`. Requests and
    latencies come from the backend's ledger, by process and by each run's own start and end, so
    a request outside every run would show as `requests_outside_runs`.
    """
    driven = json.loads((records / "summary.json").read_text())
    ledger = settings.gemini_state_path.with_suffix(".jsonl")
    reports: list[RunReport] = []
    started: list[str] = []
    for entry in driven:
        record = json.loads((records / f"{entry['label']}-run.json").read_text())
        begun = datetime.fromisoformat(record["created_at"]).timestamp()
        ended = datetime.fromisoformat(record["completed_at"]).timestamp()
        rows = ledger_rows(ledger, pid, begun, ended)
        report = summarize(entry["label"], record, float(entry["seconds"]), rows, len(rows))
        report.ui = {
            "status_line": entry["uiStatus"],
            "console_errors": entry["consoleErrors"],
            "screenshots": entry["shots"],
        }
        reports.append(report)
        started.append(record["created_at"])
        write_json(out / f"{report.name}.json", record)
        say(describe(report))
    for shot in sorted(records.glob("*.jpg")):
        (out / "screens").mkdir(parents=True, exist_ok=True)
        shutil.copyfile(shot, out / "screens" / shot.name)
    provider = reports[0].provider
    counted_in_runs = sum(report.requests for report in reports)
    # Only a disposable bank is deleted and checked; the demo's own bank is kept.
    persistent = not bank.startswith("tg-test-")
    banks: dict[str, Any] = (
        {"persistent_bank": bank}
        if persistent
        else {"throwaway_bank": bank, "bank_deleted": bank_gone(settings, bank)}
    )
    write_json(
        out / "meta.json",
        session_meta(
            settings,
            provider,
            reports,
            driver="a real browser (Playwright, 1280 x 720) through the Decision Studio",
            date=min(started),
            **banks,
            requests_outside_runs=len(ledger_rows(ledger, pid, 0, math.inf)) - counted_in_runs,
        ),
    )
    (out / "NOTE.md").write_text(note(provider, reports, browser=True, persistent=persistent))
    return reports


def run_invalid_key(
    settings: Settings,
    provider: str,
    out: Path,
    *,
    timeout: float = 120,
    say: Callable[[str], None] = print,
) -> dict[str, Any]:
    """A run with a key the provider refuses, in a throwaway process environment only.

    The real key file is never edited: the backend gets a placeholder through its environment.
    The run must end failed with one clear message, and the backend must still answer and run
    afterwards.
    """
    variable = KEY_VARIABLES[provider]
    decision = DECISIONS["ecommerce"].model_copy(
        update={"provider": provider, "memory": False, "swarm": False}
    )
    state = settings.gemini_state_path
    before, begun = counted(state), time.time()
    with Stack(settings, {variable: WRONG_KEY}) as stack:
        with httpx.Client(base_url=stack.url, timeout=30) as client:
            say(
                f"backend {stack.url} with a wrong {variable} (a placeholder, the real key is safe)"
            )
            record = follow(client, post_run(client, decision), "invalid-key", timeout, say)
            ended = time.time()
            alive = client.get("/api/health").status_code == 200
            after = follow(
                client,
                post_run(client, decision.model_copy(update={"provider": "scripted"})),
                "scripted-after",
                timeout,
                say,
            )
        rows = ledger_rows(state.with_suffix(".jsonl"), stack.pid, begun, ended)
        log = stack.tail(200)
    message = record["errors"][0] if record["errors"] else ""
    checks = {
        "ended_failed": record["status"] == "failed",
        "one_clear_message": len(record["errors"]) == 1
        and "rejected the API key" in message
        and variable in message,
        "no_crash": alive and "Traceback" not in log,
        "a_later_run_still_works": after["status"] == "completed",
        "key_not_leaked": WRONG_KEY not in json.dumps(record) and WRONG_KEY not in log,
        "requests_sent": len(rows),
    }
    write_json(out / "invalid-key.json", record)
    write_json(
        out / "meta.json",
        {
            "label": f"{LABEL}; a deliberately invalid key in a throwaway process environment",
            "provider": provider,
            "date": datetime.now(UTC).isoformat(timespec="seconds"),
            "code": code_provenance(),
            "error": message,
            "checks": checks,
            "requests": counted(state) - before,
            "ledger": [{k: v for k, v in row.items() if k != "pid"} for row in rows],
        },
    )
    say(json.dumps(checks))
    return checks


def serve(settings: Settings, say: Callable[[str], None] = print) -> None:
    """A throwaway stack for a browser test: print where it is, wait, then clean up."""
    with Stack(settings) as stack:
        say(f"ready {stack.url} bank {stack.bank} pid {stack.pid}")
        stopping = False

        def stop(signum: int, frame: object) -> None:
            nonlocal stopping
            stopping = True

        signal.signal(signal.SIGTERM, stop)
        signal.signal(signal.SIGINT, stop)
        while not stopping and stack.process and stack.process.poll() is None:
            time.sleep(0.5)
    outcome = {
        True: "the throwaway bank is deleted",
        None: "there was no throwaway bank to delete",
        False: f"THE THROWAWAY BANK {stack.bank} COULD NOT BE DELETED",
    }[stack.bank_deleted]
    say(f"stopped; {outcome}")


def seconds(value: float | None) -> str:
    return "n/a" if value is None else f"{value:g}"


def table(header: list[str], rows: list[list[object]]) -> str:
    lines = [f"| {' | '.join(header)} |", f"|{'|'.join('---' for _ in header)}|"]
    return "\n".join(lines + [f"| {' | '.join(str(cell) for cell in row)} |" for row in rows])


def tally(rows: list[dict[str, Any]]) -> list[object]:
    """Requests, answered (200), 503 and any other outcome, then latency of all and of answers."""
    answers = [float(row["seconds"]) for row in rows if row["outcome"] == 200]
    unavailable = sum(1 for row in rows if row["outcome"] == 503)
    every, answered = latency([float(row["seconds"]) for row in rows]), latency(answers)
    return [
        len(rows),
        len(answers),
        unavailable,
        len(rows) - len(answers) - unavailable,
        *(seconds(value) for value in (every.p50, every.p95, every.max)),
        *(seconds(value) for value in (answered.p50, answered.p95, answered.max)),
    ]


REQUEST_HEADER = [
    "Requests",
    "Answered (200)",
    "503",
    "Other",
    "p50 s",
    "p95 s",
    "max s",
    "Answers p50 s",
    "Answers p95 s",
    "Answers max s",
]


def session_rows(meta: dict[str, Any]) -> list[dict[str, Any]]:
    """Every request a session's meta.json lists: per run, or at the top for a single request."""
    return [row for run in meta.get("runs", []) for row in run["ledger"]] + meta.get("ledger", [])


def short(meta: dict[str, Any]) -> str:
    """A session's name in a table: how it was driven and when it started."""
    if "invalid key" in meta["label"]:
        how = "wrong key"
    elif "persistent_bank" in meta:
        how = "story"
    else:
        how = "browser" if "driver" in meta else "API"
    return f"{how} {meta['date'][11:16]}"


def describe_session(meta: dict[str, Any]) -> list[object]:
    if "invalid key" in meta["label"]:
        how, bank = "HTTP API, a wrong key on purpose", "none"
    elif "persistent_bank" in meta:
        how, bank = (
            "browser, Live story on the demo",
            f"persistent `{meta['persistent_bank']}`, kept",
        )
    else:
        how = "browser" if "driver" in meta else "HTTP API"
        deleted = {True: "deleted", None: "none to delete", False: "NOT DELETED"}
        bank = f"throwaway, {deleted[meta['bank_deleted']]}"
    code = meta["code"]
    revision = f"`{str(code['git_revision'])[:7]}`" + ("" if code["git_clean"] else " (dirty)")
    return [
        f"{short(meta)} (`{meta['folder']}`)",
        how,
        meta["date"][:16].replace("T", " "),
        revision,
        len(meta.get("runs", [])) or 1,
        len(session_rows(meta)),
        bank,
    ]


def run_row(meta: dict[str, Any], run: dict[str, Any]) -> list[object]:
    attempts = run["attempts"]
    answered, unavailable = attempts.get("200", 0), attempts.get("503", 0)
    other = sum(attempts.values()) - answered - unavailable
    return [
        short(meta),
        run["name"],
        "ON" if run["memory"] else "OFF",
        run["status"] + ("" if run["clean"] else " (not clean)"),
        run["rounds"],
        run["seconds"],
        run["requests"],
        f"{answered} / {unavailable} / {other}",
        ", ".join(f"`{model}`" for model in run["models"]),
        run["memory_calls"],
        len(run["discovered"]),
        ", ".join(run["unresolved"]) or "none",
        run["retained"],
    ]


def call_row(op: str, calls: list[dict[str, Any]]) -> list[object]:
    spread = latency([call["latency_ms"] / 1000 for call in calls])
    failed = sum(1 for call in calls if not call["ok"])
    return [
        f"`{op}`",
        len(calls),
        failed,
        *(seconds(v) for v in (spread.p50, spread.p95, spread.max)),
    ]


def by_outcome(rows: list[dict[str, Any]]) -> str:
    counts = Counter(str(row["outcome"]) for row in rows)
    return ", ".join(f"{name} x{count}" for name, count in counts.most_common()) or "none"


def after_unavailable(runs: list[tuple[dict[str, Any], dict[str, Any]]]) -> list[list[object]]:
    """Where the request after a 503 went, within one run, and whether that one was answered."""
    counts = {"the same model": [0, 0], "the next model": [0, 0]}
    for _, run in runs:
        for first, second in zip(run["ledger"], run["ledger"][1:], strict=False):
            if first["outcome"] == 503:
                went = "the same model" if second["model"] == first["model"] else "the next model"
                counts[went][second["outcome"] != 200] += 1
    return [[went, answered, failed] for went, (answered, failed) in counts.items()]


def report(root: Path) -> str:
    """Markdown tables over every session under `root`: what docs/REAL_TEST.md quotes."""
    sessions = [
        {**json.loads(path.read_text()), "folder": path.parent.name}
        for path in sorted(root.glob("*/meta.json"))
    ]
    runs = [(meta, run) for meta in sessions for run in meta.get("runs", [])]
    rows = [row for meta in sessions for row in session_rows(meta)]
    operations: dict[str, list[dict[str, Any]]] = {}
    for meta, run in runs:
        record = json.loads((root / meta["folder"] / f"{run['name']}.json").read_text())
        for event in record["events"]:
            if event["kind"] == "memory_op":
                operations.setdefault(event["data"]["op"], []).append(event["data"])
    durations = latency([run["seconds"] for _, run in runs])
    parts = [
        "### Sessions\n\n"
        + table(
            ["Session", "Driven through", "Started (UTC)", "Code", "Runs", "Requests", "Bank"],
            [describe_session(meta) for meta in sessions],
        ),
        "### Runs\n\n"
        + table(
            ["Session", "Run", "Memory", "Status", "Rounds", "Seconds", "Requests"]
            + ["200 / 503 / other", "Models that answered", "Hindsight calls", "Failures found"]
            + ["Unresolved", "Stored"],
            [run_row(meta, run) for meta, run in runs],
        ),
        "### Requests to the model\n\n"
        + table(
            [""] + REQUEST_HEADER,
            [[short(meta), *tally(session_rows(meta))] for meta in sessions]
            + [["**all saved sessions**", *tally(rows)]],
        ),
        "By the model that was asked:\n\n"
        + table(
            ["Model"] + REQUEST_HEADER,
            [
                [f"`{model}`", *tally([row for row in rows if row["model"] == model])]
                for model in sorted({row["model"] for row in rows})
            ],
        ),
        "After a 503, the next request of the same run went to:\n\n"
        + table(["", "Answered (200)", "Not answered"], after_unavailable(runs)),
        "### Whole runs and Hindsight calls\n\n"
        f"Whole runs (n = {durations.n}): p50 {seconds(durations.p50)} s, p95 "
        f"{seconds(durations.p95)} s, max {seconds(durations.max)} s.\n\n"
        + table(
            ["Hindsight call", "Calls", "Failed", "p50 s", "p95 s", "max s"],
            [call_row(op, calls) for op, calls in sorted(operations.items())],
        ),
    ]
    ledger = root / "ledger.jsonl"
    if ledger.is_file():
        every = [json.loads(line) for line in ledger.read_text().splitlines()]
        inside = {(row["at"], row["model"]) for row in rows}
        outside = [row for row in every if (row["at"], row["model"]) not in inside]
        # Lines written before the ledger recorded a process id are the probes and the live tests.
        early = [row for row in outside if "pid" not in row]
        later = [row for row in outside if "pid" in row]
        parts.append(
            "### Every counted request of the phase\n\n"
            f"`ledger.jsonl` lists {len(every)} requests, each with its time, model, outcome and "
            f"duration (never a body or a key). {len(rows)} of them belong to the saved sessions "
            f"above; the other {len(outside)} were sent outside them.\n\n"
            + table(
                [""] + REQUEST_HEADER + ["By outcome"],
                [
                    ["all", *tally(every), by_outcome(every)],
                    [
                        "outside the sessions: probes and live tests",
                        *tally(early),
                        by_outcome(early),
                    ],
                    ["outside the sessions: later checks", *tally(later), by_outcome(later)],
                ],
            )
        )
    return "\n\n".join(parts) + "\n"


def live_rows(root: Path) -> list[tuple[dict[str, Any], dict[str, Any], dict[str, Any]]]:
    """(session, run summary, live metrics) of every run in every session that names an arm."""
    found = []
    for path in sorted(root.glob("*/meta.json")):
        meta = {**json.loads(path.read_text()), "folder": path.parent.name}
        if "arm" not in meta:
            continue
        for run in meta["runs"]:
            record = json.loads((path.parent / f"{run['name']}.json").read_text())
            found.append((meta, run, live_metrics(record)))
    return found


def mean(values: list[float]) -> str:
    return f"{sum(values) / len(values):.1f}" if values else "n/a"


def arm_row(
    arm: str, rows: list[tuple[dict[str, Any], dict[str, Any], dict[str, Any]]]
) -> list[Any]:
    metrics = [m for _, _, m in rows]
    return [
        arm,
        len(rows),
        sum(1 for m in metrics if m["status"] == "completed"),
        sum(1 for m in metrics if not m["unresolved"]),
        sum(len(m["unresolved"]) for m in metrics),
        f"{sum(m['fixed'] for m in metrics)} of {sum(m['found'] for m in metrics)}",
        mean([m["executed"] for m in metrics]),
        sum(len(m["untested"]) for m in metrics),
        sum(m["redundant"] for m in metrics),
        sum(m["empty_revisions"] for m in metrics),
        f"{sum(m['repairs'] for m in metrics)} ({sum(m['repair_added'] for m in metrics)})",
        mean([run["requests"] for _, run, _ in rows]),
        mean([run["seconds"] for _, run, _ in rows]),
    ]


ARM_HEADER = [
    "Arm",
    "Runs",
    "Completed",
    "Runs with nothing unresolved",
    "Failures left unresolved",
    "Failures fixed of found",
    "Tests executed (mean)",
    "Untested (total)",
    "Re-selected (total)",
    "Empty revisions",
    "Repairs (countermeasures added)",
    "Requests (mean)",
    "Seconds (mean)",
]


def probe_table(root: Path) -> str:
    """One row per replayed state of every probe file under `root/probes`, or nothing."""
    rows = []
    for path in sorted((root / "probes").glob("*.json")):
        saved = json.loads(path.read_text())
        for one in saved.get("probes", []):
            passing = [test for test, passed in one.get("passing_after", {}).items() if passed]
            rows.append(
                [
                    f"`{path.stem}`",
                    one["mode"],
                    ", ".join(f"`{model}`" for model in one["models_asked"]),
                    f"`{one['state']}`",
                    f"`{one['model']}`" if one["error"] is None else "no usable answer",
                    one["seconds"],
                    one["requests"],
                    ", ".join(f"`{name}`" for name in one.get("added", [])) or "nothing",
                    f"{len(passing)} of {len(one['failing_tests'])}",
                ]
            )
    if not rows:
        return ""
    header = ["Probe", "Mode", "Asked", "State", "Answered by", "Seconds", "Requests"]
    return "\n\n### Probes: the Strategist asked again from recorded states\n\n" + table(
        header + ["Added", "Failing tests now passing"], rows
    )


def quota_table(root: Path) -> str:
    """One row per `quota-probe` file under `root/probes`, or nothing."""
    rows = []
    for path in sorted((root / "probes").glob("*.json")):
        saved = json.loads(path.read_text())
        if "quotas_violated" not in saved:
            continue
        rows.append(
            [
                f"`{saved['model']}`",
                saved["http"],
                saved["status"] or "none",
                "<br>".join(f"`{q['quotaId']}`" for q in saved["quotas_violated"]) or "none",
                "yes" if saved["every_violated_quota_is_this_model_s"] else "no",
                saved["retry_delay_seconds"] if saved["retry_delay_seconds"] is not None else "n/a",
                saved["counter_after"] - saved["counter_before"],
            ]
        )
    if not rows:
        return ""
    header = ["Model", "HTTP", "Status", "Quotas violated", "All of them this model's"]
    return "\n\n### Quota probes: one request each about a model\n\n" + table(
        header + ["Retry delay s", "Requests"], rows
    )


def live_report(root: Path) -> str:
    """Markdown tables over the live-profile arms under `root`: what docs/REAL_TEST.md quotes."""
    rows = live_rows(root)
    arms = list(dict.fromkeys(meta["arm"] for meta, _, _ in rows))
    sessions = {meta["folder"]: meta for meta, _, _ in rows}
    same_four = [row for row in rows if row[1]["name"] in SAME_FOUR]
    further = [row for row in rows if row[1]["name"] in FURTHER]
    arms_further = [a for a in arms if any(r[0]["arm"] == a for r in further)]
    return (
        "### Arms\n\n"
        + table(
            ["Arm", "Levers", "Session", "Started (UTC)", "Code", "Runs", "Requests counted"],
            [
                [
                    meta["arm"],
                    ", ".join(f"`{lever}`" for lever in meta["levers"]) or "none",
                    f"`{folder}`",
                    meta["date"][:16].replace("T", " "),
                    f"`{str(meta['code']['git_revision'])[:7]}`"
                    + ("" if meta["code"]["git_clean"] else " (dirty)"),
                    len(meta["runs"]),
                    meta["requests"],
                ]
                for folder, meta in sessions.items()
            ],
        )
        + "\n\n### Every run\n\n"
        + table(
            ["Arm", "Run", "Status", "Rounds", "Requests", "Seconds", "Waited s", "Executed"]
            + ["Found", "Fixed", "Unresolved", "Untested", "Re-selected", "Empty revisions"]
            + ["Repairs"],
            [
                [
                    meta["arm"],
                    run["name"],
                    metrics["status"] + ("" if run["clean"] else " (not clean)"),
                    metrics["rounds"],
                    run["requests"],
                    run["seconds"],
                    metrics["waited"],
                    metrics["executed"],
                    metrics["found"],
                    metrics["fixed"],
                    ", ".join(metrics["unresolved"]) or "none",
                    ", ".join(metrics["untested"]) or "none",
                    metrics["redundant"],
                    metrics["empty_revisions"],
                    f"{metrics['repairs']} (+{metrics['repair_added']})",
                ]
                for meta, run, metrics in rows
            ],
        )
        + "\n\n### Per arm, every run\n\n"
        + table(ARM_HEADER, [arm_row(a, [r for r in rows if r[0]["arm"] == a]) for a in arms])
        + "\n\n### Per arm, the same cases as the baseline's four (`ecommerce-a` twice, "
        "`ticketing-a`, `devops-a`)\n\n"
        + table(
            ARM_HEADER,
            [arm_row(a, [r for r in same_four if r[0]["arm"] == a]) for a in arms],
        )
        + "\n\n### Per arm, the three further cases (`ecommerce-b`, `ticketing-b`, `devops-b`)\n\n"
        + table(
            ARM_HEADER,
            [arm_row(a, [r for r in further if r[0]["arm"] == a]) for a in arms_further],
        )
        + probe_table(root)
        + quota_table(root)
        + "\n"
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("run", "invalid-key"):
        command = commands.add_parser(name)
        command.add_argument("--provider", choices=["gemini", "scripted"], default="gemini")
        command.add_argument("--out", type=Path, required=True)
        if name == "run":
            command.add_argument(
                "--only", help="comma-separated run names to do, for example devops-on"
            )
            command.add_argument(
                "--stop-at",
                type=int,
                default=250,
                help="stop instead of starting a run when this many requests are counted",
            )
    commands.add_parser("serve")
    summary = commands.add_parser("report")
    summary.add_argument("--root", type=Path, default=ROOT / "results" / "real-test")
    live = commands.add_parser("live", help="one arm of the live-profile measurement")
    live.add_argument("--out", type=Path, required=True)
    live.add_argument("--arm", required=True, help="what the arm is called in the tables")
    live.add_argument("--levers", default="", help="comma-separated; none is the standard run")
    live.add_argument("--cases", required=True, help=f"comma-separated, from {list(LIVE_CASES)}")
    live.add_argument("--provider", choices=["gemini", "scripted"], default="gemini")
    live.add_argument("--stop-at", type=int, default=250, help="stop when this many are counted")
    adopted = commands.add_parser("adopt", help="save runs the demo backend already ran")
    adopted.add_argument("--out", type=Path, required=True)
    adopted.add_argument("--arm", required=True)
    adopted.add_argument("--db", type=Path, default=ROOT / "runs" / "tailgate.sqlite3")
    adopted.add_argument("--pid", type=int, required=True, help="the demo backend's process id")
    adopted.add_argument("--revision", required=True, help="the full git revision it was running")
    adopted.add_argument("--note", help="the NOTE.md text (default: the Phase 5 baseline's)")
    adopted.add_argument("--via", help="how the runs were driven, recorded in meta.json")
    adopted.add_argument("run", nargs="+", help="name=run id")
    commands.add_parser("live-report").add_argument(
        "--root", type=Path, default=ROOT / "results" / "real-test" / "phase5"
    )
    probing = commands.add_parser("probe", help="ask the Strategist again from recorded states")
    probing.add_argument("--session", type=Path, required=True, help="a saved session folder")
    probing.add_argument("--mode", choices=["repair", "plan"], required=True)
    probing.add_argument("--model", action="append", help="a model to ask (repeat for a chain)")
    probing.add_argument("--out", type=Path, required=True, help="the JSON file to write")
    probing.add_argument("state", nargs="+", help="run name:round, for example ecommerce-a:2")
    asking = commands.add_parser("quota-probe", help="one request about a model's quota")
    asking.add_argument("--model", required=True)
    asking.add_argument("--out", type=Path, required=True, help="the JSON file to write")
    browser = commands.add_parser("ui")
    browser.add_argument("--records", type=Path, required=True, help="the script's OUT folder")
    browser.add_argument("--pid", type=int, required=True, help="the backend pid `serve` printed")
    browser.add_argument("--bank", required=True, help="the throwaway bank `serve` printed")
    browser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.command == "report":
        print(report(args.root), end="")
        return 0
    if args.command == "live-report":
        print(live_report(args.root), end="")
        return 0
    settings = Settings()
    if args.command == "serve":
        serve(settings)
        return 0
    if args.command == "quota-probe":
        answer = quota_probe(settings, args.model, args.out)
        print(json.dumps({k: v for k, v in answer.items() if k not in {"code", "label"}}, indent=2))
        return 0
    if args.command == "probe":
        states = [(entry.rsplit(":", 1)[0], int(entry.rsplit(":", 1)[1])) for entry in args.state]
        probed = probe(settings, args.session, states, args.mode, args.model, args.out)
        return 0 if all(result["error"] is None for result in probed) else 1
    if args.command == "adopt":
        runs = dict(entry.split("=", 1) for entry in args.run)
        saved = adopt(
            settings,
            args.db,
            runs,
            args.pid,
            args.out,
            arm=args.arm,
            revision=args.revision,
            note=args.note,
            via=args.via,
        )
        print("\n".join(describe(report) for report in saved))
        return 0
    if args.command == "live":
        names = [name for name in args.cases.split(",") if name]
        unknown = [name for name in names if name not in LIVE_CASES]
        if unknown:
            print(f"no such case {unknown} in {list(LIVE_CASES)}", file=sys.stderr)
            return 2
        levers = [lever for lever in args.levers.split(",") if lever]
        make = live_decision(args.provider, levers)
        try:
            make(names[0], "", False)
        except ValueError as exc:
            print(f"cannot build the decisions: {exc}", file=sys.stderr)
            return 2
        sequence = [(name, LIVE_CASES[name][0], False) for name in names]
        reports = run_session(
            settings,
            args.provider,
            args.out,
            sequence=sequence,
            stop_at=args.stop_at,
            make_decision=make,
            facts={"arm": args.arm, "levers": levers},
        )
        return 0 if reports and all(report.clean for report in reports) else 1
    if args.command == "ui":
        reports = summarize_browser_session(settings, args.records, args.pid, args.bank, args.out)
        return 0 if reports and all(report.clean for report in reports) else 1
    if args.command == "invalid-key":
        checks = run_invalid_key(settings, args.provider, args.out)
        return 0 if all(value for value in checks.values()) else 1
    names = {name for name in (args.only or "").split(",") if name}
    plan = [entry for entry in SEQUENCE if not names or entry[0] in names]
    if not plan:
        print(f"no such run in {[entry[0] for entry in SEQUENCE]}", file=sys.stderr)
        return 2
    reports = run_session(settings, args.provider, args.out, sequence=plan, stop_at=args.stop_at)
    return 0 if reports and all(report.clean for report in reports) else 1


if __name__ == "__main__":
    raise SystemExit(main())
