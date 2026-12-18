"""The placeholder is gone from everything that ships; the places that may name it are pinned.

The owner's rule is that no screen, document or generated report shows the placeholder: a value
that was not measured is described in words. Three kinds of place may still contain the word, and
each is exact: the hash-pinned registered text of the v2 pre-registration (it may not be edited),
the dated progress log (it quotes the owner and describes the old display), and tests that assert
the word's absence.
"""

import re
from pathlib import Path

from test_protocol import registered_section

ROOT = Path(__file__).resolve().parent.parent
# Spelled in two parts so that this file is not one of its own hits.
WORD = re.compile(r"\b" + "TB" + "D" + r"\b", re.IGNORECASE)
SCANNED = (
    "README.md",
    "AGENTS.md",
    "Makefile",
    "docs/*.md",
    "frontend/src/**/*",
    "frontend/e2e/**/*",
    "frontend/e2e-static/**/*",
    "frontend/scripts/**/*",
    "tailgate/**/*",
    "tests/**/*",
    "deploy/**/*",
    ".github/workflows/**/*",
)
TEXT_SUFFIXES = {
    ".py",
    ".ts",
    ".tsx",
    ".css",
    ".md",
    ".mjs",
    ".json",
    ".yml",
    ".yaml",
    ".sh",
    ".conf",
    ".html",
    ".svg",
    ".toml",
    "",
}
SKIPPED_DIRS = {"node_modules", "dist", "__pycache__", ".venv"}
FROZEN = "docs/BENCHMARK_V2.md"
HISTORY = "docs/PROGRESS.md"
ASSERTS_ABSENCE = re.compile(r"\bnot in\b|\.not\.to\w+\(|\.toBeNull\(\)")
ABSENCE_TESTS = {
    "tests/test_report.py": 3,
    "tests/test_benchmark_v3.py": 1,
    "frontend/src/components/lab/Data.test.tsx": 1,
    "frontend/e2e/helpers.ts": 1,
}
FROZEN_HITS = 3


def scanned_files(root: Path) -> list[Path]:
    found = {
        path
        for pattern in SCANNED
        for path in root.glob(pattern)
        if path.is_file()
        and path.suffix in TEXT_SUFFIXES
        and not SKIPPED_DIRS & set(path.relative_to(root).parts)
    }
    return sorted(found)


def hits(path: Path) -> list[tuple[int, int, str]]:
    """Every occurrence as (line number, character offset in the file, the line)."""
    if not path.is_file():
        return []
    text = path.read_text(errors="ignore")
    lines = text.splitlines()
    found: list[tuple[int, int, str]] = []
    for match in WORD.finditer(text):
        line_no = text.count("\n", 0, match.start()) + 1
        found.append((line_no, match.start(), lines[line_no - 1]))
    return found


def violations(root: Path) -> list[str]:
    """Occurrences outside the three kinds of place that may name the placeholder."""
    found: list[str] = []
    for path in scanned_files(root):
        rel = path.relative_to(root).as_posix()
        if rel == HISTORY:
            continue
        frozen_end = len(registered_section(path.read_text())) if rel == FROZEN else 0
        for line_no, offset, line in hits(path):
            if rel == FROZEN and offset < frozen_end:
                continue
            if rel in ABSENCE_TESTS and ASSERTS_ABSENCE.search(line):
                continue
            found.append(f"{rel}:{line_no}: {line.strip()[:100]}")
    return found


def stale_allowances(root: Path) -> list[str]:
    """Allowances that no longer match their files, so the list cannot outlive what it excuses."""
    stale: list[str] = []
    expected = {**ABSENCE_TESTS, FROZEN: FROZEN_HITS}
    for rel, count in expected.items():
        found = len(hits(root / rel))
        if found != count:
            stale.append(f"{rel} has {found} occurrences, the allowance says {count}")
    return stale


def test_the_placeholder_shows_up_nowhere_it_is_not_allowed():
    assert violations(ROOT) == []


def test_every_allowance_still_matches_its_file():
    assert stale_allowances(ROOT) == []


def test_the_scan_covers_the_whole_product_and_its_gates():
    names = {path.relative_to(ROOT).as_posix() for path in scanned_files(ROOT)}
    assert {
        "README.md",
        "docs/BENCHMARK_V3.md",
        "tailgate/report.py",
        "frontend/src/components/lab/LabScreen.tsx",
        "frontend/e2e/helpers.ts",
        "frontend/e2e-static/static.spec.ts",
        "deploy/smoke.sh",
        "tests/test_no_tbd.py",
    } <= names
    assert not any("node_modules" in name or "__pycache__" in name for name in names)


def test_the_scan_catches_the_word_where_it_must_not_be(tmp_path: Path):
    word = "TB" + "D"
    (tmp_path / "docs").mkdir()
    (tmp_path / "README.md").write_text(f"| Rounds required | {word} |\n")
    (tmp_path / "docs" / "BENCHMARK_V3.md").write_text("Nothing here.\n")
    assert violations(tmp_path) == [f"README.md:1: | Rounds required | {word} |"]


def test_only_the_frozen_text_of_the_v2_registration_may_name_it(tmp_path: Path):
    word = "TB" + "D"
    (tmp_path / "docs").mkdir()
    page = tmp_path / FROZEN
    page.write_text(
        f"Registered: stays `{word}`.\n<!-- registered:end -->\nPublished later: shows {word}.\n"
    )
    assert violations(tmp_path) == [f"{FROZEN}:3: Published later: shows {word}."]


def test_a_test_may_name_it_only_to_assert_its_absence(tmp_path: Path):
    word = "TB" + "D"
    (tmp_path / "tests").mkdir()
    page = tmp_path / "tests" / "test_report.py"
    page.write_text(f'assert "{word}" not in block\nprint("{word}")\n')
    assert violations(tmp_path) == [f'tests/test_report.py:2: print("{word}")']


def test_a_stale_allowance_is_reported(tmp_path: Path):
    (tmp_path / "docs").mkdir()
    (tmp_path / FROZEN).write_text("No placeholder left in the frozen text.\n")
    assert f"{FROZEN} has 0 occurrences, the allowance says {FROZEN_HITS}" in stale_allowances(
        tmp_path
    )
