# Real read 7: the bank-transfer text again, on the release that has a banking world (read only)

Label: **real model, reading only, nothing was run.** The text is the one of the first bank-transfer case
([`../bank-transfer/case.txt`](../bank-transfer/case.txt): an invented savings bank whose customers tap Send twice and whose
payment network confirms transfers more than once; rare word `wexcombe`). It was written again into the Home of the public
site in a real browser (Playwright, Chromium 1280 x 720, through `https://tailgate-live.centralindia.cloudapp.azure.com` to
the unit `tailgate-api` running commit `8fa8640316f6`, the release of Part 3, which has five worlds), read by the Case Analyst
(a real Gemini model, `gemini-3.5-flash-lite`) and stopped at the card (`--analysis-only`). The bank and the case are invented.
No run was started: this folder shows what the real analyst and the card do with a banking case, and nothing about how a
real model plays the banking world.

## What changed since the first reading

On commit `cc6e34d9b4e4`, which had three worlds, the same text was read as **e-commerce**, fit strong, with
`EC-RESERVATION-EXPIRY` and `EC-DUPLICATE-CALLBACK` (`../bank-transfer/`). On the release with five worlds the analyst names
**banking**, fit **strong**, for the same two failure classes (`duplicate-event` and `async-payment-after-reservation-expiry`),
and the card lists `BK-DOUBLE-POSTING` ("A transfer instruction is redelivered by the payment network and resubmitted by an
operations retry") and `BK-LATE-SETTLEMENT` ("A settlement arrives after the cutoff, when its funds hold has expired and
another payment has spent the funds"). Which world a case maps to is a pick the analyst makes from a closed set. This reading
shows that the model chose the new world for a bank text when it was offered, that the card is then worded in the bank's own
words, and that both classes it named have a test there. It does not show that banking is a better map of this text than
e-commerce was: both worlds are synthetic.

## What the card told the visitor

- "**Banking**, the closest of the five worlds. Fit: strong. Every failure class named for your case has a test in this world."
- Under PROVED, the two tests above, each with its class and the model's one-line reason (labelled as the model's words).
- "Assumptions you can change": **Confirmation time** (default "3 to 4, drawn from the seed"; range 0.1 to 10; changes
  `BK-LATE-SETTLEMENT`) and **Repeated deliveries** (default "1 to 3, drawn from the seed"; range 1 to 50, whole numbers;
  changes `BK-DOUBLE-POSTING`). The text states no number in the simulator's units, so the analyst proposed none and both boxes
  show the default. The words of both defaults were checked against 200 seeds of the new tests (a test added in the commit
  that follows this reading: 1 to 3 redeliveries, a settlement 3 to 4 times the hold after it was placed).
- Under HYPOTHETICAL, "Cannot be tested here", in the model's words and none of it executed: what the ledger does when a
  transfer times out while the confirmation is on its way, how duplicate transfer submissions are currently checked, and the
  behavior of the mobile app during double taps. Nothing was asked: the analysis had no question, so there is no answers
  screenshot.
- "Reading your case took 1 request."

## Requests and browser

- **1 request**, a 200 in 2.1 s: the unit's rolling count went from 49 to 50 of 400 and this phase has now counted **33 of its
  40** (`../ledger.jsonl`). No run was started, so no further request was made and none is owed.
- The Home showed six gates. The page showed no console message, no page error, no CSP violation and no failed request.
- The case text is in the visitor's own stored reading (kept an hour) and nowhere else on purpose; no run means no memory line
  and no bank of the visitor's own to read.

## Files

`case.txt`, `analysis.json` (the reading as the server stored it), `seen.json`, `meta.json` and three screenshots,
`1-text.jpg`, `3-card.jpg` and `3b-assumptions.jpg`.
