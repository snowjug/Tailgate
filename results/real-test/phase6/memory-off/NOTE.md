# Memory Off: a real Gemini run through the production stack

Label: **real model, single run, not a benchmark**. It was started from the Home in a real browser
(`frontend/scripts/live-check.mjs --agents real --memory off --domain ecommerce`), through the exact
nginx server block that serves the public site (port 8443, a throwaway certificate) to the
public-mode unit `tailgate-api` (port 8100) at revision `55e16d5`.

What the page showed: the Memory choice Off with its line ("Starts blank. Nothing is recalled and
nothing is stored."), and at the end "Memory OFF, nothing recalled" and the "What changed" sheet with
one sentence per round and the Memory block ("Memory was off for this run: nothing recalled, nothing
stored."). The browser logged 0 console messages, 0 page errors, 0 CSP violations and 0 failed
requests, and the run was followed over the event stream.

`off.json` is the run record as the store held it, `seen.json` is what the browser saw (the sheet's
text included), and `meta.json` lists the requests from the limiter's ledger.