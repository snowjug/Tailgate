from tailgate.agents.compact import failure_view
from tailgate.llm.base import LLM, ask
from tailgate.models import Consequences, Strategy
from tailgate.verifier.engine import TestResult


def consequences(llm: LLM, strategy: Strategy, failure: TestResult) -> tuple[Consequences, str]:
    return ask(
        llm,
        "Swarm",
        {
            "countermeasures": strategy.countermeasures,
            "executed_evidence": failure_view(failure),
            "instruction": "Describe plausible consequences, never measured outcomes.",
        },
        Consequences,
    )
