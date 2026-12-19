# Real case 3: food-delivery dispatch (ticket booking, partial fit, a question the run cannot answer)

Label: **real model, single run, not a benchmark.** The same path as cases 1 and 2, through the public site in a real browser
(Playwright, Chromium 1280 x 720) to the unit `tailgate-api` running commit `cc6e34d9b4e4`, real agents, Memory ON. The
company and the case are invented. The driver took the first suggested answer to the first two questions, so the answers
are the test's, not an operator's.

The case ends with a question: "We would like to know what breaks first." This run does not answer it, and says so.

## What the analyst read

`analysis.json`: `source: model`, `gemini-3.5-flash-lite`, **1 request**. Three failure classes, all with high confidence:
concurrent allocation (two couriers accept one order), capacity overload (thousands of orders in a few minutes) and race (a
cancellation after dispatch). World: ticket booking; fit partial (the analyst and the catalog agree). Tests chosen:
`TK-DUP-ALLOCATION` and `TK-CANCEL-BOOK-RACE`. Capacity overload has no test in this world.

## What the run proved, mapped and supposed

Run `b1b1b3862cc4421787743e5706c8ce94`: completed in **1 round**, 23.4 seconds, no errors. Both tests failed with no
countermeasure; the plan of the first round (atomic seat updates, state transition rules) made both pass, and the final
check passed 2 of 2.

- **PROVED** (executed by the Verifier, in the ticket booking simulator): 4 bookings were committed for one seat, then 1;
  a cancelled booking stayed confirmed after a late confirmation, then was cancelled; the seat owner was nobody although a
  second booking was confirmed, then it was that booking's.
- **MAPPED**: those failure classes behave that way in the ticket booking simulator. A courier assignment is not a seat
  booking, and the report says so in the same words as the other cases.
- **HYPOTHETICAL**: one Nemesis supposition, labelled and with no figure in it.

## What this does not show

- **What breaks first in the Friday rush.** The report says "No test of Capacity overload in this world" and lists it under
  *Not tested*. Nothing in the run measures load, and none of its figures are about load.
- Whether the company's database locks or its recall of a courier work: the analyst listed the isolation level and the
  cancellation channel as not known, and courier movement in traffic as cannot be tested here.
- Three more ticket booking tests were not part of the case and did not run.
- A one-round run proves little beyond "the first plan held in this simulator". No prompt was tuned to change that.

## Requests, memory, browser

- **3 requests** in the Gemini ledger, all 200: 1 for the reading and 2 for the run (`meta.json`). The ledger's rolling count
  went from 30 to 33 of 400.
- Memory ON: 18 lessons recalled (curated bank, read-only), 2 retained, in the visitor's own bank
  `tg-visit-0c141d3706c715a34a19`.
- **The case text was not stored.** The rare word `tarragon` is in the case and so in this visitor's own run record, but in no
  lesson, retained document, reflection or memory event of the run, nor in the curated bank listing; and the visitor's own
  Hindsight bank, read directly afterwards (2 documents, 12 memory units), holds it in neither.
- The page showed no console message, no page error, no CSP violation and no failed request.

## Files

`case.txt`, `analysis.json`, `run.json` (as `GET /api/runs/{id}` returned it), `report.md` (the Markdown the page
downloaded), `seen.json`, `meta.json` (ledger rows, quota, memory checks) and seven screenshots, `1-text.jpg` to
`7-report-levels.jpg`.
