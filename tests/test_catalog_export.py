"""The frontend draws an attack with the icon of its failure class before any verdict exists, so it
ships the static test catalog (test id, domain, failure class) as data/catalog.json. It must always
equal the backend catalog: the catalog is the single source of truth."""

import json
from pathlib import Path

from tailgate.verifier.catalog import catalog

EXPORT = Path("frontend/src/data/catalog.json")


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
