import re

from tailgate.agents.compact import failure_view
from tailgate.llm.base import LLM, QuotaPaused, StepError, ask
from tailgate.models import Decision, Strategy
from tailgate.verifier.catalog import countermeasures
from tailgate.verifier.engine import TestResult

GUIDANCE = (
    "Repair the violated clauses of the failures: keep every existing countermeasure and add "
    "only the fewest that the failures justify; unrelated protections add cost."
)
# The live profile's repair. It names no countermeasure and pairs none with a failure.
REPAIR_GUIDANCE = (
    "Your previous revision added no countermeasure, yet the listed failures were executed and "
    "failed under the current plan. Revise the plan again: keep every existing countermeasure "
    "and add the ones from `not_yet_chosen` that the failures justify."
)


def slug(name: str) -> str:
    return re.sub(r"[\s-]+", "_", name.strip().lower())


def normalizer(allowed: list[str]):
    """Deterministic clean-up so a fixable slip does not cost another provider request."""
    known = {slug(name): name for name in allowed}

    def clean(raw: dict[str, object]) -> list[str]:
        value = raw.get("countermeasures")
        if isinstance(value, str):
            value = [part for part in value.split(",") if part.strip()]
        if not isinstance(value, list):
            return []
        mapped = [known.get(slug(item)) if isinstance(item, str) else None for item in value]
        chosen = list(dict.fromkeys(name for name in mapped if name))
        dropped = [str(item) for item, name in zip(value, mapped, strict=True) if not name]
        if dropped and not chosen:
            return []  # nothing usable: leave it to validation and a repair prompt
        raw["countermeasures"] = chosen
        return [f"ignored unsupported countermeasures: {dropped}"] if dropped else []

    return clean


def brief(
    decision: Decision, current: Strategy | None, failures: list[TestResult]
) -> dict[str, object]:
    return {
        "decision": decision.decision,
        "domain": decision.domain,
        "objectives": decision.objectives,
        "constraints": decision.constraints,
        "countermeasure_catalog": countermeasures(decision.domain),
        "current_plan": current.model_dump() if current else None,
        "failures": [failure_view(failure) for failure in failures],
    }


def ask_for_plan(
    llm: LLM,
    decision: Decision,
    payload: dict[str, object],
    notes: list[str] | None,
    guidance: str,
) -> tuple[Strategy, str]:
    allowed = countermeasures(decision.domain)

    def validate(strategy: Strategy) -> None:
        if set(strategy.countermeasures) - set(allowed):
            raise ValueError("Use only countermeasure IDs from the supplied catalog")

    return ask(llm, "Strategist", payload, Strategy, validate, normalizer(allowed), notes, guidance)


def plan(
    llm: LLM,
    decision: Decision,
    current: Strategy | None,
    failures: list[TestResult],
    notes: list[str] | None = None,
) -> tuple[Strategy, str]:
    return ask_for_plan(llm, decision, brief(decision, current, failures), notes, GUIDANCE)


def revise(
    llm: LLM,
    decision: Decision,
    current: Strategy,
    failures: list[TestResult],
    notes: list[str],
) -> tuple[Strategy, str, dict[str, object] | None]:
    """The revision after executed failures; the third value describes a repair, if one was asked.

    With the live profile's `revision_repair`, a revision that adds no countermeasure is asked for
    once more, with the failing evidence and the names of the countermeasures not yet in the plan.
    """
    revised, model = plan(llm, decision, current, failures, notes)
    if "revision_repair" not in decision.live or set(revised.countermeasures) - set(
        current.countermeasures
    ):
        return revised, model, None
    missing = [
        name for name in countermeasures(decision.domain) if name not in current.countermeasures
    ]
    if not missing:
        return revised, model, None
    try:
        repaired, repair_model = ask_for_plan(
            llm,
            decision,
            {**brief(decision, current, failures), "not_yet_chosen": missing},
            notes,
            f"{GUIDANCE} {REPAIR_GUIDANCE}",
        )
    except QuotaPaused:
        raise
    except StepError as exc:
        notes.append(f"revision repair failed, the first revision was kept: {exc}")
        return revised, model, {"not_yet_chosen": missing, "added": []}
    added = [name for name in repaired.countermeasures if name not in current.countermeasures]
    return repaired, repair_model, {"not_yet_chosen": missing, "added": added}
