"""Measure what a disposable per-visitor Hindsight bank costs, against the real service.

The public site gives a visitor with Memory ON a bank of their own (`tg-visit-<random>`), so a
second run can learn from the first without anyone writing to the curated bank. Whether that is
cheap and reliable is a measurement, not a guess: each cycle below creates a bank, recalls from it
empty, retains two verified lessons, recalls them back, reflects and deletes the bank, through the
same adapter the application uses. Every call's latency is the adapter's own record. Nothing is
retained that the Verifier did not execute, and every bank is deleted at the end of its cycle.

    python -m tailgate.bankprobe --cycles 3 --out results/real-test/phase6/visitor-bank-probe
"""

import argparse
import json
import secrets
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from tailgate.config import Settings
from tailgate.memory.hindsight import DISPOSABLE_PREFIXES, HindsightMemory
from tailgate.memory.models import VerifiedExperience
from tailgate.provenance import code_provenance
from tailgate.verifier.engine import execute

QUERY = "Launch a festival flash sale with limited stock and a payment processor."
# Two executed e-commerce failures with the fix sets the Verifier proved: a recall has two to find.
LESSONS = (
    ("EC-LOAD-TIMEOUT", ["capacity_increase", "waiting_queue"]),
    (
        "EC-RESERVATION-EXPIRY",
        ["payment_reconciliation", "reservation_validation", "state_transition_rules"],
    ),
)


def experiences(seed: int = 42) -> list[VerifiedExperience]:
    """Verifier-executed failures with their executed fixes: the only thing memory accepts."""
    found = []
    for test_id, fix in LESSONS:
        failure = execute(test_id, [], seed)
        found.append(VerifiedExperience.of("probe", failure, execute(test_id, fix, seed)))
    return found


def step(name: str, memory: HindsightMemory, call: Callable[[], Any]) -> dict[str, Any]:
    """One call of the cycle: its wall-clock time and the backend calls the adapter recorded."""
    started = time.perf_counter()
    outcome: dict[str, Any] = {"step": name, "ok": True}
    try:
        outcome["value"] = call()
    except Exception as exc:
        outcome.update(ok=False, error=type(exc).__name__, http_status=getattr(exc, "status", None))
    outcome["seconds"] = round(time.perf_counter() - started, 3)
    outcome["operations"] = [
        {key: value for key, value in op.model_dump().items() if key not in {"query", "at"}}
        for op in memory.drain_operations()
    ]
    return outcome


def cycle(settings: Settings, bank: str, client: Any = None) -> dict[str, Any]:
    """Create, recall (empty), retain, recall, reflect and delete one disposable bank."""
    if not bank.startswith(DISPOSABLE_PREFIXES):
        raise ValueError("The probe writes to disposable banks only, never to a curated one")
    memory = HindsightMemory(bank, settings, client=client)
    lessons = experiences()
    steps: list[dict[str, Any]] = []
    try:
        steps.append(step("create_bank", memory, memory.create_bank))
        empty = step("recall_empty", memory, lambda: len(memory.recall(QUERY)))
        steps.append(empty)
        for lesson in lessons:
            steps.append(
                step(f"retain_{lesson.failure.test_id}", memory, lambda x=lesson: memory.retain(x))
            )
        recalled: list[str] = []

        def recall_back() -> int:
            nonlocal recalled
            recalled = [item.id for item in memory.recall(QUERY)]
            return len(recalled)

        steps.append(step("recall_after_retain", memory, recall_back))
        steps.append(step("reflect", memory, lambda: len(memory.reflect(QUERY))))
    finally:
        steps.append(step("delete_bank", memory, memory.delete_bank))
        steps.append(step("overview_after_delete", memory, lambda: memory.overview().bank_exists))
        memory.close()
    return {
        "bank": bank,
        "retained_ids": [lesson.id for lesson in lessons],
        "recalled_ids": recalled,
        "every_retained_lesson_recalled": set(recalled) >= {lesson.id for lesson in lessons},
        "bank_gone_after_delete": next(
            (s.get("value") is False for s in steps if s["step"] == "overview_after_delete"), None
        ),
        "steps": steps,
    }


def run(settings: Settings, cycles: int, out: Path) -> dict[str, Any]:
    if not settings.hindsight_api_key.get_secret_value():
        raise SystemExit("HINDSIGHT_API_KEY is absent: nothing to measure.")
    results = [cycle(settings, f"tg-visit-probe-{secrets.token_hex(6)}") for _ in range(cycles)]
    record = {
        "label": "real Hindsight Cloud, disposable banks, not a benchmark",
        "measured_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "hindsight_url": settings.hindsight_api_url,
        "provenance": code_provenance(),
        "cycles": results,
    }
    out.mkdir(parents=True, exist_ok=True)
    (out / "probe.json").write_text(json.dumps(record, indent=2) + "\n")
    return record


def table(record: dict[str, Any]) -> str:
    names = [s["step"] for s in record["cycles"][0]["steps"]]
    rows = ["| step | " + " | ".join(f"cycle {i + 1}" for i in range(len(record["cycles"]))) + " |"]
    rows.append("|---|" + "---|" * len(record["cycles"]))
    for name in names:
        cells = []
        for one in record["cycles"]:
            found = next((s for s in one["steps"] if s["step"] == name), None)
            cells.append(
                "n/a"
                if found is None
                else f"{found['seconds']} s{'' if found['ok'] else ' FAILED'}"
            )
        rows.append(f"| {name} | " + " | ".join(cells) + " |")
    return "\n".join(rows)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--cycles", type=int, default=3)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    record = run(Settings(), args.cycles, args.out)
    print(table(record))
    return 0 if all(c["bank_gone_after_delete"] for c in record["cycles"]) else 1


if __name__ == "__main__":
    raise SystemExit(main())
