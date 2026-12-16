# Progress

Updated by the autonomous build agent after every milestone. Plan: [BUILD_PLAN.md](BUILD_PLAN.md). Rules: [../AGENTS.md](../AGENTS.md).

## Status

| Milestone | State |
|---|---|
| M0 Skeleton | complete |
| M1 Simulators and Verifier | complete |
| M2 LLM, agents, orchestrator | complete |
| M3 Hindsight memory | not started |
| M4 Benchmark | not started |
| M5 API | not started |
| M6 Frontend | not started |
| M7 Polish | not started |

## Blockers

- `GROQ_API_KEY` has not been provided yet. Everything that needs a real model (the measured benchmark) waits for it. Build and test with the scripted LLM meanwhile.

## Decisions

- Hindsight Cloud (`https://api.hindsight.ai`) is the memory backend; the key is supplied through the environment.

## Log

### 2026-12-16 - M0 Skeleton

- Added the Python package, environment-backed secret-safe settings, dependency manifest,
  isolated virtual environment workflow, and `make install`, `lint`, `test`, `verify`, `dev`.
- Validation: `make verify` passed; raw output: `results/verification/M0.log`.
- Next: deterministic simulators and executable verifier scenarios (M1).

### 2026-12-16 - M1 Simulators and Verifier

- Implemented seeded, ordered event timelines for processor saturation, expiry, callback
  duplication, concurrent seat allocation, compensation, and cancellation races.
- Countermeasures alter admission, state transitions, deduplication, and conditional writes.
  Fix mappings are verifier-only documentation and are not agent prompt inputs.
- Property tests cover baseline failures, minimal fixes, seed/order independence, and
  regressions after removing a previously working guarantee.
- Validation: `make verify`; raw output: `results/verification/M1.log`.
- Next: provider, roles, orchestration, event persistence (M2).

### 2026-12-16 - M2 LLM, agents, orchestrator

- Added JSON-validated role boundaries, bounded JSON repair and secondary-model fallback,
  Groq transient-error backoff, function-call argument tolerance, and a labelled scripted fixture.
- The orchestrator executes attacks and revised-plan regressions, emits persisted events,
  reports unresolved/untested risks, and isolates provider/memory step errors.
- SQLite stores complete run/event records and marks unfinished runs interrupted on restart.
- The Historian boundary rejects invented evidence by replaying deterministic verification.
- Validation: `make verify`; raw output: `results/verification/M2.log`.
- Next: real Hindsight adapter and isolated live round-trip/filter tests (M3).
