# Real test

Label: **real model, single run, not a benchmark**. Written by `python -m tailgate.realtest`.
Driven through the product's HTTP API (`POST /api/runs`, followed through `GET /api/runs/{id}`).

* Provider `gemini`; models that answered: `gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`.
* Each `<name>.json` is the run record exactly as `GET /api/runs/{id}` returned it. The Verifier is the real deterministic Verifier; a lesson was stored only after it executed the failure.
* Memory ON runs shared one throwaway Hindsight bank (`tg-test-real-...`), deleted afterwards. The Memory OFF run used no memory.
* `meta.json` holds request counts (the limiter's counter and the per-request ledger), latencies, the date and the git revision. Nothing here is aggregated into a benchmark, and the Lab does not show it.

## Live-profile arm `live-all-levers`

Levers: `fresh_tests`, `revision_repair`, `carry_failures`. Memory OFF, Swarm and reflection off, up to 3 rounds of at most 2 tests. A measurement of the live profile (docs/REAL_TEST.md), not a benchmark: the Lab does not show it and no benchmark counts it.
