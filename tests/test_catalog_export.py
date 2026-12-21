"""The frontend draws an attack with the icon of its failure class before any verdict exists, so it
ships the static test catalog (test id, domain, failure class) as data/catalog.json. It must always
equal the backend catalog: the catalog is the single source of truth. It also names every number a
test observes (lib/explain.ts), so that a new world cannot show a raw key to a visitor.

The plain-language copy (frontend/src/copy/) is held to the same list: every world, test,
countermeasure and kind of event the backend can produce needs its everyday words, so adding one
without them breaks the build."""

import json
import re
from pathlib import Path

from tailgate.verifier.catalog import REQUIRED_FIXES, catalog, countermeasures
from tailgate.verifier.engine import execute

EXPORT = Path("frontend/src/data/catalog.json")
LABELS = Path("frontend/src/lib/explain.ts")
WORDS = Path("frontend/src/lib/countermeasures.ts")
ICONS = Path("frontend/src/components/hero/glyphs.ts")
COPY = Path("frontend/src/copy")
ORCHESTRATOR = Path("tailgate/orchestrator.py")


def test_the_frontend_catalog_is_exactly_the_backend_catalog():
    exported = [
        {"id": spec.id, "domain": spec.domain, "failure_class": spec.failure_class}
        for spec in catalog()
    ]
    assert json.loads(EXPORT.read_text()) == exported, (
        "frontend/src/data/catalog.json is out of date: regenerate it from the backend catalog"
    )


def test_the_exported_catalog_reveals_no_outcome_and_no_fix():
    text = EXPORT.read_text().lower()
    assert "passed" not in text and "countermeasure" not in text and "fix" not in text


def test_every_number_a_test_observes_has_a_name_on_the_page():
    named = set(re.findall(r"^  (\w+): \(", LABELS.read_text(), re.MULTILINE))
    seen: dict[str, str] = {}
    for spec in catalog():
        for fixes in ([], sorted(REQUIRED_FIXES[spec.id])):
            for key in execute(spec.id, fixes, 42).evidence:
                seen.setdefault(key, spec.id)
    unnamed = {key: test for key, test in seen.items() if key != "valid" and key not in named}
    assert not unnamed, (
        f"evidence keys with no label in lib/explain.ts (key: first test): {unnamed}"
    )


def test_every_countermeasure_of_every_world_has_words_and_an_icon_on_the_page():
    worded = set(re.findall(r"^  (\w+):", WORDS.read_text(), re.MULTILINE))
    drawn = set(re.findall(r"^  (\w+): [A-Z]\w+,", ICONS.read_text(), re.MULTILINE))
    missing = {
        f"{domain}: {fix}"
        for domain in {spec.domain for spec in catalog()}
        for fix in countermeasures(domain)
        if fix not in worded or fix not in drawn
    }
    assert not missing, f"countermeasures with no words or no icon on the page: {sorted(missing)}"


def _copy(name: str) -> dict:
    return json.loads((COPY / name).read_text())


# The countermeasure sets and seeds a clause is collected from: none, each alone, the required set
# and each of its members left out, all of them and each one left out, under the defaults and under
# a visitor's numbers. Together they reach every rule a test can report as broken.
SEEDS = (42, 7)
ASSUMED = {
    "load_multiplier": 3.0,
    "workers": 500,
    "confirmation_ratio": 2.0,
    "redeliveries": 20,
    "concurrency": 50,
}


def _runs(test_id: str, domain: str):
    every = countermeasures(domain)
    required = sorted(REQUIRED_FIXES[test_id])
    sets = [[], required, sorted(every)]
    sets += [[fix] for fix in every]
    sets += [sorted(set(required) - {fix}) for fix in required]
    sets += [sorted(set(every) - {fix}) for fix in every]
    for seed in SEEDS:
        for fixes in sets:
            yield execute(test_id, fixes, seed)
    for fixes in ([], required):
        yield execute(test_id, fixes, 42, ASSUMED)


def test_every_test_has_its_plain_words():
    words = _copy("tests.json")
    ids = {spec.id for spec in catalog()}
    assert set(words) == ids, (
        f"frontend/src/copy/tests.json must name exactly the catalog's tests; "
        f"missing {sorted(ids - set(words))}, left over {sorted(set(words) - ids)}"
    )
    for test_id, entry in words.items():
        for field in ("title", "story", "rule", "life"):
            assert str(entry.get(field, "")).strip(), f"{test_id} has no plain {field}"
        assert entry["measures"], f"{test_id} names no measurements"
        assert entry["main"] in entry["measures"], f"{test_id}: main is not one of its measures"
        assert entry["clauses"], f"{test_id} has no plain wording of what it reports as broken"


def test_every_number_a_test_observes_has_plain_words_and_its_expectation_is_made_of_data():
    words = _copy("tests.json")
    for spec in catalog():
        entry = words[spec.id]
        observed: set[str] = set()
        for result in _runs(spec.id, spec.domain):
            observed |= set(result.evidence) - {"valid"}
        measures = entry["measures"]
        plain = {key for key, measure in measures.items() if "derive" not in measure}
        assert observed <= plain, (
            f"{spec.id} observes {sorted(observed - plain)} with no plain label in tests.json"
        )
        assert plain <= observed, (
            f"{spec.id} names {sorted(plain - observed)}, which it never observes"
        )
        for key, measure in measures.items():
            assert str(measure["label"]).strip(), f"{spec.id}.{key} has no label"
            if "derive" in measure:
                terms = [part for part in measure["derive"].split() if part not in "+-"]
                assert set(terms) <= observed, f"{spec.id}.{key} derives from {terms}"
            for placeholder in re.findall(r"\{(\w+)\}", measure.get("should", "")):
                assert placeholder in observed, (
                    f"{spec.id}.{key} says 'should' with {{{placeholder}}}, which is not measured"
                )


def test_a_word_a_test_observes_is_a_word_or_has_a_plain_word_of_its_own():
    words = _copy("tests.json")
    for spec in catalog():
        for result in _runs(spec.id, spec.domain):
            for key, value in result.evidence.items():
                if isinstance(value, str) and len(value) == 1:
                    given = words[spec.id]["measures"][key].get("values", {})
                    assert value in given, (
                        f"{spec.id}.{key} observes the code {value!r}: give it a plain word "
                        "under `values` in tests.json"
                    )


def test_every_rule_a_test_can_report_broken_has_a_plain_sentence():
    words = _copy("tests.json")
    unmatched: dict[str, set[str]] = {}
    for spec in catalog():
        patterns = [re.compile(clause["match"]) for clause in words[spec.id]["clauses"]]
        for result in _runs(spec.id, spec.domain):
            for violation in result.violations or []:
                if not any(pattern.search(violation) for pattern in patterns):
                    unmatched.setdefault(spec.id, set()).add(violation)
    assert not unmatched, f"rules with no plain sentence in tests.json: {unmatched}"


def test_every_plain_sentence_about_a_broken_rule_is_used_and_fills_every_number_it_names():
    words = _copy("tests.json")
    for spec in catalog():
        seen = {clause["match"]: 0 for clause in words[spec.id]["clauses"]}
        for result in _runs(spec.id, spec.domain):
            for violation in result.violations or []:
                for clause in words[spec.id]["clauses"]:
                    found = re.search(clause["match"], violation)
                    if not found:
                        continue
                    seen[clause["match"]] += 1
                    used = {
                        int(number) for number in re.findall(r"\{(\d)(?:\||\})", clause["plain"])
                    }
                    assert used <= set(range(1, len(found.groups()) + 1)), (
                        f"{spec.id}: {clause['plain']!r} uses a number that the "
                        "sentence it rewrites lacks"
                    )
        unused = [
            clause["match"]
            for clause in words[spec.id]["clauses"]
            if seen[clause["match"]] == 0 and not clause.get("rare")
        ]
        assert not unused, f"{spec.id} has plain sentences for rules it never reports: {unused}"


def test_every_countermeasure_of_every_world_has_a_plain_name_and_sentence():
    words = _copy("countermeasures.json")
    needed = {
        fix for domain in {spec.domain for spec in catalog()} for fix in countermeasures(domain)
    }
    assert set(words) == needed, (
        f"frontend/src/copy/countermeasures.json must hold exactly the catalog's countermeasures; "
        f"missing {sorted(needed - set(words))}, left over {sorted(set(words) - needed)}"
    )
    for fix, entry in words.items():
        assert entry["name"].strip() and entry["does"].strip(), f"{fix} has no plain words"


def test_every_world_and_every_role_has_plain_words():
    worlds = _copy("worlds.json")
    domains = {spec.domain for spec in catalog()}
    assert set(worlds) == domains | {"custom"}
    for name, entry in worlds.items():
        for field in ("title", "situation", "analogy", "technical"):
            assert entry[field].strip(), f"world {name} has no {field}"
    roles = _copy("roles.json")
    assert set(roles) == {"planner", "attacker", "referee", "crowd", "memory"}
    for name, entry in roles.items():
        for field in ("technical", "name", "short", "job"):
            assert entry[field].strip(), f"role {name} has no {field}"


def test_every_kind_of_event_the_orchestrator_emits_has_plain_words():
    emitted = set(re.findall(r'emit\(\s*"(\w+)"', ORCHESTRATOR.read_text()))
    assert {"started", "test_result", "completed", "memory_op"} <= emitted, "the scan found nothing"
    words = _copy("events.json")
    assert set(words) == emitted, (
        f"frontend/src/copy/events.json must name exactly the events the orchestrator emits; "
        f"missing {sorted(emitted - set(words))}, left over {sorted(set(words) - emitted)}"
    )
    for kind, entry in words.items():
        assert entry["why"].strip(), f"{kind} has no plain reason"
