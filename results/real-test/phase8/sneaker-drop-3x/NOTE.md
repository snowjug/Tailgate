# Real case 6: the same sneaker drop, with the visitor's own numbers (3x load, a confirmation 1.33x the hold)

Label: **real model, single run, not a benchmark.** The text of `../sneaker-drop/case.txt`, read again by the Case Analyst (a real
Gemini model, a fresh visitor), this time with the visitor typing 3 into **Load** and 1.33 into **Confirmation time** on the card
(`--assume "Load=3,Confirmation time=1.33"`: 30,000 payments is 3 times the simulator's default of 10,000, and 20 minutes over a
15-minute hold is 1.33), and the other boxes left as the card showed them. It ran in the closest world with real agents and Memory
ON, through the public site (`https://tailgate-live.centralindia.cloudapp.azure.com`, the unit running commit `0b0f403dec45`), in a
real browser (Playwright, Chromium 1280 x 720). The shop and the case are invented.

## What the analyst read

`analysis.json`: `source: model`, `gemini-3.5-flash-lite`, **1 request**, no question this time. Three failure classes (late payment,
duplicate events, capacity overload, all high confidence), the e-commerce world, fit **strong** (every class has a test there).
It proposed the same two numbers as before (`workers` 1,000, `redeliveries` 5) and not the load multiplier or the confirmation
ratio, which the visitor then typed (the card tags them "Set by you"; the report says "3x load (set by you), 1,000 workers
(suggested from your case), confirmation 1.33x the hold (set by you), 5 redeliveries (suggested from your case)").

## What the run proved, mapped and supposed

Run `cad508e37fc54bf782c686fd960b2e87`: completed in 3 rounds, 19.6 seconds, no errors, `source: gemini`. The final check passed
**2 of 3**.

- **PROVED** (executed by the Verifier, in the e-commerce simulator, each result with the numbers it ran at):
  - `EC-LOAD-TIMEOUT`, **"Run at 3x load, 1,000 workers"**: failed first (96.7% of **30,000** payments timed out, 29,000 retries)
    and **still fails in the final check** (60% timed out, 18,000 retries) with every countermeasure the real model's plan
    reached, among them the waiting queue and the capacity increase (4,000 workers). **At this load no combination of the
    simulator's countermeasures serves the burst in time**: the failure stands, which is a finding about the stated numbers and
    not an error of the run (`REQUIRED_FIXES` describes the defaults only; the tests of the simulator say the arithmetic).
  - `EC-RESERVATION-EXPIRY`, "Run at confirmation 1.33x the hold": failed first (2 customers on one stock unit) and passed.
  - `EC-DUPLICATE-CALLBACK`, "Run at 5 redeliveries": failed first (7 orders for 1 payment) and passed, with the idempotency keys
    this plan did add.
- **MAPPED**: those failure classes behave that way in the e-commerce simulator, "not how your system behaves", and "they are your
  assumptions, not measurements of your system".
- **HYPOTHETICAL**: Nemesis suppositions, labelled; the report removed every figure the model wrote (the model's own sentence
  about "a surge of ... shoppers" shows an ellipsis where a number was).

## What this does not show

- That the shop would time out at 30,000 payments: the simulator is synthetic and the report says so each time. It shows how
  the failure class behaves in the simulator at the numbers stated.
- Anything about the real provider, isolation level or idempotency of the shop's webhooks (listed as not known by the analyst).
- That a plan of the real model is good: it is one run, and no prompt was tuned after seeing it.

## Requests, memory, browser

- **7 requests** in the Gemini ledger, all 200 (1 reading, 6 run): the rolling count went from 42 to 49 of 400.
- Memory ON, **nothing stored**: 18 lessons recalled (read-only), `memory_readonly` with `reason: "assumptions"`, `retained` empty;
  the visitor's bank `tg-visit-46b15b043805bacfbcd0`, read directly, holds 0 documents and 0 memory units.
- `quillfeather` (the rare word of the case) is in no lesson, retained id, reflection or memory event, and in neither the documents
  nor the memory units of the visitor's bank.
- No console message, page error, CSP violation or failed request.

## Files

`case.txt`, `analysis.json`, `run.json`, `report.md`, `seen.json` (including the assumption boxes as typed), `meta.json` and seven
screenshots, `1-text.jpg` to `7-report-levels.jpg` and `3b-assumptions.jpg` (the analyst asked no question, so there is no
`2-questions.jpg`).
