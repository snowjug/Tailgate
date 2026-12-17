# Real test

Label: **real model, single run, not a benchmark**. Written by `python -m tailgate.realtest`.
Driven through a real browser (Playwright, 1280 x 720) through the Decision Studio.

* Provider `gemini`; models that answered: `gemini-3.5-flash-lite`.
* Each `<name>.json` is the run record exactly as `GET /api/runs/{id}` returned it. The Verifier is the real deterministic Verifier; a lesson was stored only after it executed the failure.
* Memory ON runs wrote to the demo's persistent Hindsight bank (`tailgate`), which is kept: this is the guided story as the owner sees it.
* `screens/` holds the screenshots the browser script took at 1280 x 720, as JPEG.
* `meta.json` holds request counts (the limiter's counter and the per-request ledger), latencies, the date and the git revision. Nothing here is aggregated into a benchmark, and the Lab does not show it.
