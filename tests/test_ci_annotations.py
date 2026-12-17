from dataclasses import dataclass

from ci_annotations import annotation

ON_ACTIONS = {"GITHUB_ACTIONS": "true"}


@dataclass
class FakeReport:
    failed: bool = True
    when: str = "call"
    nodeid: str = "tests/test_x.py::test_y"
    longreprtext: str = "def test_y():\n>       assert 1 == 2\nE       assert 1 == 2"


def test_a_failure_on_github_actions_is_named_with_the_error_line():
    line = annotation(FakeReport(), ON_ACTIONS)
    assert line == (
        "::error title=pytest failed::tests/test_x.py::test_y (call): E       assert 1 == 2"
    )
    position_only = FakeReport(longreprtext="tests/test_x.py:2: AssertionError")
    assert annotation(position_only, ON_ACTIONS) == (
        "::error title=pytest failed::tests/test_x.py::test_y (call): "
        "tests/test_x.py:2: AssertionError"
    )


def test_nothing_is_printed_off_github_actions_or_for_a_pass():
    assert annotation(FakeReport(), {}) is None
    assert annotation(FakeReport(failed=False), ON_ACTIONS) is None


def test_characters_that_would_end_the_command_are_escaped():
    report = FakeReport(longreprtext="E   100% wrong\r\nE   next line")
    line = annotation(report, ON_ACTIONS)
    assert line is not None
    assert "\n" not in line and "\r" not in line
    assert line.endswith("E   100%25 wrong")
