# Progress

Updated by the autonomous build agent after every milestone. Plan: [BUILD_PLAN.md](BUILD_PLAN.md). Rules: [../AGENTS.md](../AGENTS.md).

## Status

| Milestone | State |
|---|---|
| M0 Skeleton | complete |
| M1 Simulators and Verifier | complete |
| M2 LLM, agents, orchestrator | complete |
| M3 Hindsight memory | complete, including live Hindsight round-trip |
| M4 Benchmark | harness complete; real model evidence blocked |
| M5 API | complete |
| M6 Frontend | complete |
| M7 Polish | complete |

## Blockers

- `GROQ_API_KEY` has not been provided yet. Everything that needs a real model (the measured benchmark) waits for it. Build and test with the scripted LLM meanwhile.

## Decisions

- The owner allowed the agent to push directly to `main`. A pre-push hook on the VM blocks force pushes, deletions, other branches and changes to the protected showcase files.
- Hindsight Cloud (`https://api.hindsight.ai`) is the memory backend; the key is supplied through the environment.
- The verifier models synthetic systems, not production load; only its supported catalog is executable.
- Scripted agents and in-process benchmark memory are labelled fixtures, never real-model evidence.
- The app uses a single local API worker, SQLite snapshots, and reconnectable persisted SSE.
- Screenshots live in `docs/screenshots/`, leaving the protected design assets and video untouched.

## Log

### 2026-12-16 - M0 Skeleton

- Added the Python package, environment-backed secret-safe settings, dependency manifest,
  isolated virtual environment workflow, and `make install`, `lint`, `test`, `verify`, `dev`.
- Validation: `make verify` passed (1 test); raw output: `results/verification/M0.log`.
- Next: deterministic simulators and executable verifier scenarios (M1).

### 2026-12-16 - M1 Simulators and Verifier

- Implemented seeded, ordered event timelines for processor saturation, expiry, callback
  duplication, concurrent seat allocation, compensation, and cancellation races.
- Countermeasures alter admission, state transitions, deduplication, and conditional writes.
  Fix mappings are verifier-only documentation and are not agent prompt inputs.
- Property tests cover baseline failures, minimal fixes, seed/order independence, and
  regressions after removing a previously working guarantee.
- Validation: `make verify` passed (28 tests); raw output: `results/verification/M1.log`.
- Next: provider, roles, orchestration, event persistence (M2).

### 2026-12-16 - M2 LLM, agents, orchestrator

- Added JSON-validated role boundaries, bounded JSON repair and secondary-model fallback,
  Groq transient-error backoff, function-call argument tolerance, and a labelled scripted fixture.
- The orchestrator executes attacks and revised-plan regressions, emits persisted events,
  reports unresolved/untested risks, and isolates provider/memory step errors.
- SQLite stores complete run/event records and marks unfinished runs interrupted on restart.
- The Historian boundary rejects invented evidence by replaying deterministic verification.
- Validation: `make verify` passed (34 tests); raw output: `results/verification/M2.log`.
- Next: real Hindsight adapter and isolated live round-trip/filter tests (M3).

### 2026-12-16 - M3 Hindsight memory

- Implemented the installed Hindsight SDK's retain, recall, reflect, bank lifecycle and close APIs.
- Every retained paragraph includes replay-validated evidence, fix additions (or unresolved),
  seed/run/test metadata, verified/domain/failure tags, and a domain-neutral lesson.
- Recall and reflection use strict verified-only filters; recall also checks returned tags.
  Cross-domain recall deliberately does not restrict results to the new scenario's domain.
- Validation: offline `make verify` and isolated real Hindsight test; raw records/logs under
  `results/integration/` and `results/verification/M3*.log`.
- Offline tests passed (37); live test passed (1), including retain, verified-only recall,
  reflect, exclusion of a deliberately unverified document, and disposable-bank deletion.
- Next: fair benchmark harness, derived metrics, guarded README updater (M4).

### 2026-12-16 - M4 Benchmark

- Implemented paired e-commerce seeding then ticketing evaluation, isolated disposable real
  banks, identical arm settings, per-run raw JSON, timestamps/seeds/models, and mean/range summaries.
- Metrics are defined in `tailgate/benchmark.py`, including censored all-catalog convergence
  and first-round cross-domain discovery. Failed/fallback-mismatched real experiments cannot
  populate the README. Scripted fixtures are explicitly not improvement evidence.
- The README updater reads and validates raw real records and changes only metric rows.
- Validation: handmade metric/fairness tests, full `make verify`, and an executed scripted
  harness record under `results/`; logs: `results/verification/M4.log`.
- Offline tests passed (41). Scripted raw paired runs:
  `results/scripted-4aa1025b85b142838510af54cb839f66/`.
- Blocker: no `GROQ_API_KEY`; real repetitions and README metric cells remain `TBD`.
- Next: API endpoints and replayable SSE (M5).

### 2026-12-16 - M5 API

- Added asynchronous run/benchmark submission with bounded worker execution, persisted
  job status, run retrieval, resumable SSE, strict verified Memory Vault recall, health,
  explicit missing-credential errors, and localhost-only development CORS.
- Documented endpoint contracts, terminal/error states, and local-only deployment in `API.md`.
- Validation: HTTP lifecycle, SSE replay/resume, malformed inputs, unavailable credentials,
  and scripted benchmark tests; full log: `results/verification/M5.log`.
- Offline tests passed (44); the live integration test remains separately marked.
- Next: typed frontend screens, graphs, offline replay, unit and browser tests (M6).

### 2026-12-16 - M6 Frontend

- Implemented Decision Studio, React Flow Simulation Arena, evidence/trace Battle Room,
  API-backed Memory Vault with cross-domain links, and evidence-gated Intelligence Lab.
- Added Inter, the brand palette, responsive navigation/layout, reduced-motion support,
  Anime.js transitions, live SSE updates, and pause/restart offline recorded replay.
- Replay imports committed raw scripted records; it never invents measurements. The lab
  keeps real-model cells `TBD` even when the scripted harness returns numeric plumbing results.
- Validation: strict TypeScript build, ESLint/Prettier, Vitest replay/evidence tests, and
  Playwright offline multi-screen/mobile smoke; raw log: `results/verification/M6.log`.
- Browser runtime dependencies were missing initially; installed Chromium and its required
  Linux libraries, then the offline multi-screen/mobile test passed. The frontend test
  dependency was updated before commit to resolve its installation audit findings.
- Verified: 44 Python tests, 4 Vitest tests, and 1 Playwright test (counts from the M6 log).
- Next: running demo, screenshots outside protected assets, final architecture/setup docs (M7).

### 2026-12-16 - M7 Polish

- Added `make demo`: readiness-checked owned API/frontend processes, port-collision refusal,
  graceful shutdown, and `make browser` for reproducible browser prerequisites.
- Added README Getting started using exercised commands, architecture/trust-boundary docs,
  and real UI screenshots under `docs/screenshots/` (protected asset/video files untouched).
- Exercised the running browser through live API submission, SSE updates, final regressions,
  replay transfer, evidence gating, and mobile layout. Raw record/assertions: `results/demo/`.
- The final live tests also verified memory across newly opened SDK clients and real
  API worker threads: e-commerce failures were retained, then recalled by a separate
  ticketing run and the Memory Vault. Both disposable banks were deleted successfully.
- Corrected the Vault so cross-domain links appear only for a shared supported failure
  class, rather than implying every old lesson has a matching target-domain test.
- Ticked only the implemented roadmap items. The measured benchmark remains unchecked
  because no Groq credential was supplied; the additional-domain roadmap is also unchanged.
- Final validation: `make verify` passed: 44 Python tests, 5 Vitest tests, 1 Playwright
  offline/mobile smoke, frontend strict typecheck/build and both stacks' lint/format checks.
  Raw log: `results/verification/M7.log`.
- Real Hindsight tests: 2 passed (`results/verification/M7-live.log`), with raw service/run
  records under `results/integration/`. Dependency audit has no reported vulnerabilities
  (`results/verification/M7-npm-audit.json`). Upstream SDK/TestClient deprecation warnings
  remain non-fatal and are visible in the raw logs.
- All implementation milestones are delivered. The only outstanding evidence milestone
  is the real-model benchmark, blocked by the absent Groq key; no outcome was fabricated.

## Running the demo

Use `make install`, `make browser`, `make verify`, then `make demo`.
The UI is at <http://localhost:5173>, API docs at <http://localhost:8000/docs>.
The build agent leaves the responsive demo running for review. The README's Getting started
section documents offline replay, real-provider setup, and benchmark reproduction.
