from tailgate.llm.base import LLM, ask
from tailgate.models import Decision, Strategy
from tailgate.verifier.catalog import countermeasures
from tailgate.verifier.engine import TestResult


def plan(
    llm: LLM, decision: Decision, current: Strategy | None, failures: list[TestResult]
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
            "failures": [failure.model_dump() for failure in failures],
        },
        Strategy,
        validate,
    )
