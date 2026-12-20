# Real case 5: a sneaker drop (e-commerce, partial fit), the analyst's own proposals as the numbers

Label: **real model, single run, not a benchmark.** A case that states its numbers (about 30,000 shoppers, about 1,000 requests
at once, a 15-minute hold, a confirmation that can take 20 minutes, up to 5 redeliveries) was read by the Case Analyst (a real
Gemini model), shown back as a card with **assumptions you can change**, run in the closest world with real agents and Memory
ON, and reported, all from the Home of the public site: a real browser (Playwright, Chromium 1280 x 720) through
`https://tailgate-live.centralindia.cloudapp.azure.com` to the unit `tailgate-api` running commit `0b0f403dec45`. The shop and
the case are invented. Every assumption box was left as the card showed it, so the numbers of the run are the analyst's
proposals and nothing else; `../sneaker-drop-3x/` is the same text with the visitor's own numbers. The driver
(`frontend/scripts/live-case.mjs`) took the first suggested answer to the first two questions, so the two answers are the test's.

## What the analyst read

`analysis.json` is the reading as the API returned it: `source: model`, `gemini-3.5-flash-lite`, **1 request**. It named four
failure classes: capacity overload, late payment after the reservation expired and duplicate events (all high confidence) and
payment without resource (medium). It chose the e-commerce world and called the fit strong; the catalog backs three of the four
classes with a test, so the card said **partial** (no test of payment without resource there).

**The analyst proposed two of the five numbers the card offers, and skipped the others.** It proposed `workers` = 1,000 ("The
payment service can handle about 1000 requests at the same time") and `redeliveries` = 5 ("up to 5 times"). It did not propose a
load multiplier, although the text says 30,000 shoppers and the simulator's default burst is 10,000 payments (that is 3x, an
arithmetic step it did not take), and it did not turn "15 minutes" and "up to 20 minutes" into a confirmation ratio (1.33).
So **the run did not execute the stated 30,000**: the report names only the two numbers that were run ("Assumptions: 1,000
workers (suggested from your case), 5 redeliveries (suggested from your case)"), and says every other value is the simulator's
own default. A visitor who reads the card sees the empty boxes and can fill them in; `../sneaker-drop-3x/` does.

## What the run proved, mapped and supposed

Run `ab04aaa6542b4ef3a54354abc71f78e5`: completed in 3 rounds, 24.9 seconds, no errors, `source: gemini`. The final check passed
**1 of 3**: this run proves little about the plan.

- **PROVED** (executed by the Verifier, in the e-commerce simulator): `EC-RESERVATION-EXPIRY` failed with no countermeasure
  (2 customers held the same stock unit, a late payment re-claimed the unit and was never refunded) and passed in the final
  check; `EC-LOAD-TIMEOUT` ("Run at 1,000 workers", the simulator's own default) failed first at 90% of 10,000 payments timed out
  and still failed at 70% with the plan that had a waiting queue but no added capacity; `EC-DUPLICATE-CALLBACK` ("Run at 5
  redeliveries") failed and still failed (2 orders for 1 payment) because the model's plan never added `idempotency_keys`.
- **MAPPED**: those failure classes behave that way in the e-commerce simulator, "not how your system behaves", and, because
  numbers were stated, "the numbers you stated were run as stated: they are your assumptions, not measurements of your system".
- **HYPOTHETICAL**: Nemesis suppositions, labelled and with no digit in them.

## What this does not show

- Nothing about 30,000 payments: that number was not in a box. Nothing about the shop's real provider, its isolation level or
  whether its webhooks are idempotent (the analyst listed them as not known).
- Nothing about payment without resource (double charges): no e-commerce test covers it and the card and the report say so.
- That the plan is good. Two of three tests still fail after three rounds because of what the real model chose, and no prompt
  was tuned after seeing this result.

## Requests, memory, browser

- **7 requests** in the Gemini ledger, all 200: 1 for the reading and 6 for the run (`meta.json`; the rows of the phase are in
  `../ledger.jsonl`). The ledger's rolling count went from 35 to 42 of 400.
- Memory ON, and **nothing stored**: the run recalled the 18 lessons of the curated bank (read-only) and its events carry
  `memory_readonly` with `reason: "assumptions"`; `retained` is empty. The visitor's own bank `tg-visit-6ebadf2d30422b356b3f`,
  read directly afterwards, holds **0 documents and 0 memory units**: a lesson is stored only from a result the Verifier
  reproduces at its own defaults, and this run used numbers.
- **The case text was not stored.** The rare word `quillfeather` is in the case and so in this visitor's own run record, but in
  no lesson, retained id, reflection or memory event of the run, and in neither the documents nor the memory units of the
  visitor's bank.
- The page showed no console message, no page error, no CSP violation and no failed request.

## Files

`case.txt` (what was typed), `analysis.json`, `run.json` (as `GET /api/runs/{id}` returned it), `report.md` (the Markdown the
page downloaded), `seen.json` (steps with their times, every /api answer, what the card and the report said, including the
boxes of the assumptions as the card showed them), `meta.json` (ledger rows, quota, memory checks) and eight screenshots, `1-text.jpg`
to `7-report-levels.jpg` and `3b-assumptions.jpg` (the card's assumptions).
