# A scripted banking run on the public site, in a real browser

Label: **scripted agents, no model, no memory: a check that the new world works on the public site, not evidence about a model.**
`frontend/scripts/live-check.mjs --base https://tailgate-live.centralindia.cloudapp.azure.com --domain banking --agents scripted
--memory off` drove a real browser (Playwright, Chromium 1280 x 720) from the Home to the end of a run in the **Banking** world
through the public name, to nginx and the unit `tailgate-api` running commit `8fa8640316f6` (deploy 3), on 2026-12-20 at 03:06 UTC.
No Gemini request was made (the run is labelled Scripted on the page and the lamps say Memory OFF, nothing recalled).

## What it shows

- The run completed: "Run complete · plan v3 passes 5 of 5 executed checks", the event stream played, and the page logged no
  console message, no page error, no CSP violation and no failed request; no screen carried the retired placeholder text.
- Round 1 attacked `BK-DOUBLE-POSTING` and `BK-LATE-SETTLEMENT`, round 2 `BK-DUPLICATE-TRANSFER` and `BK-PARTIAL-FAILURE`, round 3
  `BK-OVERDRAFT-RACE`, which held (one atomic primitive added in round 2 serves the claim and the race). The "What changed" text, in the
  words the page has for the evidence the Verifier counted: "ledger postings made: 5" and now 1, "payments that spent the same funds: 2"
  and now 1, "transfers executed: 4" and now 1, "debits reversed: 0" and now 1.
- `2-arena-finished.png` is the Arena of the Banking world at the end of the run; `1-home.png` is the Home as the public site served it.

## What it also showed: a layout fault of the six gates (fixed on `main`, not deployed)

`1-home.png` is taken at 1280 x 720. The second row of gates (Banking, Logistics, Your own case) sits partly under the dock; the page
scrolls, but the first screen cuts the row. Measured on the public site, four seconds after the load: at 1280 x 720 the row spans
581 to 753 px and the dock 634 to 704; at 1366 x 768 the row spans 590 to 762 and the dock 682 to 752; at 1440 x 900 the row ends at
817 and the dock starts at 814, which is fine. The cause was the rule that pins the gates to the foot of the launch column, which on the
public site is the taller of the two. The fix, one rule for windows under 861 px high, is on `main` (see `docs/PROGRESS.md`); the three
deploys of the phase were used, so the public site shows this fault until the next deploy.

## Files

`seen.json` (everything the page logged and showed, and the "What changed" text), `1-home.png`, `2-arena-finished.png`.
