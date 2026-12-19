# Real case 2: a bank's transfer API (e-commerce, strong fit)

Label: **real model, single run, not a benchmark.** The same path as case 1: written, read by the Case Analyst (a real Gemini
model), shown as a card, run in the closest world with real agents and Memory ON, and reported, from the Home of the public
site in a real browser (Playwright, Chromium 1280 x 720), through `https://tailgate-live.centralindia.cloudapp.azure.com` to
the unit `tailgate-api` running commit `cc6e34d9b4e4`. The bank and the case are invented. The driver took the first
suggested answer to the first two questions, so the answers are the test's, not an operator's.

## What the analyst read

`analysis.json`: `source: model`, `gemini-3.5-flash-lite`, **1 request**. Two failure classes, both with high confidence:
duplicate event (a double tap, a repeated confirmation) and async payment after reservation expiry (money reserved, the
reservation times out, the confirmation arrives later). World: e-commerce; fit strong, and the catalog agreed because both
classes have a test there: `EC-DUPLICATE-CALLBACK` and `EC-RESERVATION-EXPIRY`.

## What the run proved, mapped and supposed

Run `78c9644568714bb283735d36c2ee984e`: completed in 3 rounds, 27.3 seconds, no errors. Both tests failed with no
countermeasure. Round 1 added idempotency keys, state transition rules, payment reconciliation and dedupe events; round 2
atomic reservation updates; round 3 reservation validation. The final check passed 2 of 2.

- **PROVED** (executed by the Verifier, in the e-commerce simulator): 2 customers held the same stock unit, then 1; the
  payment for an expired hold was not refunded, then was; 5 orders and 3 stock allocations were made for one payment, then 1
  and 1.
- **MAPPED**: strong means every failure class named for the case has a test in this world. It does not make a transfer a
  stock unit: the figures above are in the simulator's words (stock units, orders), and the report says they show how the
  classes behave there, not how the bank's ledger behaves.
- **HYPOTHETICAL**: three Nemesis suppositions, one a round, labelled and with no figure in them.

## What this does not show

- The ledger's real behaviour when a reservation expires, and whether the app really uses idempotency keys: the analyst
  listed both as not known. Network latency and what a customer does with a phone are listed as cannot be tested here.
- The plan the run ended with has six countermeasures; the Verifier ran each test against the whole plan, never one
  countermeasure alone, so the run does not say which of the six mattered.
- `EC-LOAD-TIMEOUT` is in the world, was not part of the case and did not run.

## Requests, memory, browser

- **7 requests** in the Gemini ledger, all 200: 1 for the reading and 6 for the run (`meta.json`). The ledger's rolling count
  went from 23 to 30 of 400.
- Memory ON: 18 lessons recalled (curated bank, read-only), 2 retained, in the visitor's own bank
  `tg-visit-718b0af2c1e2d7c2a4ed`.
- **The case text was not stored.** The rare word `wexcombe` is in the case and, because the model saw the case, in the
  model-written plan summaries and Nemesis rationale of this visitor's own run record. It is in no lesson, retained document,
  reflection or memory event of the run, nor in the curated bank listing, and the visitor's own Hindsight bank, read directly
  afterwards (2 documents, 14 memory units), holds it in neither.
- The page showed no console message, no page error, no CSP violation and no failed request.

## Files

`case.txt`, `analysis.json`, `run.json` (as `GET /api/runs/{id}` returned it), `report.md` (the Markdown the page
downloaded), `seen.json`, `meta.json` (ledger rows, quota, memory checks) and seven screenshots, `1-text.jpg` to
`7-report-levels.jpg`.
