# Real test

Label: **real model, single run, not a benchmark**. Written by `python -m tailgate.realtest`.
Driven through a real browser (Playwright, 1280 x 720) through the Decision Studio's Launch button.

* Provider `gemini`; models that answered: `gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`.
* Each `<name>.json` is the run record exactly as `GET /api/runs/{id}` returned it. The Verifier is the real deterministic Verifier; a lesson was stored only after it executed the failure.
* Memory ON runs shared one throwaway Hindsight bank (`tg-test-real-...`), deleted afterwards. The Memory OFF run used no memory.
* `screens/` holds the screenshots the browser script took at 1280 x 720, as JPEG.
* `meta.json` holds request counts (the limiter's counter and the per-request ledger), latencies, the date and the git revision. Nothing here is aggregated into a benchmark, and the Lab does not show it.
