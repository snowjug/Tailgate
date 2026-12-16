from tailgate.llm.base import LLM, ask
from tailgate.models import Attack, Decision, Strategy
from tailgate.verifier.catalog import catalog
from tailgate.verifier.engine import TestResult


def attack(
    llm: LLM,
    decision: Decision,
    strategy: Strategy,
    history: list[TestResult],
    lessons: list[dict[str, object]],
    reflection: str,
) -> tuple[Attack, str]:
    entries = catalog(decision.domain)
    allowed = {entry.id for entry in entries}

    def validate(proposal: Attack) -> None:
        if (
            len(proposal.test_ids) > decision.tests_per_round
            or len(set(proposal.test_ids)) != len(proposal.test_ids)
            or set(proposal.test_ids) - allowed
        ):
            raise ValueError("Choose distinct supported test IDs within the supplied test budget")

    return ask(
        llm,
        "Nemesis",
        {
            "decision": decision.decision,
            "domain": decision.domain,
            "objectives": decision.objectives,
            "constraints": decision.constraints,
            "current_plan": strategy.model_dump(),
            "catalog": [{"id": entry.id, "description": entry.description} for entry in entries],
            "history": [result.model_dump() for result in history],
            "recalled_lessons": lessons,
            "reflection": reflection,
            "test_budget": decision.tests_per_round,
        },
        Attack,
        validate,
    )
