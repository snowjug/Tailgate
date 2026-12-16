# Architecture

Tailgate is a local-first adversarial decision sandbox. Agent output is a proposal,
not evidence. The system reports what its synthetic model executed, never a promise
about real production reliability.

```mermaid
flowchart LR
  UI[React: Studio / Arena / Battle / Vault / Lab] --> API[FastAPI + resumable SSE]
  API --> O[Orchestrator]
  O --> S[Strategist: typed plan]
  S --> N[Nemesis: catalog test IDs]
  N --> V[Deterministic event simulators]
  V --> R[Revised strategy + executed regression]
  R --> H[Historian: replay-validated proof]
  H --> M[(Hindsight verified-only bank)]
  M --> N
  O --> DB[(SQLite run and event snapshots)]
  O --> W[Swarm: hypothetical consequences only]
  B[Paired benchmark] --> O
  B --> J[Committed results / raw JSON]
```

## Trust boundaries

- `Decision`, role JSON, `TestResult`, `Run`, and `VerifiedExperience` use pydantic.
  Groq retries transient errors, repairs invalid JSON, tries the secondary model,
  then records the failed step. Catalog selection and countermeasure IDs are validated.
- Nemesis sees neutral test descriptions. The verifier's minimal fix mapping is
  never inserted into real prompts. `ScriptedLLM` is an explicit authored fixture.
- The priority-queue timeline orders events by time and insertion sequence. Each
  simulation owns its state and seeded random generator. Fixes change queue
  admission, finite processor capacity, callback guards, resource writes and
  terminal state transitions. Tests assert invariants from resulting state.
- Every revision re-executes previously selected tests. The final report distinguishes
  failed checks, unselected scenarios and hypothetical stakeholder consequences.
  Completing a run does not mean every scenario passed.
- Memory accepts failed executed results and optional matching passing resolutions.
  The boundary re-runs the deterministic verifier before retaining. Unresolved
  failures cannot be described as a successful fix. Recall and reflection use
  `tags=["verified"]`, `tags_match="any_strict"`; returned recall tags are checked again.
  Reflection is advisory and never retained as a verified outcome.

## Modules and state

| Module | Responsibility |
|---|---|
| `config.py` | `.env`/environment settings; redacted secrets |
| `sim/`, `verifier/` | Seeded schedules, explicit system state, invariant evidence |
| `llm/`, `agents/` | Provider resilience and narrow, validated role contracts |
| `orchestrator.py` | Round budget, repair/re-attack/regression, event history |
| `memory/` | Real Hindsight, no-memory arm, explicitly scripted test fixture |
| `store.py` | SQLite snapshots; bound-parameter queries; restart interruption |
| `benchmark.py` | Paired experiments, raw records, metrics, README evidence gate |
| `api.py` | Local API with bounded workers and persisted resumable SSE |
| `demo.py` | Owns demo child processes; readiness and graceful shutdown |
| `frontend/` | Typed views; React Flow graphs; motion; bundled recorded replay |

SQLite connections are per operation and use WAL; mutable state is scoped to an
application, run or provider instance. This MVP runs one API worker. Startup marks
queued/running work interrupted rather than pretending it can resume an in-flight
model call. SSE can reconnect or replay independently of the original worker.
The demo API is not authenticated: use it locally, not as a public service.

## Memory and experiment isolation

App simulations use persistent `HINDSIGHT_BANK`. Live tests create uniquely named
disposable banks; real benchmark repetitions use a distinct bank per arm.
Both delete their banks in `finally`. The adapter refuses deletion of app banks.
The scripted benchmark uses an in-process fixture, not a substitute presented as
Hindsight performance.

Both benchmark arms use identical decision text, objectives, constraints, catalog,
seed, primary model, temperature, test budget and starting evidence. Only recalled
lessons/reflection differ. The Strategist does not receive historical lessons;
Nemesis uses them to choose attacks. Every experiment stores source/target raw
runs and a manifest. Real publication requires successful same-model pairs,
actual recalled seeding lessons and the plan's minimum repetitions. Model fallback
is valid in the app but disqualifies a pair from a same-model published comparison.

Metric definitions, including the denominator for detection rate and censored
all-catalog convergence, are the `benchmark.py` module docstring. Mean and range
are derived from records. Scripted results cannot populate README cells or the
Lab's real-model table. No real Groq experiment was possible without its key.

## Replay and evidence

The frontend bundles committed scripted benchmark records from `results/`.
Replay advances the persisted events, revealing each completed round and the
final report only at the corresponding event. It makes no network requests to
generate a scenario. The replay Memory Vault displays recorded recalled lessons
with an explicit scripted-fixture label; live mode queries the real API.

Validation evidence lives under `results/verification/`, `results/integration/`,
and `results/demo/`. Screenshots are actual browser captures under
`docs/screenshots/`, outside the protected design assets/video directories.

## Deliberate limits

Only the supported domain catalog is executable. There is no arbitrary code
execution from model output, production load generation, claimed business ROI,
or unbounded agent workflow. More domains require new state models and invariant
tests, not just prompt text. A deployment beyond a local demo needs authentication,
multi-user isolation, operational job queues and deployment-specific hardening.
