from tailgate.llm.base import LLM, ask
from tailgate.models import Consequences, Strategy
from tailgate.verifier.engine import TestResult


def consequences(llm: LLM, strategy: Strategy, failure: TestResult) -> tuple[Consequences, str]:
    return ask(
        llm,
        "Swarm",
        {
            "plan": strategy.model_dump(),
            "executed_evidence": failure.model_dump(),
            "instruction": "Describe plausible consequences, never measured outcomes.",
        },
        Consequences,
    )
