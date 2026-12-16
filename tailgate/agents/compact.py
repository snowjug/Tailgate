"""Compact prompt views: the free tier allows 8,000 tokens a minute."""

from collections.abc import Iterable

from tailgate.verifier.engine import TestResult


def failure_view(result: TestResult) -> dict[str, object]:
    return {
        "test_id": result.test_id,
        "invariant": result.invariant,
        "violations": result.violations,
        "evidence": {key: value for key, value in result.evidence.items() if key != "valid"},
        "countermeasures": result.countermeasures,
    }


def history_view(result: TestResult) -> dict[str, object]:
    return {
        "test_id": result.test_id,
        "passed": result.passed,
        "violations": result.violations[:2],
        "countermeasures": result.countermeasures,
    }


def lessons_view(lessons: Iterable[dict[str, object]]) -> list[dict[str, object]]:
    """One entry per distinct lesson: a recall returns many facts that share a lesson."""
    grouped: dict[tuple[object, object], dict[str, set[str]]] = {}
    for lesson in lessons:
        key = (lesson.get("failure_class"), lesson.get("lesson"))
        entry = grouped.setdefault(key, {"domains": set(), "verified_tests": set()})
        entry["domains"].add(str(lesson.get("domain", "")))
        if lesson.get("test_id"):
            entry["verified_tests"].add(str(lesson["test_id"]))
    return [
        {
            "failure_class": failure_class,
            "lesson": text,
            "domains": sorted(entry["domains"]),
            "verified_tests": sorted(entry["verified_tests"]),
        }
        for (failure_class, text), entry in sorted(grouped.items(), key=lambda item: str(item[0]))
    ]
