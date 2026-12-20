"""Remove the stored runs and analyses that a release cannot read, before that release is started.

deploy.sh runs this with the Python of the release it is about to start again, so a roll-back across
a change that let a run hold more than the older code knows (a new world, say) does not leave that
code with records it cannot parse: it reads every queued or running run when it starts and every
Memory ON run when the memory page is opened, and either would stop it or answer 500.

Only a record that fails validation is removed, and only how many is printed, never what they held.
When the release's package cannot be imported nothing is touched.

    purge_unreadable_runs.py <path to tailgate.sqlite3>
"""

import importlib
import sqlite3
import sys
from pathlib import Path

# (table, module, model): the records of each table, read as the release's own code reads them.
RECORDS = (
    ("runs", "tailgate.models", "Run"),
    ("analyses", "tailgate.cases.store", "StoredAnalysis"),
)


def purge(database: Path) -> int:
    try:
        from pydantic import ValidationError
    except ImportError:
        print("nothing removed: pydantic cannot be imported")
        return 0
    removed = 0
    with sqlite3.connect(database, timeout=30) as db:
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master")}
        for table, module, name in RECORDS:
            if table not in tables:
                continue
            try:
                model = getattr(importlib.import_module(module), name)
            except (ImportError, AttributeError):
                print(f"nothing removed from {table}: this release has no {module}.{name}")
                continue
            for key, record in db.execute(f"SELECT id, record FROM {table}").fetchall():
                try:
                    model.model_validate_json(record)
                except ValidationError:
                    db.execute(f"DELETE FROM {table} WHERE id = ?", (key,))
                    removed += 1
    print(f"removed {removed} stored record(s) this release cannot read")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        sys.exit(2)
    path = Path(sys.argv[1])
    sys.exit(purge(path) if path.is_file() else 0)
