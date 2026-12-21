import json
import logging
import sqlite3
from pathlib import Path

from pydantic import ValidationError

from tailgate.models import Run

logger = logging.getLogger(__name__)


def readable(records: list[str]) -> list[Run]:
    """The runs this release can read. A record it cannot read (one a newer release wrote, before a
    roll-back) is skipped, so that a stranger neither stops the server starting nor makes the memory
    page answer 500. Only how many were skipped is logged, never what they held."""
    runs: list[Run] = []
    skipped = 0
    for record in records:
        try:
            runs.append(Run.model_validate_json(record))
        except ValidationError:
            skipped += 1
    if skipped:
        logger.warning("skipped %d stored run(s) this release cannot read", skipped)
    return runs


class Store:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute(
                "CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, record TEXT NOT NULL)"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS benchmarks (id TEXT PRIMARY KEY, record TEXT NOT NULL)"
            )

    def connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path, timeout=30)

    def save(self, run: Run) -> None:
        with self.connect() as db:
            db.execute(
                "INSERT INTO runs(id, record) VALUES (?, ?) "
                "ON CONFLICT(id) DO UPDATE SET record=excluded.record",
                (run.id, run.model_dump_json()),
            )

    def get(self, run_id: str) -> Run | None:
        with self.connect() as db:
            row = db.execute("SELECT record FROM runs WHERE id = ?", (run_id,)).fetchone()
        return Run.model_validate_json(row[0]) if row else None

    def transition(self, run_id: str, expected: str, new: str) -> bool:
        """Change a run's status only if it still is `expected`, in one statement: of several
        callers racing for the same change exactly one gets True."""
        with self.connect() as db:
            changed = db.execute(
                "UPDATE runs SET record = json_set(record, '$.status', ?) "
                "WHERE id = ? AND json_extract(record, '$.status') = ?",
                (new, run_id, expected),
            ).rowcount
        return changed == 1

    def memory_runs(self, limit: int = 200) -> list[Run]:
        """The newest runs that had Memory ON, for reuse statistics."""
        with self.connect() as db:
            rows = db.execute(
                "SELECT record FROM runs WHERE json_extract(record, '$.request.memory') = 1 "
                "ORDER BY json_extract(record, '$.created_at') DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return readable([row[0] for row in rows])

    def interrupt_pending(self) -> None:
        with self.connect() as db:
            records = db.execute(
                "SELECT record FROM runs WHERE json_extract(record, '$.status') IN "
                "('queued', 'running')"
            ).fetchall()
        for run in readable([record for (record,) in records]):
            if run.status in {"queued", "running"}:
                run.status = "interrupted"
                run.errors.append(
                    "Server restarted before this run finished; resume it or submit a new run."
                )
                self.save(run)
        with self.connect() as db:
            jobs = db.execute("SELECT id, record FROM benchmarks").fetchall()
        for job_id, raw in jobs:
            job = json.loads(raw)
            if job["status"] in {"queued", "running"}:
                job["status"] = "interrupted"
                job["error"] = "Server restarted before benchmark completion."
                self.save_benchmark(job_id, job)

    def prune(self, created_before: str) -> int:
        """Delete saved runs created before an ISO timestamp (UTC); returns how many.

        Only this store is touched: the recordings committed to the repository are files."""
        with self.connect() as db:
            return db.execute(
                "DELETE FROM runs WHERE json_extract(record, '$.created_at') < ?",
                (created_before,),
            ).rowcount

    def any_active(self, run_ids: list[str]) -> bool:
        """Whether any of these saved runs is still queued or running."""
        with self.connect() as db:
            for start in range(0, len(run_ids), 500):
                chunk = run_ids[start : start + 500]
                marks = ",".join("?" * len(chunk))
                found = db.execute(
                    f"SELECT 1 FROM runs WHERE id IN ({marks}) "
                    "AND json_extract(record, '$.status') IN ('queued', 'running') LIMIT 1",
                    chunk,
                ).fetchone()
                if found:
                    return True
        return False

    def delete_runs(self, run_ids: list[str]) -> list[str]:
        """Delete these saved runs and no others, except any that is queued or running (a run that
        started or was resumed in the meantime keeps its record); returns the ids deleted."""
        deleted: list[str] = []
        with self.connect() as db:
            for start in range(0, len(run_ids), 500):
                chunk = run_ids[start : start + 500]
                marks = ",".join("?" * len(chunk))
                rows = db.execute(
                    f"DELETE FROM runs WHERE id IN ({marks}) "
                    "AND json_extract(record, '$.status') NOT IN ('queued', 'running') "
                    "RETURNING id",
                    chunk,
                ).fetchall()
                deleted.extend(row[0] for row in rows)
        return deleted

    def save_benchmark(self, job_id: str, record: dict[str, object]) -> None:
        with self.connect() as db:
            db.execute(
                "INSERT INTO benchmarks(id, record) VALUES (?, ?) "
                "ON CONFLICT(id) DO UPDATE SET record=excluded.record",
                (job_id, json.dumps(record)),
            )

    def get_benchmark(self, job_id: str) -> dict[str, object] | None:
        with self.connect() as db:
            row = db.execute("SELECT record FROM benchmarks WHERE id = ?", (job_id,)).fetchone()
        return json.loads(row[0]) if row else None
