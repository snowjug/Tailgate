import re

from tailgate.agents.compact import failure_view
from tailgate.llm.base import LLM, ask
from tailgate.models import Decision, Strategy
from tailgate.verifier.catalog import countermeasures
from tailgate.verifier.engine import TestResult

GUIDANCE = (
    "Repair the violated clauses of the failures: keep every existing countermeasure and add "
    "only the fewest that the failures justify; unrelated protections add cost."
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


def plan(
    llm: LLM,
    decision: Decision,
    current: Strategy | None,
    failures: list[TestResult],
    notes: list[str] | None = None,
) -> tuple[Strategy, str]:
    allowed = countermeasures(decision.domain)

    def validate(strategy: Strategy) -> None:
        if set(strategy.countermeasures) - set(allowed):
            raise ValueError("Use only countermeasure IDs from the supplied catalog")

    return ask(
        llm,
        "Strategist",
        {
            "decision": decision.decision,
            "domain": decision.domain,
            "objectives": decision.objectives,
            "constraints": decision.constraints,
            "countermeasure_catalog": allowed,
            "current_plan": current.model_dump() if current else None,
            "failures": [failure_view(failure) for failure in failures],
        },
        Strategy,
        validate,
        normalizer(allowed),
        notes,
        GUIDANCE,
    )
