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
  P[Pacer: Groq free-tier quota] --> S
  P --> N
  Q[Limiter: Gemini request caps] --> S
  Q --> N
  O --> DB[(SQLite run and event snapshots)]
  O --> W[Swarm: hypothetical consequences only]
  B[Paired benchmark] --> O
  B --> J[Committed results / raw JSON]
```

## Trust boundaries

- `Decision`, role JSON, `TestResult`, `Run`, and `VerifiedExperience` use pydantic.
  The provider clients (Groq and Gemini, which share one OpenAI-compatible base) classify failures: transient errors back off (honouring `Retry-After`),
  rate limits are waited out by the pacer (the interactive API sleeps through a short wait and shows it
  as a `waiting` event; a wait it will not sleep through pauses the run, `interrupted` with a `paused`
  event, and the run resumes from its saved record), invalid or schema-violating JSON gets up to two
  repair prompts, then the next model of the configurable fallback chain is tried (a model
  answering `model_not_found` is skipped for good), and only then is the failed step recorded
  with no response bodies or keys. Deterministic normalisers (id spelling, test budget) fix
  trivial slips without another request; unusable output still goes to a repair prompt.
  Catalog selection and countermeasure IDs are validated. One bad completion never crashes a run.
- Nemesis sees neutral test descriptions. The verifier's minimal fix mapping is
  never inserted into real prompts. `ScriptedLLM` is an explicit authored fixture.
- The priority-queue timeline orders events by time and insertion sequence. Each
  simulation owns its state and seeded random generator, and only observes. A separate
  invariant table judges the observations and returns the violated clauses (`violations`),
  so a simulator can never set its own verdict. Shared failure classes run on one
  lifecycle model with a domain vocabulary (stock and orders, seats and bookings), which is
  what lets a lesson transfer. The devops, banking and logistics domains model the same failure classes in their own
  terms (pipelines and leases, ledgers and funds holds, warehouses and dock slots) and stop repeated deliveries with the same
  delivery guard as the lifecycle model. Fixes change queue admission, finite processor
  capacity, callback guards, resource writes, lock lease checks, compare-and-set writes and
  terminal state transitions. Tests prove that a test passes exactly when every required
  countermeasure is present (all subsets, many seeds).
- Every revision re-executes previously selected tests. The final report distinguishes
  failed checks, unselected scenarios and hypothetical stakeholder consequences.
  Completing a run does not mean every scenario passed.
- Memory accepts failed executed results and optional matching passing resolutions.
  The boundary re-runs the deterministic verifier before retaining, and the lesson text
  and document id are authored by the verifier, never by a caller or a model. Unresolved
  failures cannot be described as a successful fix. Recall and reflection use
  `tags=["verified"]`, `tags_match="any_strict"`; returned recall tags are checked again
  against an allowlist, so a fact that also carries a foreign tag is dropped. Reflection is
  advisory (a standing `verified-only` directive says so) and never retained. The same executed
  failure always maps to the same document, so repeated runs upsert instead of duplicating.

## Modules and state

| Module | Responsibility |
|---|---|
| `config.py` | `.env`/environment settings; redacted secrets |
| `sim/`, `verifier/` | Seeded schedules, explicit system state, invariant evidence; `verifier/knobs.py` holds the bounded assumptions a visitor may state ([below](#assumptions-you-can-change)), and `sim/events.py` the step and time limits of a simulation |
| `llm/`, `agents/` | Provider resilience (a shared client, Groq and Gemini on top of it), quota pacing and request limiting, compact validated role contracts |
| `cases/`, `agents/analyst.py` | Your own case ([below](#your-own-case)): the text's hygiene, the closed-set analysis and its validation, the keyword table (the fallback and the scripted analyst), the plan and the fit the catalog can back, and the analyses kept for an hour, each bound to its visitor |
| `orchestrator.py` | Round budget, early convergence, resume from recorded rounds, event history |
| `live.py` | The live profile's levers (`fresh_tests`, `revision_repair`, `carry_failures`) and which a Gemini run gets by default; the standard orchestration is the empty list |
| `memory/` | Real Hindsight, no-memory arm, explicitly scripted test fixture |
| `store.py` | SQLite snapshots; bound-parameter queries; restart interruption |
| `benchmark.py` | Paired experiments, raw records, metrics, README evidence gate |
| `protocol.py` | The benchmark protocols (v1, v2, v3): every difference between two protocols is declared here, once, with the pinned registration text |
| `evidence.py`, `report.py`, `censoring.py` | What is published from validated evidence: the analysis and verdict, the README and docs blocks, and the words for a repetition that did not finish |
| `api.py` | The API with bounded workers and persisted resumable SSE; public mode (`TAILGATE_PUBLIC=1`) makes it safe to expose |
| `public.py`, `edge.py`, `janitor.py`, `memory/visitors.py` | Public mode: per-visitor limits and refusals with a stable shape, the owner's access code (its wrong guesses counted in a bounded table, refused before any comparison), the bounded memory-search cache and its per-visitor budget, the one error shape (never echoing what was sent) and the hashed request log, the sweep of idle banks and old runs, and the per-visitor disposable memory banks (the curated bank is read-only for a visitor) |
| `demo.py` | Owns demo child processes (both listen on 127.0.0.1 only); readiness and graceful shutdown |
| `deploy/` | The public site's files ([DEPLOYMENT.md](DEPLOYMENT.md)): the sandboxed systemd unit, the health watchdog, `deploy.sh` (pinned install, smoke test, rollback that first removes the stored runs the older release cannot read with `purge_unreadable_runs.py`), `nginx/install-edge.sh` (backup, checks, rollback), `status.sh`, `smoke.sh` |
| `realtest.py` | The real end-to-end test and its summary tables; spends real requests, so it is not part of `make verify` |
| `frontend/` | The interface ([below](#the-interface)): one world with five places, typed views, React Flow graphs, bundled recorded replay |

SQLite connections are per operation and use WAL; mutable state is scoped to an
application, run or provider instance. This MVP runs one API worker. Startup marks
queued/running work interrupted rather than pretending it can resume an in-flight
model call; `POST /api/runs/{id}/resume` continues such a run from its saved record: finished rounds are
kept and the interrupted round is played again. SSE can reconnect or replay independently of the original worker.
The local demo API is not authenticated: it listens on 127.0.0.1 only and is for one person's machine. A public server
runs the same API in public mode behind nginx ([DEPLOYMENT.md](DEPLOYMENT.md)).

## Providers

`llm/compat.py` holds the shared client (retries, repair prompts, model fallback, redaction); `groq.py` and `gemini.py` only
say what differs. Groq is paced by `Pacer` against its free-tier limits, and its request bytes are pinned by
`tests/test_wire_golden.py`, so the frozen benchmark protocols cannot drift. Gemini has no free-tier pacer: `llm/limiter.py`
keeps this app's own caps (`GEMINI_RPM`, `GEMINI_DAILY_CAP`) in one JSON state file behind a file lock, plus a ledger of every
request (model, status, duration; never a body or a key), so the API, a story recording and a second backend spend from one
budget. The Gemini client merges the two system messages into one (the endpoint passes only one to the model), never sends
`seed`, times out after 30 s, hands over to the next model after two failed attempts, and ends a run at once with one message
when the key is rejected. A run never falls back to another provider. The frozen benchmarks v1 and v2 are Groq; the third, v3,
is Gemini, pinned to `gemini-3.5-flash-lite` and started from `make bench-v3` (the API's own `POST /api/benchmark` refuses a
Gemini benchmark). How it behaved against the real endpoint is in [REAL_TEST.md](REAL_TEST.md).

## Live profile

A real model on the API often tested the same two tests again and again, answered a failure with an unchanged plan, or lost
sight of a failure the Nemesis had stopped attacking ([REAL_TEST.md](REAL_TEST.md#phase-5-real-runs-that-resolve-what-they-find)
has the records). `Decision.live` lists the levers a run uses and is stored in its `request`; the empty list is the standard
orchestration that benchmarks v1 and v2 run (protocol v3 declares all three levers and gives them to both arms), and the Groq wire
digests, the protocol pin and the v1 and v2 evidence folders still pass for it.
`fresh_tests` appends the v2 Nemesis sentence to the Nemesis instructions, `revision_repair` makes `strategist.revise` ask a second
time when a revision adds no countermeasure (the failing evidence and the countermeasures not yet in the plan, never which one
fixes which), and `carry_failures` adds the failures the previous round's regression still fails to what the Strategist sees.
`POST /api/runs` gives a Gemini run all three when it does not say, and `validate_pair` accepts a benchmark run only with the
levers its protocol declares (none for v1 and v2, all three for v3). `python -m tailgate.realtest live | adopt | probe | quota-probe | live-report` measure it from committed records.

## DevOps domain

The `devops` domain (CI/CD pipelines, environment lock leases, releases and rollbacks) shows that
a verified lesson belongs to a failure class rather than to a business. Its five tests use failure
classes that e-commerce and ticketing already store lessons for, so those lessons can be recalled
when a pipeline decision is attacked; there is no devops-specific lesson text. The models are
seeded discrete-event simulations in `sim/devops.py`. The seed changes how many redeliveries,
missed lease renewals, competing pipelines, newer deploys or rejected record writes the schedule
contains, and every seed fails without countermeasures.

| Test | Failure class | What the schedule does | Needed to hold |
|---|---|---|---|
| `DO-RETRIED-JOB` | `duplicate-event` | A deploy job is redelivered by the queue (same message id) and resubmitted by a pipeline retry (new attempt id), so it can apply more than once | `idempotency_keys`, `dedupe_events` (the delivery guard shared with the other domains) |
| `DO-STALE-LEASE` | `async-payment-after-reservation-expiry` | A runner misses its lease renewals, the lock lease expires, another pipeline takes the environment, then the first deploy finishes and reports success | `lease_validation`, `deploy_reconciliation`, `release_state_machine` |
| `DO-ENV-CLAIM` | `concurrent-allocation` | Several pipelines read the environment lock as free and all try to claim it | `atomic_environment_lock` |
| `DO-ARTIFACT-NO-RECORD` | `payment-without-resource` | Artifacts are published to the registry while the release ledger rejects some of their records | `compensating_unpublish` |
| `DO-ROLLBACK-RACE` | `race` | A rollback, one or two newer deploys, a retried rollback write and a late completion event of the rolled-back release interleave | `atomic_environment_lock`, `release_state_machine` |

`atomic_environment_lock` is one compare-and-set on the environment record (a write names the
version its author read and is refused when the record has moved), so it serves both a concurrent
claim and a stale rollback write. `release_state_machine` is a transition table in which a
rolled-back release is final. The devops invariants report their clauses in pipeline, lease and
release words and never name a countermeasure.

## Banking and logistics domains

The `banking` domain (a ledger, funds holds, settlements and balances) and the `logistics` domain (warehouses,
stock records, dock slots and shipments) follow the devops pattern: each has five tests, one for each of five failure
classes, a simulator of its own (`sim/banking.py`, `sim/logistics.py`), an invariant for every test that speaks in its own
words, a countermeasure vocabulary and a minimal fix set (`REQUIRED_FIXES`). Capacity overload is tested only in
e-commerce, so a case about load maps there. The two worlds share the lessons of the other worlds (one lesson per
failure class, so a lesson stored by e-commerce is recalled in a banking run), the delivery guard for repeated
deliveries, and two small records in `sim/records.py`: a state that moves only along legal edges, and a value whose
every write names the version its author read (a compare-and-set refuses a stale write).

| Test | Failure class | What the schedule does | Needed to hold |
|---|---|---|---|
| `BK-DOUBLE-POSTING` | `duplicate-event` | A transfer instruction is redelivered by the payment network and resubmitted by an operations retry, so the ledger can post it more than once | `idempotency_keys`, `dedupe_events` |
| `BK-LATE-SETTLEMENT` | `async-payment-after-reservation-expiry` | The funds hold of a payment expires, another payment spends the funds, then the settlement arrives after the cutoff | `hold_validation`, `settlement_reconciliation`, `ledger_state_machine` |
| `BK-DUPLICATE-TRANSFER` | `concurrent-allocation` | Several submissions of one transfer check its payment reference as unused and all register it | `atomic_ledger_update` |
| `BK-PARTIAL-FAILURE` | `payment-without-resource` | Transfers are debited while the receiving bank rejects some of the credits | `compensating_reversal` |
| `BK-OVERDRAFT-RACE` | `race` | Two or three withdrawals read one balance and write it back, then the processor's delayed confirmation of the last one arrives | `atomic_ledger_update`, `ledger_state_machine` |
| `LG-DUPLICATE-SHIPMENT` | `duplicate-event` | A carrier's dispatch event is redelivered and resubmitted by a warehouse system retry, so a shipment can be created more than once | `idempotency_keys`, `dedupe_events` |
| `LG-LATE-PICKUP-NOTICE` | `async-payment-after-reservation-expiry` | The dock slot reservation of a carrier lapses, another carrier takes the slot, then the first carrier's pickup notice arrives | `slot_validation`, `pickup_reconciliation`, `shipment_state_machine` |
| `LG-DOUBLE-ALLOCATION` | `concurrent-allocation` | Several warehouses read the last unit as unallocated and all allocate it | `atomic_stock_update` |
| `LG-STOCK-SYNC-LAG` | `payment-without-resource` | Orders are confirmed against a stock count that lags a shelf that is already empty | `compensating_backorder` |
| `LG-LOST-STOCK-UPDATE` | `race` | Two or three scanners write one stock record from the same read, then a customer cancels a pick and a delayed scan confirms it | `atomic_stock_update`, `shipment_state_machine` |

`atomic_ledger_update` and `atomic_stock_update` are one compare-and-set each (on a ledger record and on a stock record),
so each serves both a concurrent claim and a lost update; the two `*_state_machine` countermeasures are transition tables
in which a reversed payment, a declined withdrawal, a rebooked shipment and a cancelled pick are final. The what-if
assumptions of a case reach the new worlds too: the repeated deliveries (`BK-DOUBLE-POSTING`, `LG-DUPLICATE-SHIPMENT`),
the actors at once (`BK-DUPLICATE-TRANSFER`, `LG-DOUBLE-ALLOCATION`) and the confirmation time of a settlement
(`BK-LATE-SETTLEMENT`), inside the same ranges. The keyword table that reads a case without a model knows both worlds
(banks, ledgers and settlements; warehouses, carriers and dispatch). The bank-transfer case of the Phase 8 real runs
(`results/real-test/phase8/bank-transfer/`) was read as e-commerce because there was no banking world; its record keeps
that reading, and the same text now maps to banking.

## Memory and experiment isolation

App simulations use persistent `HINDSIGHT_BANK`. Live tests create uniquely named
disposable banks; real benchmark repetitions use a distinct bank per arm.
Both delete their banks in `finally`. The adapter refuses deletion of app banks.
The scripted benchmark uses an in-process fixture, not a substitute presented as
Hindsight performance.

Both benchmark arms use identical decision text, objectives, constraints, catalog,
seed, primary model, temperature, test budget and starting plan (the unmodified baseline).
Only the recalled-lessons section of the Nemesis prompt differs (a test compares every prompt
of both arms). The Strategist does not receive historical lessons. Per repetition: the Memory
ON arm seeds a fresh disposable bank on e-commerce, then runs ticketing with memory; the
Memory OFF arm runs the same ticketing scenario without memory (it needs no seeding). Swarm
narration and reflection are off, and a run stops once every catalog test ran and passed, so a
repetition needs at most 18 model requests, which fits the Groq free tier.

Every run record is rewritten after each event, so an interrupted benchmark resumes from its
recorded rounds (at most one in-flight request is repeated). The manifest holds SHA-256
checksums of every record, the discarded infrastructure retries with reasons, request counts
and quota progress. Publication requires the `validate_evidence` gate: real-model class, same
model in every event, no errors, matching seeds and checksums, at least five pairs, and recalled
seeding lessons in the ON arm. Model fallback is valid in the app but disqualifies a pair.

Metric definitions, including the denominator for detection rate and censored
all-catalog convergence, are the `benchmark.py` module docstring. Mean and range
are derived from records. Scripted and mock-transport results cannot populate README
cells or the Lab's real-model table; the mock transport only rehearses the pipeline.

## Your own case

A visitor may describe a system that none of the five worlds fits (the sixth gate on the Home). Tailgate does not
simulate that system itself. It reads the description once, maps it onto the closest world, and attacks it there with the
catalog tests that match; what the page then calls proved is what the Verifier executed in that world.

```mermaid
flowchart LR
  T[Text, 40 to 4000 characters] --> A[POST /api/cases/analyze]
  A --> C[Case Analyst: one model request, or the keyword table]
  C --> V[Closed-set validation, one repair, then the table]
  V --> D[(analyses: kept one hour, bound to the visitor)]
  D --> Q[Questions and the case card]
  Q --> R[POST /api/cases/id/runs]
  R --> O[Orchestrator: the plan's tests only]
  O --> E[Deterministic Verifier]
  E --> P[Case report: PROVED, MAPPED, HYPOTHETICAL]
```

Three levels of evidence are named once (`frontend/src/lib/cases.ts`) and used by the card, the report, its Markdown and
these docs:

| Level | What it means |
|---|---|
| PROVED | The Verifier executed it in a simulator; the numbers come from that execution. |
| MAPPED | The case's failure class matches one proved in the closest simulator: it shows how that class behaves there, not how your system behaves. |
| HYPOTHETICAL | Model reasoning that was not executed. It carries no numbers and is never stored in memory. |

What keeps it honest, each held by a test:

- **The text is data.** `tailgate/cases/text.py` cleans it once (control, format, surrogate and private-use characters
  go, then the text is normalised, so that cleaning the cleaned text changes nothing; line endings are folded, the
  length is capped), nothing in it is followed as an instruction, and the page renders
  it and everything a model says about it as text only. What a model writes about it must be plain words (one line, no
  HTML, markdown link, code, address or entity) or it is repaired, and the visitor's own words, where the keyword
  table has to repeat them, lose any tag, code or address. The keyword table, the last resort, cannot raise, and a
  rejected analysis is never printed with what it said. A salted hash and its length are the only trace of the text in a
  log (`tailgate/logs.py` allows named fields), and the injection corpus (`tests/fixtures/case_injections.json`) is
  replayed through the analyst, the API and the page.
- **The analyst can only name things from closed sets.** `agents/analyst.py` asks for one JSON answer and validates it
  against the six failure classes, the five worlds, the fit levels and the lengths in `cases/models.py`. An invalid
  answer gets one repair; an unusable one is replaced by the keyword table (`cases/keywords.py`), and the page says
  which of the two read the case (`SCRIPTED`, `KEYWORD FALLBACK` or the model's name). A provider error still moves
  down the model chain; a deadline (`TAILGATE_CASE_SECONDS`) and a size bound stop a slow or long answer.
- **The fit is what the catalog can back.** `cases/context.py` lowers the analyst's fit to the share of the named failure
  classes that have a test in the chosen world (strong when all do, partial from half, otherwise weak); a more cautious
  claim stands. When no named class has a test there, the whole world runs and the card says that it is the closest
  simulator only.
- **The run is built from the stored analysis, not from the client.** The analysis lives in SQLite for an hour, bound
  to the visitor; a run names its id and sends only the answers and the memory choice, so a client cannot invent an
  analysis, pick tests the analyst did not, or skip the intake's accounting. An id that is unknown, expired or somebody
  else's is refused with the same `case_gone` answer.
- **The Nemesis sees the plan's tests only, and the Verifier never sees the text.** On this path (and only on this path)
  the catalog is restricted to the plan's tests and the class hints are appended to the guidance; the v1, v2 and v3
  prompts, the goldens and the wire format are untouched (`Run.case` stays out of the serialised form like `pair_id`).
- **Memory keeps only what was proved.** Retention is the existing verified path. Hindsight is asked in the authored
  words of the lessons of the named failure classes (`recall_query`), never in the visitor's.
- **Limits fail kindly.** An analysis has its own hourly limit per visitor (`TAILGATE_CASE_PER_HOUR`), a place among the
  analyses being read (`TAILGATE_CASE_RUNNING`) and, for a real model, a daily limit of its own (the same as the real
  runs: one reading for each run), the shared budget at its full price with the reserve kept (the runs and the
  analyses already admitted counted too) and a ceiling of two requests however its model client retries
  (`Counted` in `api.py`); each refusal has a stable code the page turns into a sentence
  ([API.md](API.md#your-own-case)).

The Case report is built in the browser from the run's own events (`frontend/src/lib/caseReport.ts`), and its Markdown
from the same data. Every number in it is the Verifier's; a model's sentence has its figures removed, so the unexecuted
level has no digit at all; and no sentence claims which countermeasure mattered, because the Verifier ran each test
against the whole plan.

### Assumptions you can change

The simulators keep their constants as defaults, so a visitor's "thirty thousand payments at the peak" would change
nothing in a proof. Five bounded knobs (`tailgate/verifier/knobs.py`) replace a constant for the tests that use it and
nowhere else: the load and the workers of the payment burst, how long a payment takes to confirm compared with the
hold, the identical redeliveries of a confirmation, and how many actors act on one resource at once. The tests of the
other two failure classes (a payment without its resource, a race) are an order of events, not a quantity, so they have
none, and the analysis says which tests each knob changes.

- **A default is exactly what it was.** A simulator takes each knob as an optional argument; when it is absent the
  scenario draws the same random numbers in the same order, so every recorded run, every golden file and the frozen v1,
  v2 and v3 evidence are byte-identical. A result at the defaults is written without an `assumptions` key
  (`TestResult` leaves the key out when it is empty, with pydantic's `exclude_if`, which is why the package asks for
  pydantic 2.12 or newer), so no request a protocol sends moves either.
- **The ranges are the server's.** A value is a finite number inside its knob's range, a whole number for a count, or
  a 422 in words that never repeat what was sent (`assumptions_for`, `checked`); the engine checks them again for every
  execution. A model may suggest a value from a number the case states (`SuggestedAssumption`), but a suggestion that
  is not a number of the range is dropped on its own, and what reaches the Verifier is what the visitor sent.
- **The analysis carries the default, the range and the suggestion of each knob, and the run records where each value came
  from** (the analyst's suggestion, kept as it was, or the visitor's own). The card shows them as "Assumptions you can change":
  an empty box keeps the simulator's default, the analyst's proposal starts in its box with its reason in its own words, and a
  number that cannot be run is explained under its box and not sent.
- **The proof says under what.** Each result carries the values it was executed with, and the report and the Inspector print them
  next to the result ("Run at 3x load"); the report also lists them with whose they are, and says they are the visitor's
  assumptions, not measurements of the visitor's system. A simulation is held to 250,000 steps and 20 seconds, the largest
  case allowed takes about 100,000 steps, and the one that passed a limit would end the run in an error, never in a result.
- **A run pays for a test once, and a large number still shows its failure.** The orchestrator keeps the result of each test
  against each plan for the length of the run: the regression of a round, the attack of the next and the final check repeat
  the same pair, and at the largest load one execution is the dearest thing a run does. A stated number above what a seed
  ever draws (more than four customers or pipelines, more than three redeliveries) is one line of the trace ("40 customers
  read the seat as free"), not one line each, so that the trace's sixteen lines still reach the failure.
- **The numbers can break the plan, and that is a finding.** `REQUIRED_FIXES` describes the defaults. At twice the load
  and the default thousand workers no combination of the vocabulary serves the burst in time, and the run ends with the
  failure standing and says so; with a confirmation that arrives before the hold expires the late-payment test passes
  with no countermeasure.
- **Memory does not learn from a visitor's numbers.** The memory boundary re-executes a failure at the defaults before
  it keeps it (`VerifiedExperience`), so a run with assumptions recalls and stores nothing, and says so
  (`memory_readonly`, `reason: "assumptions"`).

## Replay and evidence

The recorded demo replays `results/story/` (written by `python -m tailgate.story`): the
labelled scripted agents, the real deterministic Verifier and a real Hindsight bank
that is deleted afterwards, so every `memory_op` event carries the latency Hindsight
really took. The frontend loads it as its own chunk, only when the demo starts.
The same two chapters were also recorded once with a real model
(`python -m tailgate.story --provider groq --out results/story-real`, a single run that
spends free-tier requests and writes nothing unless both runs complete); the app finds
that folder with a glob, so it builds either way: the Home's **Real model** choice for **Recording** stays disabled until
the folder is committed, and the recording is labelled both recorded and a real model. A real run with Gemini is not a
recording: its records, request
counts and screenshots are under `results/real-test/` and described in [REAL_TEST.md](REAL_TEST.md).
Replay advances the persisted events, revealing each completed round and the
final report only at the corresponding event. It makes no network requests to
generate a scenario. The replay Memory Vault shows the recorded lessons and the
recorded Hindsight calls, labelled as a saved run with scripted agents; live mode
queries the real API. Live,
the Vault draws `GET /api/memory/bank` (a read-only view of the persistent bank:
verified lessons with their provenance, consolidated observations, the
`verified-only` directive and the missions) as a constellation, with recalls
drawn only where a stored run really reused a lesson. Its operations strip lists
the Hindsight calls of the viewed run from its persisted `memory_op` events.

The same frontend builds as a static page (`VITE_STATIC=1`), which GitHub Pages serves
under `/Tailgate/`: it replays the recording and reads the benchmark evidence that
`python -m tailgate.evidence --export-static` wrote next to it, and it makes no `/api`
request. Live-only controls are disabled with one short reason. Its rail says **REPLAY** (the live build says **LIVE**,
`lib/world.ts`) and links to the live product at `VITE_LIVE_URL`, which the Pages workflow sets, and its Agents option reads
"Recorded real model". `make static-check`
builds that page and drives it in a real browser (`frontend/e2e-static/`: zero `/api`
requests, zero console errors, every screen, the Lab verdict, and Verify in browser
re-hashing every raw record). CI runs it, and the Pages workflow runs it on the folder
it is about to publish, so a broken page never reaches the deploy job.

Validation evidence lives under `results/verification/`, `results/integration/`,
and `results/demo/`. Screenshots are actual browser captures under
`docs/screenshots/`, outside the protected design assets/video directories.

## The interface

One world with five places, not five pages. `Backdrop` is a single scene behind everything (a sky, a perspective floor and one
faint landmark per place); changing place pans it, and the place itself changes through the browser's View Transition where it
exists (`lib/transition.ts`) and by an instant swap elsewhere or under `prefers-reduced-motion`. The chrome is small and
persistent: a rail (name, **LIVE** or **REPLAY** for the world the page is in, the provenance badges of what is on screen, the
lamps) and a dock of five places, which becomes the
bottom tab bar on a phone. The lamps are one group of four dots (backend, memory, model, quota) whose popover says all of it
and carries the retry. `Ctrl` or `Cmd` + `K` opens a command palette (native `<dialog>`: focus trap, `Esc`, focus returns): go
to a place, play the recorded story, play the recorded real-model run, start a real run, presenter mode. A command that cannot
run stays listed with its reason.

- **Decision Studio** is the Home: a headline, three world portals and one launch bar. *Mode* (Run, Story, Recording),
  *Agents* (Scripted, Real model) and **Memory** (Off, On, Both) are three radio groups with one line under the last that
  changes with the choice; the recording and every live-only control say why when they are
  unavailable. With a backend and a real-model key the default is a real run with Memory ON (the product's point); the
  recording is the other choice and is always labelled. **Both** starts the same decision twice, Memory OFF and Memory ON
  (`POST /api/pairs`, one `pair_id` on both records), and shows its cost before it starts. The decision, success and guardrail
  text and the provider live in a **Customize** sheet.
- **Simulation Arena** is full bleed. The scene is drawn from the run's events; a glass control line carries a film strip with
  one frame for the opening, one for each round (rose where a test failed, emerald where every test passed, with the re-run after
  the fix) and one for the memory writes (`lib/frames.ts`), and the strip is also the scrubber. The camera follows the actor of
  the event just revealed (`lib/camera.ts`: pure functions of the beat, so scrubbing moves it exactly, and clamped so the scaled
  stage always covers its frame), and when the Verifier proves a failure it holds and moves in on the broken shield while the
  measured number counts up (`KillCam`; the number is the executed test's evidence, and without one there is no number).
  **Inspect** is the detailed graph and inspector. The control line says the memory state in words ("Memory ON, recalled 3,
  stored 4") and opens **What changed**: one sentence per round (what was attacked, what the Verifier proved, the
  countermeasures added or removed, the numbers before and after), the Memory block (what was recalled, which lessons match the
  plan, what was stored and why nothing was) and, for a pair, a comparison computed from numbers only. All of it is built from
  the run's structured events and the Verifier's results (`lib/changes.ts`, `lib/memoryState.ts`, `lib/pair.ts`), never from
  model prose, and a lesson "matches" a plan, it is never said to have caused it.
- **Battle Room** is a replay booth: one snapping card per round with a still of the round, its before and after numerals
  (`lib/headline.ts`) and its tests; **Details** opens the full transcript of that round in a sheet.
- **Memory Vault** is the constellation as a map you are inside: three depths of parallax, node size by how often a lesson was
  reused, a pulse only along a link the data has (a stored run that recalled the lesson and, where one matched, the test that
  verified the same failure class again), details in a bottom sheet, the Hindsight activity strip kept to a slim line.
- **Intelligence Lab** is the scoreboard: the verdict as the headline, seven metrics in a row with short word labels and paired
  bars (the values are in each tooltip and in the table of the data drawer), and the race above the fold.

Honesty is part of the layout. SYNTHETIC SANDBOX, SCRIPTED, RECORDED and REAL MODEL are compact badges, every animation is
driven by a real event or is ambience that carries no data, and nothing animates a result that did not happen. The numbers on
screen come from the run or from the committed evidence the Lab validates.

The behaviour is held by tests rather than looks: unit tests for the pure modules and components, and browser specs in
`frontend/e2e/` (the live build, every screen at 1280, 768, 390 and 360 px) and `frontend/e2e-static/` (the Pages build at 1280,
768 and 390 px): no serious or critical axe violation, a quiet console (errors and warnings), no sideways scroll, a visible
focus on every keyboard stop, and `prefers-reduced-motion` showing the finished state at once. `frontend/scripts/` holds the
review tools: `ui-audit` (every state at four viewports), `motion-review` (a video per screen and a contact sheet),
`word-count` (visible words per screen, a budget for each), `long-tasks` (main-thread tasks during a full playback) and
`capture` (the committed screenshots).

## Two views of one interface

The same screens speak in two voices. **Plain** is the default: it is written for someone who has never written code and says what
the product is, what is happening and why, and what the result means for their decision. **Technical** keeps every name and
number the builders use (Strategist, Nemesis, the Verifier, test ids, Hindsight banks). The switch is in the rail; the choice is
kept in `localStorage` (`tailgate.view`) and `?view=technical` opens one page load in Technical. Nothing about a run changes
between the two: only the words and what is folded away (the plain view keeps the picture, the story and the result; the graph
and the inspector stay in Technical).

- **Words are data.** `frontend/src/copy/` holds every authored sentence: `roles.json`, `worlds.json`, `tests.json` (the 23 tests,
  each with a title, a two-sentence story, a rule, an everyday example and plain names for every number it measures, with what
  it should have been), `countermeasures.json`, `events.json`, and typed modules for each screen (`home.ts`, `narrator.ts`,
  `battle.ts`, `memory.ts`, `vault.ts`, `lab.ts`, `cases.ts`, `errors.ts`, `privacy.ts`, `ui.ts`). `template.ts` fills a
  sentence's numbers from the run's own data and never from the sentence; `words.ts` gives one vocabulary object per view. A
  component never types a name: it asks `wordsFor(view)`. Library helpers that build text take the view as a last argument.
- **The words are held by tests.** `tests/test_catalog_export.py` takes the ids from the backend catalog and fails when a test, a
  measurement, a rule the Verifier can report broken, a countermeasure, a world, a role, a code a test observes or a kind of event
  the orchestrator emits has no plain words. `copy/copy.gate.test.ts` reads every string authored under `copy/` against the
  banned terms of [PLAIN_LANGUAGE.md](PLAIN_LANGUAGE.md) (the same last column that `scripts/jargon-audit.mjs` reads, so the list
  a person reads is the list that is enforced), and holds the words to a reading level (grade 8 on average, no sentence over 25
  words).
- **The narrator** (`frontend/src/narrator/narrate.ts`) is a pure function from a run's events to story lines: what has just
  happened, why it matters, what is going on now, with a longer "Why?" for each. It makes no model call, quotes nothing an AI wrote
  (a test compares the Planner's reasons, the Attacker's guesses and the Crowd's feelings with the lines), and every number in a
  line must be in the run's events. It narrates the recorded example and the replay too, because it needs nothing but events.
  `components/narrator/` shows it: one large caption (at least 16 px; a line longer than 200 characters is set at 16 px so that its
  panel keeps the controls under it in view), "The story so far", "Who's who" and an optional read-aloud
  (`session/useReadAloud.ts`, the browser's own speech: nothing is sent anywhere). In the Plain view the story waits for each line
  to be read (`readMs` of each line, 2.5 to 6.5 seconds, held by `useRunSession.ts` through `revealDelay`); the Technical view keeps
  the beat it always had, so the judges' path is as long as it was.
- **The result** is a card anyone can read (`lib/result.ts`, `components/result/ResultCardView.tsx`): the verdict in words, what
  broke first with an example of what it could mean, the protections the plan ended with, what still breaks or was not tried, what
  Memory did, the limits and what to do next. The Results screen tells each round as a small story (`lib/roundStory.ts`). The
  card has a Markdown form the visitor can keep.
- **The Home for a newcomer** says what the product is in one sentence, why to trust it (a referee program, not an AI, in a
  practice world) and offers the one thing to press: "Watch an example", a single recorded world told by the narrator (under two
  minutes at reading pace, 95 to 113 seconds for the five worlds, said on the button). A first visit is offered a five-step tour in a line of the page
  (`components/shell/TourInvite.tsx`), and the tour itself (`Tour.tsx`) is loaded only when it is asked for. The choices of mode,
  who plays and Memory sit under Options in everyday words.
- **Errors and refusals** say what happened, whether anything was lost and the one thing to do next (`copy/errors.ts`,
  `lib/errors.ts`; a test fails for a server `code` that has no plain words, and a restart is told differently for a run, a case
  and a request to delete data).
- **The other screens** have plain forms of their own: the Vault ("What the app has learned", a Mine | Shared switch that draws
  the visitor's own bank beside the shared one), the Lab (a short, honest answer first, built from the same verdict data and never
  more than the evidence says; then what was measured, then the detail) and your own case (a plain composer, questions, card,
  report and Markdown). The Technical view of each is unchanged.

The gates that keep it true: the copy gate above, the narrator tests (an event kind without a line, a number not in the events, or
a model call fails them), the stranger-path test (`frontend/e2e/stranger.spec.ts`: from a first visit with nothing stored, in at
most two actions, to the example and its result card, at 390 and 1280 px, in plain, readable, large-enough words), the Plain gate
(`frontend/e2e/plain.spec.ts`: no banned term through the example of each of the five worlds, every control of the story panel in view
at every line of every example at 1280 x 720, axe at four widths) and the jargon
audit (`frontend/scripts/jargon-audit.mjs`), which drives every state in a real browser and lists every string a person can see
or hear.

## Deliberate limits

Only the supported domain catalog is executable. There is no arbitrary code
execution from model output, production load generation, claimed business ROI,
or unbounded agent workflow. More domains require new state models and invariant
tests, not just prompt text. Public mode gives a deployment per-visitor limits, memory isolation and an optional
owner code, but a single worker, no accounts and no operational job queue: a service for many users would need those.
