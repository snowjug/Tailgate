"""Golden snapshot of the original two domains: they must stay byte-identical.

`fixtures/verifier_golden_v1.json` was recorded from the verifier of commit 3736166, before the
devops domain existed, with `python tests/test_verifier_golden.py` (it prints the snapshot).
For every e-commerce and ticketing test it holds the serialised result of a grid of strategies
(none, exactly the required set, every countermeasure of the domain, each single one) and seeds,
the domain tables, and one scripted run per domain. Replaying the grid against the current code
must reproduce every entry. Never re-record the file from changed code: a new guarantee gets a
new fixture, so this one keeps describing the behaviour it was recorded from.
"""

import json
from pathlib import Path
from typing import Any

import pytest

from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.null import NullMemory
from tailgate.models import Decision
from tailgate.orchestrator import Orchestrator
from tailgate.verifier.catalog import LESSONS, REQUIRED_FIXES, catalog, countermeasures
from tailgate.verifier.engine import execute

FIXTURE = Path(__file__).parent / "fixtures" / "verifier_golden_v1.json"
LOAD = "EC-LOAD-TIMEOUT"  # 10,000 simulated payments: two seeds and three strategies only
SEEDS = [0, 1, 42, 99]
TESTS_BY_DOMAIN = {
    "ecommerce": [LOAD, "EC-RESERVATION-EXPIRY", "EC-DUPLICATE-CALLBACK"],
    "ticketing": [
        "TK-PAY-AFTER-EXPIRY",
        "TK-DUP-ALLOCATION",
        "TK-REPEATED-CALLBACK",
        "TK-PAID-NO-SEAT",
        "TK-CANCEL-BOOK-RACE",
    ],
}
ORIGINAL_TESTS = [test_id for ids in TESTS_BY_DOMAIN.values() for test_id in ids]
DECISIONS = {
    "ecommerce": "Launch the festival flash sale",
    "ticketing": "Launch a ticket platform holding seats during payment",
}


def strategies(test_id: str, domain: str) -> dict[str, list[str]]:
    available = countermeasures(domain)
    plan = {"none": [], "required": sorted(REQUIRED_FIXES[test_id]), "all": sorted(available)}
    if test_id != LOAD:
        plan.update({f"only {name}": [name] for name in available})
    return plan


def results(test_ids: list[str]) -> dict[str, dict[str, Any]]:
    recorded = {}
    for domain, owned in TESTS_BY_DOMAIN.items():
        for test_id in [name for name in owned if name in test_ids]:
            for label, strategy in strategies(test_id, domain).items():
                for seed in [0, 42] if test_id == LOAD else SEEDS:
                    result = execute(test_id, strategy, seed)
                    recorded[f"{test_id}|{label}|{seed}"] = result.model_dump()
    return recorded


def scripted_run(domain: str) -> dict[str, Any]:
    decision = Decision(decision=DECISIONS[domain], domain=domain)
    run = Orchestrator(ScriptedLLM(), NullMemory()).run(decision)
    return {
        "status": run.status,
        "errors": run.errors,
        "rounds": [round_.model_dump() for round_ in run.rounds],
        "final_strategy": run.final_strategy.model_dump() if run.final_strategy else None,
        "final_regression": [result.model_dump() for result in run.final_regression],
        "report": run.report,
        "events": [event.kind for event in run.events],
    }


def tables() -> dict[str, Any]:
    return {
        "catalog": {
            domain: [spec.model_dump() for spec in catalog(domain)] for domain in TESTS_BY_DOMAIN
        },
        "countermeasures": {domain: countermeasures(domain) for domain in TESTS_BY_DOMAIN},
        "required_fixes": {test_id: sorted(REQUIRED_FIXES[test_id]) for test_id in ORIGINAL_TESTS},
        "lessons": LESSONS,
    }


def render(snapshot: dict[str, Any]) -> str:
    """One line per recorded entry, so a diff or a grep shows exactly which entry changed."""
    sections = []
    for name, value in snapshot.items():
        if name in {"results", "scripted_runs"}:
            entries = ",\n".join(
                f"    {json.dumps(key)}: {json.dumps(entry)}" for key, entry in value.items()
            )
            sections.append(f"  {json.dumps(name)}: {{\n{entries}\n  }}")
        else:
            sections.append(f"  {json.dumps(name)}: {json.dumps(value)}")
    return "{\n" + ",\n".join(sections) + "\n}\n"


def same(left: Any, right: Any) -> bool:
    """Serialised equality, so key order and number formatting count as well."""
    return json.dumps(left) == json.dumps(right)


@pytest.fixture(scope="module")
def golden() -> dict[str, Any]:
    return json.loads(FIXTURE.read_text())


@pytest.mark.parametrize("table", ["catalog", "countermeasures", "required_fixes", "lessons"])
def test_domain_tables_of_the_original_domains_serialise_exactly_as_before(golden, table):
    assert same(tables()[table], golden[table])


@pytest.mark.parametrize("test_id", ORIGINAL_TESTS)
def test_every_recorded_execution_is_reproduced_byte_for_byte(golden, test_id):
    recorded = {
        key: entry for key, entry in golden["results"].items() if key.startswith(f"{test_id}|")
    }
    replayed = results([test_id])
    assert recorded and set(replayed) == set(recorded)
    assert [key for key in recorded if not same(replayed[key], recorded[key])] == []


@pytest.mark.parametrize("domain", list(TESTS_BY_DOMAIN))
def test_the_scripted_story_of_each_original_domain_is_unchanged(golden, domain):
    assert same(scripted_run(domain), golden["scripted_runs"][domain])


if __name__ == "__main__":
    print(
        render(
            {
                **tables(),
                "results": results(ORIGINAL_TESTS),
                "scripted_runs": {domain: scripted_run(domain) for domain in TESTS_BY_DOMAIN},
            }
        ),
        end="",
    )
