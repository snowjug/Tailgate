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
"""

import argparse
import json
import math
import os
import secrets
import shutil
import signal
import socket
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

from tailgate.config import Settings
from tailgate.llm.providers import KEY_VARIABLES
from tailgate.memory.hindsight import HindsightMemory
from tailgate.models import Decision
from tailgate.protocol import ROOT
from tailgate.provenance import code_provenance
from tailgate.story import DEVOPS, STORY

LABEL = "real model, single run, not a benchmark"
# The Studio's three worlds in order, Memory ON on one throwaway bank, then one run with Memory OFF.
SEQUENCE: list[tuple[str, str, bool]] = [
    ("ecommerce-on", "ecommerce", True),
    ("ticketing-on", "ticketing", True),
    ("devops-on", "devops", True),
    ("ecommerce-off", "ecommerce", False),
]
DECISIONS = {decision.domain: decision for decision in (*STORY, DEVOPS)}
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
) -> list[RunReport]:
    """Run the sequence on a throwaway stack and write the records and meta.json into `out`."""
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
            decision = DECISIONS[domain].model_copy(
                update={"provider": provider, "memory": memory, "swarm": False}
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
        ),
    )
    (out / "NOTE.md").write_text(note(provider, reports))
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
    browser = commands.add_parser("ui")
    browser.add_argument("--records", type=Path, required=True, help="the script's OUT folder")
    browser.add_argument("--pid", type=int, required=True, help="the backend pid `serve` printed")
    browser.add_argument("--bank", required=True, help="the throwaway bank `serve` printed")
    browser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.command == "report":
        print(report(args.root), end="")
        return 0
    settings = Settings()
    if args.command == "serve":
        serve(settings)
        return 0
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
