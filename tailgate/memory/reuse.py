"""Which stored runs reused which lesson: read from persisted run records, never inferred."""

from collections.abc import Iterable
from typing import Literal

from pydantic import BaseModel

from tailgate.memory.overview import VerifiedLesson
from tailgate.models import Run


class ReusedTest(BaseModel):
    """A test of the lesson's failure class that the run executed after recalling the lesson."""

    test_id: str
    round: int
    failed: bool
    fixed: bool


class ReuseRun(BaseModel):
    run_id: str
    domain: str
    created_at: str
    status: str
    via: Literal["recall", "lessons"]
    tests: list[ReusedTest]


class BankReuse(BaseModel):
    runs_examined: int
    by_document: dict[str, list[ReuseRun]]


def recalled_documents(run: Run, bank: str) -> dict[str, Literal["recall", "lessons"]]:
    """Documents a run recalled: from its Hindsight recall operations on this bank.

    A scripted fixture or another bank can share document ids (they are stable), so only
    operations the real service answered for this bank count. Records written before operation
    logging have no operations; their `lessons` list is all there is.
    """
    recalls = [
        event.data
        for event in run.events
        if event.kind == "memory_op" and event.data.get("op") == "recall"
    ]
    found: dict[str, Literal["recall", "lessons"]] = {}
    for data in recalls:
        ids = data.get("document_ids")
        if data.get("source") == "hindsight" and data.get("bank") == bank and data.get("ok"):
            for document_id in ids if isinstance(ids, list) else []:
                if isinstance(document_id, str):
                    found.setdefault(document_id, "recall")
    if not recalls:
        for lesson in run.lessons:
            if isinstance(lesson.get("id"), str):
                found.setdefault(str(lesson["id"]), "lessons")
    return found


def runs_on_bank(runs: Iterable[Run], bank: str) -> list[Run]:
    """The runs that made at least one memory call on this bank. A visitor's own reuse is computed
    from these alone: a record from before operation logging names no bank, and counting it would
    show another visitor's run beside a lesson that only shares its document id."""
    return [
        run
        for run in runs
        if any(event.kind == "memory_op" and event.data.get("bank") == bank for event in run.events)
    ]


def executed_tests(run: Run, failure_class: str) -> list[ReusedTest]:
    found = []
    for round_ in run.rounds:
        for result in round_.results:
            if result.failure_class != failure_class:
                continue
            rerun = next((r for r in round_.regression if r.test_id == result.test_id), None)
            failed = not result.passed
            found.append(
                ReusedTest(
                    test_id=result.test_id,
                    round=round_.number,
                    failed=failed,
                    fixed=failed and rerun is not None and rerun.passed,
                )
            )
    return found


def compute_reuse(runs: Iterable[Run], lessons: list[VerifiedLesson], bank: str) -> BankReuse:
    """For every lesson, the stored runs that recalled it, newest first."""
    stored = sorted(runs, key=lambda run: run.created_at, reverse=True)
    recalled = [(run, recalled_documents(run, bank)) for run in stored]
    by_document: dict[str, list[ReuseRun]] = {}
    for lesson in lessons:
        by_document[lesson.document_id] = [
            ReuseRun(
                run_id=run.id,
                domain=run.request.domain,
                created_at=run.created_at,
                status=run.status,
                via=ids[lesson.document_id],
                tests=executed_tests(run, lesson.failure_class),
            )
            for run, ids in recalled
            if lesson.document_id in ids
        ]
    return BankReuse(runs_examined=len(stored), by_document=by_document)
