"""No tracked file may hold something shaped like a credential.

The pre-commit hook on the build VM blocks these shapes in a staged change; this is the same list
as a test, so a CI run on a fresh checkout catches one that got past it (or was committed from a
machine without the hook)."""

import re
import subprocess
from pathlib import Path

import pytest

SHAPES = {
    "Hindsight key": r"hsk_[0-9a-f]{16,}",
    "Groq key": r"gsk_[A-Za-z0-9]{20,}",
    "GitHub token": r"gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}",
    "AWS access key": r"AKIA[0-9A-Z]{16}",
    "Google AI Studio key (AQ. shape)": r"(^|[^A-Za-z0-9])AQ\.[A-Za-z0-9_-]{30,}",
    "Google API key (AIza shape)": r"AIza[0-9A-Za-z_-]{30,}",
    "private key": r"-----BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY-----",
}
BINARY = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".mp4", ".webm", ".pdf", ".woff2"}
LONGEST_TEXT_FILE = 3_000_000


def tracked() -> list[Path]:
    listing = subprocess.run(
        ["git", "ls-files", "-z"], capture_output=True, text=True, check=True
    ).stdout
    return [Path(name) for name in listing.split("\0") if name]


def sample(shape: str) -> str:
    """A string of each shape, assembled here so that this file holds none of them."""
    return {
        "Hindsight key": "hs" + "k_" + "0123456789abcdef" * 2,
        "Groq key": "gs" + "k_" + "A" * 24,
        "GitHub token": "gh" + "p_" + "B" * 36,
        "AWS access key": "AK" + "IA" + "C" * 16,
        "Google AI Studio key (AQ. shape)": " AQ" + "." + "d" * 40,
        "Google API key (AIza shape)": "AI" + "za" + "E" * 35,
        "private key": "-----BEGIN " + "PRIVATE KEY-----",
    }[shape]


@pytest.mark.parametrize("shape", SHAPES)
def test_each_shape_is_detected_in_a_sample_and_not_in_ordinary_text(shape):
    pattern = re.compile(SHAPES[shape])
    assert pattern.search(f"GEMINI_API_KEY={sample(shape)}\n"), shape
    assert not pattern.search("GEMINI_API_KEY=\nthe AQ. and AIza shapes are blocked by the hook")


def test_no_tracked_file_holds_a_credential():
    found = []
    for path in tracked():
        if path.suffix.lower() in BINARY or not path.is_file():
            continue
        if path.stat().st_size > LONGEST_TEXT_FILE:
            continue
        text = path.read_text(errors="ignore")
        found += [f"{path}: {shape}" for shape, rx in SHAPES.items() if re.search(rx, text)]
    assert found == []
