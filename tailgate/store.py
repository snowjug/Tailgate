import sqlite3
from pathlib import Path

from tailgate.models import Run


class Store:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute(
                "CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, record TEXT NOT NULL)"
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

    def interrupt_pending(self) -> None:
        with self.connect() as db:
            records = db.execute("SELECT record FROM runs").fetchall()
        for (record,) in records:
            run = Run.model_validate_json(record)
            if run.status in {"queued", "running"}:
                run.status = "interrupted"
                run.errors.append("Server restarted before this run finished; submit a new run.")
                self.save(run)
