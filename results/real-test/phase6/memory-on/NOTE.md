# Memory On: a real Gemini run through the production stack

Label: **real model, single run, not a benchmark**. It was started from the Home in a real browser
(`frontend/scripts/live-check.mjs --agents real --memory on --domain ticketing`), through the exact
nginx server block that serves the public site (port 8443, a throwaway certificate) to the
public-mode unit `tailgate-api` (port 8100) at revision `55e16d5`.

What the page showed: the Memory choice On with its line ("Recalls verified lessons before round 1
(curated, read-only, plus your own) and stores new ones the Verifier proved in your own bank."), and
at the end "Memory ON, recalled 18, stored 3": the lessons were recalled from the curated bank, which
a visitor can only read, and the three the Verifier proved in this run were stored in the visitor's
own disposable bank. After the three Phase 6 gate sessions (Off, On, Both) `GET /api/memory/bank`
still reports the curated bank with 18 lessons and 28 observations, as before them. The "What
changed" sheet lists every recalled lesson with its world and whether
its fix and the run's plan share a countermeasure ("matches", never "caused"). The browser logged 0
console messages, 0 page errors, 0 CSP violations and 0 failed requests, and the run was followed
over the event stream.

`on.json` is the run record as the store held it, `seen.json` is what the browser saw (the sheet's
text included), and `meta.json` lists the requests from the limiter's ledger.