# Tailgate build plan

Goal: turn the README's design into a working application with **real, measured** Memory ON vs OFF evidence.
The three non-negotiables from the brief are the Adversarial Arena, the Hindsight Learning Engine and the Memory Benchmark. Everything else supports them.

Work through milestones M0 to M7 in order. After each one: `make verify` green, `docs/PROGRESS.md` updated, commit, `git pull --rebase origin main`, `git push origin main`.

## Architecture

```
tailgate/                       Python 3.12 package (FastAPI backend)
  config.py                     settings from environment (pydantic-settings); never logs secrets
  llm/        base.py groq.py scripted.py
  memory/     base.py hindsight.py null.py models.py
  sim/        ecommerce.py ticketing.py devops.py banking.py logistics.py records.py   deterministic system models
  verifier/   catalog.py engine.py               supported tests, countermeasures, execution
  agents/     strategist.py nemesis.py swarm.py historian.py
  orchestrator.py               up to 3 adversarial rounds, streams events
  benchmark.py                  Memory OFF vs ON harness, metrics, --update-readme
  report.py                     v1, v2 and v3 side by side in README, BENCHMARK.md, BENCHMARK_V2.md and BENCHMARK_V3.md
  store.py                      SQLite run records
  api.py                        FastAPI app + SSE
tests/                          pytest
frontend/                       React + Vite + TypeScript
results/                        committed benchmark evidence (raw JSON per run)
```

### The Verifier is real

The Verifier must never be a lookup table of canned answers. Each domain has a small, seeded, deterministic discrete-event model with explicit invariants. **Countermeasures are real code paths** (switches that change how the model handles events), not labels. A test builds an adversarial event schedule, runs the model with the chosen countermeasures, and asserts invariants. A test passes if and only if the countermeasure set actually makes the invariant hold. Every `TestResult` carries `passed`, `evidence` (the violated invariant and key numbers), a compact `trace`, and the `seed`.

Required properties, each covered by a unit test:
- every test **fails** with no countermeasures and **passes** with its intended fix set;
- removing any single required countermeasure makes the test fail again (minimality);
- results are identical across runs with the same seed and independent of execution order;
- `run_regression(strategy, tests)` re-executes earlier tests, so a fix that breaks an old guarantee is caught.

### Supported tests (the only things Nemesis may choose)

Each catalog entry has `id`, `domain`, `failure_class`, a neutral `description` shown to the LLM (it must not reveal the fix), and the invariant checked.

| id | domain | failure_class | what it checks |
|---|---|---|---|
| EC-LOAD-TIMEOUT | ecommerce | capacity-overload | 10,000 orders burst at a payment processor with finite capacity; invariant: timeout rate <= 1% and no retry storm |
| EC-RESERVATION-EXPIRY | ecommerce | async-payment-after-reservation-expiry | payment confirms after the inventory hold expired; invariant: no oversell, payment and fulfilment states agree |
| EC-DUPLICATE-CALLBACK | ecommerce | duplicate-event | provider sends duplicate confirmations concurrently; invariant: one order and one allocation per payment |
| TK-PAY-AFTER-EXPIRY | ticketing | async-payment-after-reservation-expiry | payment confirms after a seat hold expired; invariant: no seat double-booked, states agree |
| TK-DUP-ALLOCATION | ticketing | concurrent-allocation | two customers grab the same seat concurrently; invariant: at most one booking per seat |
| TK-REPEATED-CALLBACK | ticketing | duplicate-event | repeated payment callbacks; invariant: one booking per payment |
| TK-PAID-NO-SEAT | ticketing | payment-without-resource | payment succeeds but the reservation failed; invariant: customer either gets the seat or an automatic refund |
| TK-CANCEL-BOOK-RACE | ticketing | race | concurrent cancellation and booking; invariant: seat state consistent, no lost update |
| DO-RETRIED-JOB | devops | duplicate-event | a pipeline job redelivered and resubmitted by a retry; invariant: one applied deployment per job |
| DO-STALE-LEASE | devops | async-payment-after-reservation-expiry | a deploy finishes after its environment lock lease expired and another pipeline took the environment; invariant: one pipeline per environment, release and lease states agree |
| DO-ENV-CLAIM | devops | concurrent-allocation | several pipelines claim one free environment concurrently; invariant: at most one lock holder |
| DO-ARTIFACT-NO-RECORD | devops | payment-without-resource | an artifact is published but its release record write fails; invariant: no published artifact without a release record |
| DO-ROLLBACK-RACE | devops | race | a rollback races newer deploys, a retried rollback write and a late completion; invariant: the live release is the latest deployed one, a rolled-back release stays rolled back |
| BK-DOUBLE-POSTING | banking | duplicate-event | a transfer instruction redelivered by the payment network and resubmitted by an operations retry; invariant: one ledger posting per instruction |
| BK-LATE-SETTLEMENT | banking | async-payment-after-reservation-expiry | a settlement arrives after its funds hold expired and another payment spent the funds; invariant: no funds spent twice, settlement and hold states agree |
| BK-DUPLICATE-TRANSFER | banking | concurrent-allocation | two submissions of one transfer both pass the duplicate check; invariant: at most one transfer per payment reference |
| BK-PARTIAL-FAILURE | banking | payment-without-resource | a transfer is debited and the credit to the target account fails; invariant: every debit has a credit or an automatic reversal |
| BK-OVERDRAFT-RACE | banking | race | withdrawals read one balance and write it back, then a delayed confirmation arrives; invariant: the balance agrees with the ledger, no overdraft, a declined withdrawal stays declined |
| LG-DUPLICATE-SHIPMENT | logistics | duplicate-event | a carrier's dispatch event redelivered and resubmitted by a warehouse system retry; invariant: one shipment per dispatch |
| LG-LATE-PICKUP-NOTICE | logistics | async-payment-after-reservation-expiry | a pickup notice arrives after the carrier's dock slot reservation expired and another carrier took the slot; invariant: no dock slot used twice, pickup and slot states agree |
| LG-DOUBLE-ALLOCATION | logistics | concurrent-allocation | several warehouses allocate the last unit of a product at once; invariant: at most one allocation per unit |
| LG-STOCK-SYNC-LAG | logistics | payment-without-resource | an order is confirmed against a lagging stock count while the shelf is empty; invariant: every confirmed order is picked or automatically backordered |
| LG-LOST-STOCK-UPDATE | logistics | race | scanners write one stock record from the same read and a delayed scan confirms a cancelled pick; invariant: stock agrees with the movements, no lost updates, a cancelled pick stays cancelled |

Note that EC-RESERVATION-EXPIRY, TK-PAY-AFTER-EXPIRY, DO-STALE-LEASE, BK-LATE-SETTLEMENT and LG-LATE-PICKUP-NOTICE share a `failure_class`, and so do the duplicate-delivery tests (EC-DUPLICATE-CALLBACK, TK-REPEATED-CALLBACK, DO-RETRIED-JOB, BK-DOUBLE-POSTING and LG-DUPLICATE-SHIPMENT). That shared class is what lets a lesson learned in e-commerce transfer to ticketing, to devops, to banking and to logistics: the tests of each of those three worlds use every failure class except `capacity-overload`. Define the countermeasure catalogs per domain (for example `waiting_queue`, `capacity_increase`, `reservation_validation`, `payment_reconciliation`, `state_transition_rules`, `idempotency_keys`, `dedupe_events`, `atomic_reservation_updates`, `atomic_seat_updates`, `compensating_refund`, for devops `lease_validation`, `deploy_reconciliation`, `release_state_machine`, `atomic_environment_lock`, `compensating_unpublish`, for banking `hold_validation`, `settlement_reconciliation`, `ledger_state_machine`, `atomic_ledger_update`, `compensating_reversal`, and for logistics `slot_validation`, `pickup_reconciliation`, `shipment_state_machine`, `atomic_stock_update`, `compensating_backorder`) and document which tests each one affects in the code and tests, never in LLM prompts.

### Agent roles

All LLM roles share one provider behind `LLM.complete(messages, json_schema=None)`. Every role returns JSON validated by a pydantic model; on invalid output do repair-and-retry (feed the validation error back), then fall back to the secondary model, then fail the step with a recorded error. Never crash a run on one bad completion.

- **Strategist**: input is the decision, objectives, constraints and the current plan plus the last verified failure; output `{plan_summary, countermeasures: [ids from the domain catalog], rationale}`.
- **Nemesis**: input is the current plan, the test catalog (descriptions only), the tests already run with outcomes, and (Memory ON only) lessons from the Historian; output `{test_ids: [...], hypothesis, rationale}` chosen from the catalog. It must not be told which countermeasure fixes which test.
- **Swarm**: given the plan and a failing test's evidence, output stakeholders and their consequences (for the UI; never used for pass or fail).
- **Historian**: wraps memory. `lessons_for(decision, domain)` recalls and reflects; `retain_verified(result)` stores a domain-neutral lesson only for executed, verified results.

### Memory

`Memory` protocol: `recall(query, domain=None) -> list[Experience]`, `retain(VerifiedExperience)`, `reflect(query) -> str`, `close()`.
- `HindsightMemory(bank_id)` uses `hindsight-client` against `HINDSIGHT_API_URL` with `HINDSIGHT_API_KEY`. `retain` content is one compact paragraph per verified experience: what failed, how it was verified (test id and evidence), the countermeasure that fixed it and a **domain-neutral lesson** (for example: "Asynchronous payment completion must be coordinated with the lifecycle of the reserved resource."). Use `document_id` like `FLASH-003`, `context="verified failure and countermeasure"`, `tags=["verified", domain, failure_class]`, and metadata with `test_id`, `seed`, `run_id`.
- `recall` filters with `tags=["verified"]` and `tags_match="any_strict"` so unverified material can never surface.
- `NullMemory` is Memory OFF: recall returns nothing, retain is a no-op.
- Benchmarks use throwaway banks named `tg-bench-<run_id>-<arm>` and delete them afterwards. The app's Memory Vault uses the persistent bank in `HINDSIGHT_BANK`.
- Integration tests that touch the real Hindsight API are marked `live` and skip automatically when `HINDSIGHT_API_KEY` is absent. They create a uniquely named bank and always delete it.

## Benchmark (Memory OFF vs Memory ON)

Procedure: run the e-commerce simulation (this seeds memory in the ON arm), then run the ticket-booking scenario in two arms.
- **Fairness is mandatory.** Both arms use the same model, temperature, seed, prompts (the only difference is the recalled-lessons section, empty in the OFF arm), catalog, test budget (default: 3 rounds, at most 2 tests per round) and starting evidence.
- Metrics, each computed from recorded `TestResult`s and agent outputs and defined precisely in `benchmark.py`: known failure modes discovered; failure detection rate (failing tests / tests run); repeated failed approaches; valid executable tests (Nemesis outputs that resolved to a catalog test and ran); regression tests passed at the end; rounds required to reach all-pass; cross-domain lesson transfer (ticketing failures found first whose `failure_class` has a retained e-commerce experience).
- Run at least 5 repetitions per arm when a real LLM is available; record seeds, model names, timestamps and every raw record in `results/<benchmark_id>/`. Report mean and range, not just the best run.
- `python -m tailgate.benchmark --update-readme` (and `python -m tailgate.report --write`) rewrite only the marked comparison block in README.md, which shows v1, v2 and v3 side by side, and refuse to run unless `results/<id>/` exists and the LLM was real (not `scripted`). A benchmark that is not complete and validated has no numbers: the table says in words that it was not run yet, or how far it got.
- Without `GROQ_API_KEY`, implement and test the harness with the scripted LLM, leave the README table without numbers for the benchmark (it says "not run yet"), and log the blocker in `docs/PROGRESS.md`.

## Milestones

**M0 Skeleton.** Repo layout, `pyproject.toml` (ruff, pytest, pydantic, fastapi, uvicorn, httpx, hindsight-client), `Makefile` with `verify`, `install`, `dev`, `test`, `lint`, `.env` loading, `runs/.gitkeep`, `docs/PROGRESS.md`. Done when `make verify` runs green on the skeleton.

**M1 Simulators and Verifier.** The domain models, the catalog above, the engine, and tests proving the required properties. Done when every catalog test behaves as specified and runs deterministically.

**M2 LLM, agents, orchestrator.** Groq client (retries with backoff on 429 and 5xx, JSON repair, model fallback), scripted LLM, four roles, orchestrator with up to 3 rounds, event stream, SQLite store. A pytest scenario with the scripted LLM replays the Flash Sale narrative: three rounds, each fix exposing the next failure, ending in a report. Done when that scenario passes.

**M3 Hindsight memory.** `HindsightMemory`, `NullMemory`, the retain/recall conventions above, live tests (skipped without a key). If `HINDSIGHT_API_KEY` is present, run the live tests for real and keep them green. Done when a verified experience round-trips through the real API and unverified material provably cannot be recalled.

**M4 Benchmark.** Harness, metrics with unit tests on handmade records, result files, `--update-readme`. Run the real benchmark if `GROQ_API_KEY` exists and commit the evidence under `results/`. Done when the harness is verified; real numbers appear only if actually measured.

**M5 API.** FastAPI endpoints: `POST /api/runs`, `GET /api/runs/{id}`, `GET /api/runs/{id}/events` (SSE), `GET /api/memory`, `POST /api/benchmark`, `GET /api/benchmark/{id}`, `GET /api/health`. Write `docs/API.md`. Tests with `httpx`/`TestClient`.

**M6 Frontend.** React + Vite + TypeScript, `@xyflow/react` for graphs, `animejs` for motion, brand palette from `AGENTS.md`. Five screens: Decision Studio (form), Simulation Arena (live branching graph of rounds and tests), Battle Room (Nemesis vs Strategist transcript with test results and regression runs), Memory Vault (retained experiences and cross-domain links, read from the API), Intelligence Lab (Memory ON vs OFF table that says "No benchmark yet" until a benchmark exists, then real values). Include a replay mode that loads a recorded run so the UI works without a backend or a model. Add Vitest unit tests and a Playwright smoke test; `make verify` must build and typecheck the frontend.

**M7 Polish.** README "Getting started" with commands that really work, screenshots taken from the running UI, `docs/ARCHITECTURE.md`, a one-command demo (`make demo`), final pass over lint and docs. Tick the Roadmap checkboxes that are truly done.

## Progress log

Keep `docs/PROGRESS.md` current: a dated entry per milestone (what was built, test counts, what is next), a **Blockers** list (for example a missing `GROQ_API_KEY`) and a **Decisions** list. A reviewer should understand the state of the project from that file alone.
