# Memory Both: a real pair of Gemini runs through the production stack

Label: **real model, one pair of runs, not a benchmark**. The Home's Memory choice Both started the
same decision twice, once with Memory OFF and once with Memory ON (`POST /api/pairs`, one
`pair_id`), from a real browser (`frontend/scripts/live-check.mjs --agents real --memory both
--domain ticketing`), through the exact nginx server block that serves the public site (port 8443, a
throwaway certificate) to the public-mode unit `tailgate-api` (port 8100) at revision `55e16d5`.

What the page showed, computed from numbers only: "Memory ON did worse here: 2 checks still failing
against 0 without memory." Both runs proved 3 failures in 3 rounds. Memory OFF passed 5 of 5 final
checks and spent 7 model requests; Memory ON passed 3 of 5, spent 10, recalled 18 lessons and stored
3. One pair says nothing general about memory, and the page labels it that way and links the Lab.
After the three Phase 6 gate sessions (Off, On, Both) `GET /api/memory/bank` still reports the
curated bank with 18 lessons and 28 observations, as before them: the visitor's lessons went to the
visitor's own disposable bank.
The browser logged 0 console messages, 0 page errors, 0 CSP violations and 0 failed requests, and
both runs were followed over their event streams.

`off.json` and `on.json` are the two run records as the store held them, `seen.json` is what the
browser saw (the comparison table and the sheet's text included), and `meta.json` lists the requests
from the limiter's ledger. The two runs executed at the same time, so the ledger window of each run
contains the other's requests: count the pair's requests from the two records (`requests` of the
`completed` event: 7 and 10) and not from the per-run lists.