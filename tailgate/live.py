"""The live profile: orchestration choices that only real-model runs on the API can use.

A run records the levers it used in `request.live`. An empty list is the standard orchestration that
every benchmark runs (its requests are pinned byte for byte by tests/test_wire_golden.py), and a run
with any lever is never benchmark evidence: `validate_pair` refuses it. Every lever is measured in
docs/REAL_TEST.md before it is a default.

* `fresh_tests`: Nemesis is told that executed tests are re-run automatically, so it should choose
  tests that have not run yet (the sentence of protocol v2, tailgate.protocol.NEMESIS_V2).
* `revision_repair`: when the Strategist's revision adds no countermeasure after an executed
  failure, ask once more with the failing evidence and the names of the countermeasures that are
  not yet in the plan. The request never says which of them fixes which failure.
* `carry_failures`: the Strategist also sees every failure that is still failing in the latest
  regression, not only the failures of the round's own attack, so a failure the Nemesis stopped
  re-attacking is not forgotten.
"""

from typing import Literal

LiveLever = Literal["fresh_tests", "revision_repair", "carry_failures"]

# What `POST /api/runs` gives a Gemini run that does not say: all three levers, from the
# measurement in docs/REAL_TEST.md, which used Gemini only (a client sends `"live": []` for the
# standard orchestration). Groq runs, the scripted provider and the benchmarks get none.
LIVE_DEFAULT: tuple[LiveLever, ...] = ("fresh_tests", "revision_repair", "carry_failures")
