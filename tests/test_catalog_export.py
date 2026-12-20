"""The frontend draws an attack with the icon of its failure class before any verdict exists, so it
ships the static test catalog (test id, domain, failure class) as data/catalog.json. It must always
equal the backend catalog: the catalog is the single source of truth. It also names every number a
test observes (lib/explain.ts), so that a new world cannot show a raw key to a visitor."""

import json
import re
from pathlib import Path

from tailgate.verifier.catalog import REQUIRED_FIXES, catalog, countermeasures
from tailgate.verifier.engine import execute

EXPORT = Path("frontend/src/data/catalog.json")
LABELS = Path("frontend/src/lib/explain.ts")
WORDS = Path("frontend/src/lib/countermeasures.ts")
ICONS = Path("frontend/src/components/hero/glyphs.ts")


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
