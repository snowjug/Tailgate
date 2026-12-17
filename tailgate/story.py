"""Record the guided story against a real Hindsight bank.

The story is two runs: e-commerce stores what it learned, ticket booking recalls it. By default the
agents are the labelled scripted ones, so no model request is spent; with `--provider groq` or
`--provider gemini` a real model plays Strategist and Nemesis and the run spends that provider's
requests. The memory is real either way. The two runs are written as JSON, with a note about what
they are, to be committed and replayed as a recorded demo: the Memory Vault's activity strip then
shows real Hindsight calls with their measured latencies. A disposable bank is created for the
story and deleted afterwards.

    python -m tailgate.story --out results/story
    python -m tailgate.story --provider groq --out results/story-real
    python -m tailgate.story --provider gemini --out results/story-gemini
"""

import argparse
import json
import secrets
import sys
from collections.abc import Callable
from pathlib import Path

from tailgate.config import Settings
from tailgate.llm.base import LLM, Pacing
from tailgate.llm.gemini import GeminiLLM
from tailgate.llm.groq import GroqLLM
from tailgate.llm.limiter import RequestLimiter
from tailgate.llm.pacer import Pacer
from tailgate.llm.providers import KEY_VARIABLES, name_of
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.base import Memory
from tailgate.memory.hindsight import HindsightMemory
from tailgate.models import Decision, Run, timestamp
from tailgate.orchestrator import Orchestrator
from tailgate.protocol import PROTOCOLS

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

# The Studio's third world (frontend/src/lib/scenarios.ts). The recorded story has two chapters; the
# real-model test (tailgate/realtest.py) runs all three worlds.
DEVOPS = Decision(
    decision="Roll out a new release pipeline that deploys to a shared production environment.",
    objectives="Keep environments, release records and artifacts consistent.",
    constraints=(
        "Prefer existing infrastructure. Every recommendation must survive an executable test."
    ),
    domain="devops",
    memory=True,
    provider="scripted",
    seed=42,
    max_rounds=3,
    tests_per_round=2,
)

MemoryFactory = Callable[[str, Settings], Memory]
LLMFactory = Callable[[Decision], LLM]


class StoryIncomplete(RuntimeError):
    """A run did not complete, so there is no story worth saving."""


def decisions_for(provider: str) -> list[Decision]:
    """The decisions as the Studio sends them (a real model skips the Swarm to save requests)."""
    if provider == "scripted":
        return list(STORY)
    return [
        decision.model_copy(update={"provider": provider, "swarm": False}) for decision in STORY
    ]


def groq_llms(config: Settings, pacer: Pacer) -> LLMFactory:
    def make(decision: Decision) -> LLM:
        return GroqLLM(
            config,
            seed=decision.seed,
            temperature=PROTOCOLS[decision.protocol].temperature,
            pacer=pacer,
        )

    return make


def gemini_llms(config: Settings, limiter: RequestLimiter) -> LLMFactory:
    def make(decision: Decision) -> LLM:
        return GeminiLLM(
            config, temperature=PROTOCOLS[decision.protocol].temperature, pacer=limiter
        )

    return make


def agents_line(runs: list[Run], pacer: Pacing | None) -> str:
    if runs[0].source == "scripted":
        return (
            "The agents are the labelled scripted ones (`source: scripted`): "
            "no model request was spent."
        )
    models = sorted(
        {str(event.data["model"]) for run in runs for event in run.events if "model" in event.data}
    )
    limits = "free-tier limits" if runs[0].source == "groq" else "request limits"
    spent = (
        f"{pacer.requests} requests, {round(pacer.waited)} s waited for the {limits}"
        if pacer
        else "free-tier requests"
    )
    return (
        f"The agents are a real language model (`{', '.join(models) or runs[0].model}` through "
        f"{name_of(runs[0].source)}): {spent}. It is one run, not a benchmark: it says nothing "
        "about whether memory helps."
    )


def record_story(
    config: Settings,
    out: Path,
    bank: str,
    memory_factory: MemoryFactory = HindsightMemory,
    provider: str = "scripted",
    llm_factory: LLMFactory | None = None,
    pacer: Pacing | None = None,
) -> list[Run]:
    """Run the story on `bank`, write the records and a note into `out`, return the runs."""
    make_llm = llm_factory or (lambda decision: ScriptedLLM())
    memory = memory_factory(bank, config)
    if isinstance(memory, HindsightMemory):
        memory.create_bank()
    runs: list[Run] = []
    try:
        for decision in decisions_for(provider):
            llm = make_llm(decision)
            try:
                run = Run(request=decision, source=llm.source, model=llm.model)
                runs.append(Orchestrator(llm, memory).run(decision, run))
            finally:
                llm.close()
    finally:
        if isinstance(memory, HindsightMemory):
            memory.delete_bank()
        memory.close()
    unfinished = [f"{run.request.domain} {run.status}" for run in runs if run.status != "completed"]
    if unfinished:
        raise StoryIncomplete(f"not saved: {', '.join(unfinished)}")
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
    errors = [error for run in runs for error in run.errors]
    errors_line = (
        f"* {len(errors)} step errors are kept in the records exactly as they happened.\n"
        if errors
        else ""
    )
    label = "recorded demo" if provider == "scripted" else "recorded real-model run"
    (out / "NOTE.md").write_text(
        "# Recorded story\n\n"
        f"Recorded {timestamp()} by `python -m tailgate.story"
        f"{'' if provider == 'scripted' else f' --provider {provider}'}`.\n\n"
        f"* {agents_line(runs, pacer)}\n"
        f"* {memory_line}\n"
        "* The Verifier is the real deterministic Verifier; every lesson was stored only after "
        "it executed the failure.\n"
        f"{errors_line}"
        f"* The app replays these two files as its {label}.\n"
    )
    return runs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="folder for the two records")
    parser.add_argument(
        "--provider",
        choices=["scripted", "groq", "gemini"],
        default="scripted",
        help="who plays Strategist and Nemesis; groq and gemini spend real model requests",
    )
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
    if args.provider != "scripted" and not config.configured(args.provider):
        print(
            f"{KEY_VARIABLES[args.provider]} is not set; a real-model story needs it.",
            file=sys.stderr,
        )
        return 2
    bank = args.bank or f"tg-test-story-{secrets.token_hex(4)}"
    if not bank.startswith("tg-test-"):
        print("The story only runs on a disposable bank (tg-test-...).", file=sys.stderr)
        return 2
    pacer: Pacing | None = None
    llm_factory: LLMFactory | None = None
    if args.provider == "groq":
        groq_pacer = Pacer(
            state_path=config.runs_dir / "groq-quota.json",
            announce=lambda message: print(message, flush=True),
        )
        pacer, llm_factory = groq_pacer, groq_llms(config, groq_pacer)
    elif args.provider == "gemini":
        # A recording does not sleep through the daily cap: it stops and says so.
        limiter = RequestLimiter(
            rpm=config.gemini_rpm,
            daily_cap=config.gemini_daily_cap,
            max_wait=300.0,
            state_path=config.gemini_state_path,
            announce=lambda message: print(message, flush=True),
        )
        pacer, llm_factory = limiter, gemini_llms(config, limiter)

    try:
        runs = record_story(
            config,
            args.out,
            bank,
            provider=args.provider,
            llm_factory=llm_factory,
            pacer=pacer,
        )
    except StoryIncomplete as exc:
        print(exc, file=sys.stderr)
        return 1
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
