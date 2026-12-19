# Real case 1: a hospital bed screen (ticket booking, partial fit)

Label: **real model, single run, not a benchmark.** A case written in plain words was read by the Case Analyst (a real Gemini
model), shown back as a card, run in the closest world with real agents and Memory ON, and reported, all from the Home of the
public site: a real browser (Playwright, Chromium 1280 x 720) through `https://tailgate-live.centralindia.cloudapp.azure.com`
to the unit `tailgate-api` running commit `cc6e34d9b4e4`. The hospital and the case are invented. The driver
(`frontend/scripts/live-case.mjs`) took the first suggested answer to the first two questions, so the two answers are the
test's, not an operator's; they only appear in the report as context.

## What the analyst read

`analysis.json` is the reading as the API returned it: `source: model`, `gemini-3.5-flash-lite`, **1 request**. It named three
failure classes: concurrent allocation (high confidence), race (high) and capacity overload (medium). It chose the ticket
booking world and called the fit strong; the catalog backs only two of the three classes with a test, so the card said
**partial** and the report says why. Tests chosen: `TK-DUP-ALLOCATION` and `TK-CANCEL-BOOK-RACE`.

## What the run proved, mapped and supposed

Run `7352785e853e4007942a63d12326125e`: completed in 2 rounds, 21.9 seconds, no errors. Both tests failed with no
countermeasure; the Strategist added atomic seat updates in round 1 and state transition rules in round 2; the final check
passed 2 of 2.

- **PROVED** (executed by the Verifier, in the ticket booking simulator): 4 bookings were committed for one seat, then 1;
  a cancelled booking stayed confirmed after a late confirmation, then was cancelled; the seat owner was nobody although a
  second booking was confirmed, then it was that booking's.
- **MAPPED**: those failure classes behave that way in the ticket booking simulator. A bed is not a seat and the simulator is
  not the hospital's system; the report says "this shows how those failure classes behave there, not how your system behaves".
- **HYPOTHETICAL**: two Nemesis suppositions, labelled and with no figure in them (model words, not executed, never stored).

## What this does not show

- Nothing about capacity overload, the ambulance surge: no test of the world covers it and the card and the report both say
  "No test of Capacity overload in this world". Three more ticket booking tests were not part of the case and did not run.
- Nothing about the hospital's real isolation level or queue: the analyst listed them as not known.
- "State transition rules" was described in the report as stopping "a refunded payment" from becoming paid again: a generic
  sentence about payments in a case with none. The wording was made neutral after this run; this folder keeps what the
  deployed commit exported.

## Requests, memory, browser

- **5 requests** in the Gemini ledger, all 200: 1 for the reading and 4 for the run (`meta.json`; the rows of the phase are in
  `../ledger.jsonl`). The ledger's rolling count went from 18 to 23 of 400.
- Memory ON: 18 lessons recalled (curated bank, read-only), 2 retained, in the visitor's own bank
  `tg-visit-d085e4476bc89081ecfd`.
- **The case text was not stored.** The rare word `marrowby` is in the case and so in this visitor's own run record, but in no
  lesson, retained document, reflection or memory event of the run, nor in the curated bank listing; and the visitor's own
  Hindsight bank, read directly afterwards (2 documents, 14 memory units), holds it in neither.
- The page showed no console message, no page error, no CSP violation and no failed request.

## Files

`case.txt` (what was typed), `analysis.json`, `run.json` (as `GET /api/runs/{id}` returned it), `report.md` (the Markdown the
page downloaded), `seen.json` (steps with their times, every /api answer, what the card and the report said),
`meta.json` (ledger rows, quota, memory checks) and seven screenshots, `1-text.jpg` to `7-report-levels.jpg`.
