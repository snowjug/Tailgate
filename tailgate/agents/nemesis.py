from tailgate.agents.compact import history_view, lessons_view
from tailgate.agents.strategist import slug
from tailgate.cases.context import nemesis_hint
from tailgate.cases.models import CaseContext
from tailgate.llm.base import LLM, ask
from tailgate.models import Attack, Decision, Strategy
from tailgate.protocol import NEMESIS_V2, PROTOCOLS
from tailgate.verifier.catalog import catalog
from tailgate.verifier.engine import TestResult


def guidance_for(decision: Decision) -> str:
    """The protocol's Nemesis sentence, plus the live profile's lever when the run asks for it."""
    guidance = PROTOCOLS[decision.protocol].nemesis_guidance
    if "fresh_tests" in decision.live and NEMESIS_V2 not in guidance:
        return f"{guidance} {NEMESIS_V2}".strip()
    return guidance


def normalizer(allowed: list[str], budget: int):
    """Map spelling variants to catalog ids, drop unknown or repeated ids, honour the budget."""
    known = {slug(name): name for name in allowed}

    def clean(raw: dict[str, object]) -> list[str]:
        value = raw.get("test_ids")
        if isinstance(value, str):
            value = [part for part in value.replace(";", ",").split(",") if part.strip()]
        if not isinstance(value, list):
            return []
        mapped = [known.get(slug(item)) if isinstance(item, str) else None for item in value]
        chosen = list(dict.fromkeys(name for name in mapped if name))
        if not chosen:
            return []  # nothing usable: leave it to validation and a repair prompt
        notes = []
        if dropped := [str(item) for item, name in zip(value, mapped, strict=True) if not name]:
            notes.append(f"ignored unsupported tests: {dropped}")
        if len(chosen) > budget:
            notes.append(f"kept the first {budget} of {len(chosen)} tests (the test budget)")
        raw["test_ids"] = chosen[:budget]
        return notes

    return clean


def attack(
    llm: LLM,
    decision: Decision,
    strategy: Strategy,
    history: list[TestResult],
    lessons: list[dict[str, object]],
    reflection: str,
    notes: list[str] | None = None,
    case: CaseContext | None = None,
) -> tuple[Attack, str]:
    """The Nemesis's choice of tests. For a visitor's own case (`case`, and only then) the catalog
    holds just the tests its analysis matched, and the guidance names the failure classes it read.
    """
    entries = [
        entry for entry in catalog(decision.domain) if case is None or entry.id in case.test_ids
    ]
    allowed = [entry.id for entry in entries]
    guidance = guidance_for(decision)
    if case is not None:
        guidance = f"{guidance} {nemesis_hint(case)}".strip()

    def validate(proposal: Attack) -> None:
        if (
            len(proposal.test_ids) > decision.tests_per_round
            or len(set(proposal.test_ids)) != len(proposal.test_ids)
            or set(proposal.test_ids) - set(allowed)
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
            "history": [history_view(result) for result in history],
            "recalled_lessons": lessons_view(lessons),
            "reflection": reflection,
            "test_budget": decision.tests_per_round,
        },
        Attack,
        validate,
        normalizer(allowed, decision.tests_per_round),
        notes,
        guidance,
    )
