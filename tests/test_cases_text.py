"""A visitor's text is hostile input: cleaned once, shown as text; a model's words must be plain."""

import pytest

from tailgate.cases.text import clean, excerpt, neutral, plain


def test_control_hidden_and_surrogate_characters_go_and_lines_come_out_plain():
    dirty = "a\u202eb\u200bc\x00d\ud800e\tf\r\n\r\n\r\n\r\ng   \u2028h"
    assert clean(dirty) == "abcde f\n\ng\nh"


def test_a_lone_surrogate_cannot_survive_to_be_encoded_or_logged():
    assert clean("x\ud800y").encode() == b"xy"


def test_windows_line_endings_are_one_line_break_not_two():
    assert clean("first line\r\nsecond line\r\nthird") == "first line\nsecond line\nthird"


def test_a_text_made_only_of_hidden_characters_is_empty():
    assert clean("\u200b\u202e\x00 " * 100) == ""


@pytest.mark.parametrize(
    "words",
    [
        "<b>bold</b>",
        "see [here](http://x.test)",
        "run `rm -rf`",
        "go to https://x.test now",
        "visit www.x.test now",
        "javascript:alert(1)",
        "a &lt; b",
        "&#60;script",
    ],
)
def test_words_a_model_wrote_may_not_carry_markup_links_or_code(words):
    with pytest.raises(ValueError, match="plain words"):
        plain(words, 200)


def test_plain_words_pass_and_the_length_and_one_line_rules_hold():
    assert plain("Two nurses may claim the last bed.", 80) == "Two nurses may claim the last bed."
    with pytest.raises(ValueError, match="at most 10 characters"):
        plain("x" * 11, 10)
    with pytest.raises(ValueError, match="one plain line"):
        plain("a\nb", 10)
    with pytest.raises(ValueError, match="one plain line"):
        plain("a\u200bb", 10)
    with pytest.raises(ValueError, match="one plain line"):
        plain(" padded", 10)


def test_an_excerpt_keeps_the_words_but_not_the_tags_or_addresses_and_is_cut_at_a_word():
    shown = excerpt(
        "Use <script>alert(1)</script> and see https://evil.test/x now " + "word " * 100, 80
    )
    assert "<" not in shown and ">" not in shown and "evil.test" not in shown
    assert "(link removed)" in shown
    assert len(shown) <= 80 and shown.endswith("…") and not shown[:-1].endswith(" ")


def test_a_short_text_is_its_own_excerpt_made_neutral():
    assert excerpt("Latency < 200 ms matters", 80) == "Latency 200 ms matters"
    assert neutral("`code` and <tag>") == "code and tag"
