# Real case 4: a loan-screening model (no world fits, weak fit, read only)

Label: **real model, reading only, nothing was run.** The case is about machine-learning fairness and score drift, which none
of the three simulators models. It was written into the Home of the public site in a real browser (Playwright, Chromium
1280 x 720, through `https://tailgate-live.centralindia.cloudapp.azure.com` to the unit `tailgate-api` running commit
`cc6e34d9b4e4`), read by the Case Analyst (a real Gemini model) and stopped at the card (`--analysis-only`). The company and
the case are invented. No run was started on purpose: there are no named failure classes to test, so a run would only show
how the closest world behaves, which the card says in advance.

## What the analyst read

`analysis.json`: `source: model`, `gemini-3.5-flash-lite`, **2 requests**: the ledger shows a 503 from the model and then a
200, both counted (`meta.json`), and the card said "Reading your case took 2 requests". It found no failure class the catalog
can test (`classes` is empty), listed model fairness across neighbourhoods and score drift over the year as cannot be tested
here, and asked no question. It still has to name a world; it named DevOps, with the sentence that none of the simulators
covers fairness or drift.

## What the card told the visitor

- Fit **weak**: "Few or none of the failure classes named for your case have a test here."
- "No simulator fits well. The run attacks the closest world and proves how its failures behave there, not how your system
  behaves."
- "None of your failure classes has a test in this world, so every test of the world runs": the five DevOps tests are listed,
  with "No failure class of the catalog was named for this case".
- The unmeasured things sit under a HYPOTHETICAL tag, "Cannot be tested here", in the model's words.
- The way on is worded "Run the closest simulator anyway", next to "Edit my case" and "Pick a world instead"; it is not the
  ordinary Launch.

## Requests and browser

- **2 requests**, one of them a 503: the ledger's rolling count went from 33 to 35 of 400.
- The page showed no console message, no page error, no CSP violation and no failed request.

## Files

`case.txt`, `analysis.json`, `seen.json`, `meta.json` and two screenshots, `1-text.jpg` and `3-card.jpg`.
