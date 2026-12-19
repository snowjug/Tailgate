"""Text from a stranger, and text a model wrote about it.

A visitor's case is hostile input. It is cleaned once, here (control and format characters go, a
lone surrogate cannot survive, the length is capped), it is only ever shown as text, and no
instruction inside it is followed. What the analyst model writes about it must pass `plain`: words
on one line, with no markup, link or code, so nothing it says can render as anything but text.
"""

import re
import unicodedata

CASE_MIN = 40
CASE_MAX = 4000

# Controls, format characters (bidirectional overrides, zero-width), surrogates, private use and
# unassigned code points are never text a person typed.
NOT_TEXT = frozenset({"Cc", "Cf", "Cs", "Co", "Cn"})
LINE_BREAKS = frozenset("\r\n\u2028\u2029\x85")
MARKUP = re.compile(
    r"[<>`]|\]\(|(?<![A-Za-z0-9])(?:https?:|www\.)|javascript:|&#?\w+;", re.IGNORECASE
)
LINK = re.compile(r"(?<![A-Za-z0-9])(?:https?://|www\.)\S+", re.IGNORECASE)


def clean(text: str) -> str:
    """The text as plain lines: no control, format, surrogate or private-use character, at most one
    blank line between paragraphs and no space at either end.

    The characters are filtered before the text is normalised: the other way round, a hidden
    character between a letter and its accent left the accent uncomposed, and cleaning the cleaned
    text again changed it. `plain` relies on `clean(clean(x)) == clean(x)`."""
    kept: list[str] = []
    for char in text.replace("\r\n", "\n"):
        category = unicodedata.category(char)
        if char in LINE_BREAKS:
            kept.append("\n")
        elif char == "\t" or category == "Zs":
            kept.append(" ")
        elif category not in NOT_TEXT:
            kept.append(char)
    lines: list[str] = []
    for line in unicodedata.normalize("NFC", "".join(kept)).split("\n"):
        stripped = line.strip()
        if stripped or (lines and lines[-1]):
            lines.append(stripped)
    return "\n".join(lines).strip()


def plain(text: str, limit: int) -> str:
    """One line of words as a model wrote it, or a `ValueError` that says what to repair."""
    if text != clean(text) or "\n" in text:
        raise ValueError("write one plain line: no line breaks, control or hidden characters")
    if not text:
        raise ValueError("write at least one word")
    if len(text) > limit:
        raise ValueError(f"write at most {limit} characters (this one has {len(text)})")
    if MARKUP.search(text):
        raise ValueError("write plain words: no HTML, markdown links, code, addresses or entities")
    return text


def neutral(text: str) -> str:
    """The visitor's own words made safe to show as an analysis field: no tag, code or address."""
    without_links = LINK.sub("(link removed)", text)
    return " ".join(MARKUP.sub(" ", without_links).split())


def excerpt(text: str, limit: int) -> str:
    """The start of the text on one line, cut at a word and ended with an ellipsis when cut."""
    line = neutral(text)
    if len(line) <= limit:
        return line
    cut = line[: limit - 1].rsplit(" ", 1)[0] or line[: limit - 1]
    return f"{cut.rstrip(' ,;:.')}…"
