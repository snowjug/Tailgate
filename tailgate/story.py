"""Record the guided story against a real Hindsight bank.

The story is two runs: e-commerce stores what it learned, ticket booking recalls it. The agents are
the labelled scripted ones, so no model request is spent; the memory is real. The two runs are
written as JSON, with a note about what they are, to be committed and replayed as the recorded
demo: the Memory Vault's activity strip then shows real Hindsight calls with their measured
latencies. A disposable bank is created for the story and deleted afterwards.

    python -m tailgate.story --out results/story
"""

import argparse
import json
import secrets
import sys
from collections.abc import Callable
from pathlib import Path

from tailgate.config import Settings
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.base import Memory
from tailgate.memory.hindsight import HindsightMemory
from tailgate.models import Decision, Run, timestamp
from tailgate.orchestrator import Orchestrator

# The same decisions the Studio sends for its guided story (frontend/src/lib/scenarios.ts).
STORY: tuple[Decision, ...] = (
    Decision(
        decision=(
            "Launch a festival flash sale on our existing payment and inventory infrastructure. "
            "Protect the customer experience when demand spikes."
        ),
        objectives=(
            "Maximize successful orders while keeping payment and allocation states consistent."
        ),
        constraints=(
            "Prefer existing infrastructure. Every recommendation must survive an executable test."
        ),
        domain="ecommerce",
        memory=True,
        provider="scripted",
        seed=42,
        max_rounds=3,
        tests_per_round=2,
    ),
    Decision(
        decision=(
            "Launch a ticket-booking platform that holds seats while customers complete payment. "
            "Prevent double bookings and inconsistent payments."
        ),
        objectives=(
            "Maximize successful orders while keeping payment and allocation states consistent."
        ),
        constraints=(
            "Prefer existing infrastructure. Every recommendation must survive an executable test."
        ),
        domain="ticketing",
        memory=True,
        provider="scripted",
        seed=42,
        max_rounds=3,
        tests_per_round=2,
    ),
)

MemoryFactory = Callable[[str, Settings], Memory]


def record_story(
    config: Settings,
    out: Path,
    bank: str,
    memory_factory: MemoryFactory = HindsightMemory,
) -> list[Run]:
    """Run the story on `bank`, write the records and a note into `out`, return the runs."""
    memory = memory_factory(bank, config)
    if isinstance(memory, HindsightMemory):
        memory.create_bank()
    runs: list[Run] = []
    try:
        for decision in STORY:
            llm = ScriptedLLM()
            run = Run(request=decision, source=llm.source, model=llm.model)
            runs.append(Orchestrator(llm, memory).run(decision, run))
    finally:
        if isinstance(memory, HindsightMemory):
            memory.delete_bank()
        memory.close()
    out.mkdir(parents=True, exist_ok=True)
    for run in runs:
        (out / f"{run.request.domain}.json").write_text(
            json.dumps(run.model_dump(mode="json"), indent=2) + "\n"
        )
    calls = [
        event.data
        for run in runs
        for event in run.events
        if event.kind == "memory_op" and event.data.get("source") == "hindsight"
    ]
    memory_line = (
        f"The memory is real: {len(calls)} Hindsight calls on the disposable bank `{bank}`, "
        "deleted afterwards. Each `memory_op` event holds the measured latency of one call."
        if calls
        else "The memory was an in-process scripted fixture, not Hindsight."
    )
    (out / "NOTE.md").write_text(
        "# Recorded story\n\n"
        f"Recorded {timestamp()} by `python -m tailgate.story`.\n\n"
        "* The agents are the labelled scripted ones (`source: scripted`): "
        "no model request was spent.\n"
        f"* {memory_line}\n"
        "* The Verifier is the real deterministic Verifier; every lesson was stored only after "
        "it executed the failure.\n"
        "* The app replays these two files as its recorded demo.\n"
    )
    return runs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="folder for the two records")
    parser.add_argument(
        "--bank",
        help="a disposable bank (must start with tg-test-); default: a fresh one",
    )
    args = parser.parse_args(argv)
    config = Settings()
    if not config.hindsight_api_key.get_secret_value():
        print(
            "HINDSIGHT_API_KEY is not set; the story needs a real Hindsight bank.", file=sys.stderr
        )
        return 2
    bank = args.bank or f"tg-test-story-{secrets.token_hex(4)}"
    if not bank.startswith("tg-test-"):
        print("The story only runs on a disposable bank (tg-test-...).", file=sys.stderr)
        return 2
    runs = record_story(config, args.out, bank)
    for run in runs:
        calls = [e.data for e in run.events if e.kind == "memory_op"]
        total = sum(float(call.get("latency_ms") or 0) for call in calls)
        print(
            f"{run.request.domain}: {run.status}, {len(run.events)} events, "
            f"{len(calls)} memory calls, {total / 1000:.1f} s in Hindsight"
        )
    print(f"written to {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
