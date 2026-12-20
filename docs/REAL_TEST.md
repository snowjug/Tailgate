# Real test: Gemini and Hindsight, end to end

Label: **real model, single run, not a benchmark.** Phase 4 tested the whole product with a real model (Gemini, through its
OpenAI-compatible endpoint) and real Hindsight Cloud memory, through the API, through the UI in a real browser, and on the
running demo. The simulators are synthetic and the Verifier is the same deterministic Verifier as always; only the agents
and the memory are real. Nothing here is aggregated into a benchmark and nothing here is in the Lab's verdict: the Gemini
benchmark is protocol v3, which has its own pre-registration ([BENCHMARK_V3.md](BENCHMARK_V3.md)) and its own evidence folder,
and these single runs are not part of it.

Phase 5 then asked why real runs left failures unresolved and measured three changes to how real runs are orchestrated,
the **live profile**; it is the last section, [Phase 5](#phase-5-real-runs-that-resolve-what-they-find), and its records are
under [`results/real-test/phase5/`](../results/real-test/phase5/).

Every number below is the output of `python -m tailgate.realtest report`, computed from the records committed under
[`results/real-test/`](../results/real-test/): each session folder has the run records exactly as `GET /api/runs/{id}`
returned them, a `meta.json` (provider, models that answered, requests with status and latency, git revision, date) and a
`NOTE.md`; `ledger.jsonl` lists every counted request of the phase (time, model, outcome, duration and the backend's process id;
never a body or a key).
Percentiles are nearest rank, and with so few values a p95 is often the maximum. All dates are 2026-12-17 (the VM's clock).

## What was run

1. **Through the API** (`python -m tailgate.realtest run`): a throwaway backend posts the Studio's decisions to
   `POST /api/runs` and follows each run through `GET /api/runs/{id}`: e-commerce, then ticket booking, then DevOps, all with
   Memory ON on one throwaway Hindsight bank, then one e-commerce run with Memory OFF.
2. **A deliberately invalid key** (`python -m tailgate.realtest invalid-key`): a placeholder key in a throwaway process
   environment (the real key file was never touched).
3. **Through the UI** (`frontend/scripts/real-run.mjs`, Playwright, Chromium at 1280 x 720): the same four runs, each
   launched with the Studio's Launch button on a throwaway stack, with every state shot and read.
4. **The guided story on the running demo** (`STORY=1`, the Studio's Live story button): e-commerce, then ticket booking,
   which recalls what e-commerce stored. This is the only session that wrote to the demo's persistent bank `tailgate`; every
   other session that used a bank used a disposable `tg-test-real-...` one, and the tool confirmed it was deleted.

Agents were `gemini-3.5-flash-lite`, falling back to `gemini-3.1-flash-lite` and `gemini-flash-lite-latest` (the default
chain; `GEMINI_MODELS` changes it), with this app's own caps of 20 requests a minute and 400 a day (`GEMINI_RPM`,
`GEMINI_DAILY_CAP`; they are the app's, not Google's quota). Swarm narration was off, as the Studio sends it for any real
model.

## The numbers

### Sessions

| Session | Driven through | Started (UTC) | Code | Runs | Requests | Bank |
|---|---|---|---|---|---|---|
| API 18:01 (`gemini-20261217T1801Z`) | HTTP API | 2026-12-17 18:01 | `abb2dc3` | 4 | 34 | throwaway, deleted |
| wrong key 18:06 (`gemini-20261217T1806Z-invalid-key`) | HTTP API, a wrong key on purpose | 2026-12-17 18:06 | `abb2dc3` | 1 | 1 | none |
| browser 18:07 (`gemini-20261217T1807Z-ui`) | browser | 2026-12-17 18:07 | `ee72f9b` | 4 | 35 | throwaway, deleted |
| story 18:33 (`gemini-20261217T1833Z-demo-story`) | browser, Live story on the demo | 2026-12-17 18:33 | `496f824` | 2 | 12 | persistent `tailgate`, kept |

"Code" is the revision the session was summarized at. The browser session's backend and frontend were the code of `abb2dc3`:
between it and `ee72f9b` only `tailgate/realtest.py` changed under `tailgate/` and `frontend/src/`. The demo that played the
story had been restarted on `ee72f9b`; `496f824` changed only the test tooling and the docs.

### Runs

| Session | Run | Memory | Status | Rounds | Seconds | Requests | 200 / 503 / other | Models that answered | Hindsight calls | Failures found | Unresolved | Stored |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| API 18:01 | ecommerce-on | ON | completed | 3 | 52.2 | 10 | 6 / 4 / 0 | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` | 5 | 2 | none | 2 |
| API 18:01 | ticketing-on | ON | completed | 3 | 74.1 | 10 | 5 / 5 / 0 | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` | 6 | 3 | none | 3 |
| API 18:01 | devops-on | ON | completed | 3 | 62.2 | 8 | 5 / 3 / 0 | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` | 5 | 2 | none | 2 |
| API 18:01 | ecommerce-off | OFF | completed | 3 | 20.1 | 6 | 6 / 0 / 0 | `gemini-3.5-flash-lite` | 0 | 2 | none | 0 |
| browser 18:07 | ecommerce-on | ON | completed | 3 | 58.0 | 9 | 6 / 3 / 0 | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` | 5 | 2 | EC-LOAD-TIMEOUT | 2 |
| browser 18:07 | ticketing-on | ON | completed | 3 | 54.0 | 9 | 6 / 3 / 0 | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` | 6 | 3 | none | 3 |
| browser 18:07 | devops-on | ON | completed | 3 | 54.0 | 8 | 6 / 2 / 0 | `gemini-3.5-flash-lite` | 5 | 2 | DO-STALE-LEASE | 2 |
| browser 18:07 | ecommerce-off | OFF | completed | 3 | 36.0 | 9 | 7 / 2 / 0 | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` | 0 | 2 | none | 0 |
| story 18:33 | story-1-ecommerce | ON | completed | 3 | 57.0 | 7 | 6 / 1 / 0 | `gemini-3.5-flash-lite` | 5 | 2 | EC-LOAD-TIMEOUT, EC-RESERVATION-EXPIRY | 2 |
| story 18:33 | story-2-ticketing | ON | completed | 3 | 41.0 | 5 | 4 / 1 / 0 | `gemini-3.5-flash-lite` | 5 | 2 | none | 2 |

"Seconds" is wall-clock from launch to the run's end as the driver saw it. "Requests" are the ledger lines of the run's own
backend between its start and its end.

### Requests to the model

|  | Requests | Answered (200) | 503 | Other | p50 s | p95 s | max s | Answers p50 s | Answers p95 s | Answers max s |
|---|---|---|---|---|---|---|---|---|---|---|
| API 18:01 | 34 | 22 | 12 | 0 | 1.782 | 10.638 | 21.551 | 4.785 | 10.638 | 21.551 |
| wrong key 18:06 | 1 | 0 | 0 | 1 | 0.388 | 0.388 | 0.388 | n/a | n/a | n/a |
| browser 18:07 | 35 | 25 | 10 | 0 | 3.205 | 7.577 | 9.722 | 4.108 | 7.577 | 9.722 |
| story 18:33 | 12 | 10 | 2 | 0 | 2.865 | 8.013 | 8.013 | 2.865 | 8.013 | 8.013 |
| **all saved sessions** | 82 | 57 | 24 | 1 | 2.84 | 8.508 | 21.551 | 4.139 | 9.92 | 21.551 |

By the model that was asked:

| Model | Requests | Answered (200) | 503 | Other | p50 s | p95 s | max s | Answers p50 s | Answers p95 s | Answers max s |
|---|---|---|---|---|---|---|---|---|---|---|
| `gemini-3.1-flash-lite` | 7 | 7 | 0 | 0 | 1.546 | 8.508 | 8.508 | 1.546 | 8.508 | 8.508 |
| `gemini-3.5-flash-lite` | 75 | 50 | 24 | 1 | 3.205 | 9.722 | 21.551 | 4.22 | 9.92 | 21.551 |

After a 503, the next request of the same run went to:

|  | Answered (200) | Not answered |
|---|---|---|
| the same model | 10 | 7 |
| the next model | 7 | 0 |

### Whole runs and Hindsight calls

Whole runs (n = 10): p50 54 s, p95 74.1 s, max 74.1 s.

| Hindsight call | Calls | Failed | p50 s | p95 s | max s |
|---|---|---|---|---|---|
| `create_bank` | 8 | 0 | 1.888 | 4.014 | 4.014 |
| `recall` | 8 | 0 | 0.671 | 1.869 | 1.869 |
| `reflect` | 8 | 0 | 8.063 | 12.132 | 12.132 |
| `retain` | 18 | 0 | 3.923 | 5.355 | 5.355 |

### Every counted request of the phase

`ledger.jsonl` lists 123 requests, each with its time, model, outcome and duration (never a body or a key). 82 of them belong to the saved sessions above; the other 41 were sent outside them.

|  | Requests | Answered (200) | 503 | Other | p50 s | p95 s | max s | Answers p50 s | Answers p95 s | Answers max s | By outcome |
|---|---|---|---|---|---|---|---|---|---|---|---|
| all | 123 | 84 | 29 | 10 | 2.592 | 10.638 | 67.92 | 3.65 | 9.722 | 51.565 | 200 x84, 503 x29, 400 x5, 404 x3, ReadTimeout x2 |
| outside the sessions: probes and live tests | 34 | 20 | 5 | 9 | 1.659 | 60.062 | 67.92 | 3.46 | 9.575 | 51.565 | 200 x20, 503 x5, 400 x4, 404 x3, ReadTimeout x2 |
| outside the sessions: later checks | 7 | 7 | 0 | 0 | 1.091 | 8.524 | 8.524 | 1.091 | 8.524 | 8.524 | 200 x7 |

The phase's budget was about 250 requests. The 34 probes and live tests were sent before the sessions (the ledger did not
record a process id yet): 7 of them were deliberate errors (a field the endpoint refuses, a model that does not exist). The 7
later requests are one Memory OFF run through a fresh clone's own backend, the literal Getting-started check in
`docs/PROGRESS.md`; its record was not kept.

## What the runs showed

* **Every run completed with no recorded error** (10 of 10; "clean" means `completed` and an empty `errors`). The Verifier
  executed every check the agents chose, and a lesson was stored only for a failure it had executed (18 `retain` calls, none
  failed).
* **Failures were not always fixed.** Of the 8 Memory ON runs, 3 ended with at least one failure still unresolved after the
  three rounds (the table's Unresolved column); both Memory OFF runs fixed everything. The UI says so plainly: "Run complete
  · plan v4 passes 1 of 2 executed checks", "1 unresolved", "Not a guarantee". These are single runs from different
  sessions, so they say nothing about whether memory helps; that is what a pre-registered benchmark is for, and none was run
  with Gemini. Nothing was tuned or re-run to change them, and no run was dropped: every run of every session is committed.
* **The story's second chapter reused memory.** Ticket booking recalled lessons from the persistent bank, and the Battle
  Room names where they came from and how many matched a test in the run ("E-commerce · 2/3" in the screenshot below). The
  bank went from 14 to 18 verified lessons and 24 to 28 observations (`bank-before.json` and `bank-after.json` in the story
  folder are the raw `GET /api/memory/bank` answers); the four new lessons have the same document ids as the ones the
  throwaway banks stored, because the same executed failure always maps to the same document.
* **The invalid key ended cleanly.** One request (HTTP 400) and the run ended `failed` with one message, "run: Gemini
  rejected the API key (HTTP 400); check GEMINI_API_KEY and restart the backend". The backend kept answering, a scripted run
  completed right afterwards, and the placeholder appeared in no record and no log (all five checks in
  `gemini-20261217T1806Z-invalid-key/meta.json`).
* **The browser saw no console or page error** in any of the six runs it drove, and the Arena, Battle Room and Vault carried
  a "Real model" badge (Memory OFF runs have no Vault shot).

| Studio, Real model chosen | Battle Room after the story's ticket booking |
|---|---|
| ![The Studio with the real model chosen](../results/real-test/gemini-20261217T1807Z-ui/screens/ecommerce-on-1-studio.jpg) | ![The Battle Room, memory transferred](../results/real-test/gemini-20261217T1833Z-demo-story/screens/story-5-battle.jpg) |
| **A run that left a failure unresolved** | **The Vault on the persistent bank after the story** |
| ![The Battle Room with one unresolved failure](../results/real-test/gemini-20261217T1807Z-ui/screens/ecommerce-on-4-battle.jpg) | ![The Memory Vault, persistent bank](../results/real-test/gemini-20261217T1833Z-demo-story/screens/story-6-vault.jpg) |

## What failed, and what was done

Found before the sessions, by probing the real endpoint through the limiter (every probe is in `ledger.jsonl`), and fixed in
`0731698`:

* Only one of two system messages reaches the model, so the two are merged into one (with two, the prompt-token count fell
  from 308 to 236 and the model answered in a schema of its own).
* `seed` is a 400 and is never sent for Gemini; `reasoning_effort` is accepted but did nothing for these models.
* Latency is bimodal. Of the 27 probe requests that were not deliberate errors, 20 were answered (19 in 0.9 to 9.6 s, one in
  51.6 s), 2 sat until the 60 s read timeout and 5 were a 503 (the last table above), so Gemini now has a 30 s timeout and
  hands over to the next model after two failed attempts.

Found by a real browser before the sessions, fixed in `f7b09be`: the faded model name inside the Real model label stacked
above the invisible radio input, so a click on the middle of the control hit the text and Playwright refused it
(`pointer-events: none`).

Found during the sessions:

* **503 "high demand" on the first model.** 24 of the 75 requests to `gemini-3.5-flash-lite` (the table above); none
  failed a run. After a first 503 the retry on the same model was answered 10 times and was a 503 again 7 times, and
  `gemini-3.1-flash-lite` answered all 7 hand-overs. The cost is requests: 24 of the 82 in saved sessions were 503s, and they
  count against the cap. The default chain and the two attempts per model were left as they are: the sample is small, and
  reordering the chain to look better on it would be tuning.
* **The browser script shot the Memory Vault's loading outline**, because it waited 2.5 s and reading a real bank takes
  longer. The three Vault shots of the browser session still show that outline (`*-5-vault.jpg`); the script now waits for
  the constellation (`ee72f9b`), and `vault-live.jpg` is the same page shot afterwards.
* **A bug in the new summary tool**, found by its own test before it was used on a session: it counted a backend's requests
  only up to the current time (`ee72f9b`).

No product bug turned up in the sessions themselves. No prompt and no JSON instruction was changed to make Gemini work: only
the request is shaped for the endpoint (one merged system message, no `seed`, `max_completion_tokens`, the timeout and
attempts). The frozen Groq protocols v1 and v2 were not touched: nothing under `tailgate/agents/`, `tailgate/protocol.py` or
the benchmark evidence changed since Phase 3, `tests/test_wire_golden.py` pins the Groq client's request bytes against
digests taken before the refactor, and both evidence folders still pass
`python -m tailgate.benchmark --evidence <id> --validate`.

## What still fails, and the limits

* **A real 429 was never seen in Phase 4.** (Phase 5 saw six, below: three on the primary model, which the client waited
  out as designed, and three on a model this key has no quota for.) In Phase 4 the per-minute and daily
  limits were this app's own counters, and the handling of Google's own 429 (`retryDelay`, a per-day quota that resets at
  midnight Pacific) followed Google's documented error format and was tested only against a stand-in for it.
* **Three of the eight Memory ON runs left failures unresolved.** That is the model's play on these synthetic worlds, not
  something the product hides. Phase 4 did not investigate why; [Phase 5](#phase-5-real-runs-that-resolve-what-they-find)
  did, on Memory OFF runs of the same orchestration, and found three causes in the orchestration rather than in the model
  alone.
* **One model family**, and in practice one model: `gemini-3.1-flash-lite` answered only as the fallback (7 requests), and the
  `-latest` alias answered once, in a probe.
* **Single runs.** Each cell above is one run; the figures are descriptive, from one VM and one network at one time of day
  (the 503 rate will vary), and they are not a sample of anything.
* **Synthetic simulators.** A passing check means the plan survived this simulator's executed test, never that a real
  system would.
* **Not tried:** two real runs at once, a long soak, a phone-width real run (the phone layouts are covered by the mocked
  browser tests), and any browser but Chromium.

## Reproduce

```bash
python -m tailgate.realtest run --out results/real-test/<id>                 # API: 3 worlds with Memory ON, then Memory OFF
python -m tailgate.realtest invalid-key --out results/real-test/<id>-invalid-key
python -m tailgate.realtest serve                                            # a throwaway stack: note its URL, bank and pid
(cd frontend && TAILGATE_API=<that url> TAILGATE_PORT=5174 npx vite --host 127.0.0.1 --port 5174 --strictPort)
TAILGATE_URL=http://127.0.0.1:5174 OUT=/tmp/real-ui node frontend/scripts/real-run.mjs
python -m tailgate.realtest ui --records /tmp/real-ui --pid <pid> --bank <bank> --out results/real-test/<id>-ui
STORY=1 TAILGATE_URL=http://localhost:5173 OUT=/tmp/real-story node frontend/scripts/real-run.mjs   # on the running demo
python -m tailgate.realtest report                                           # the tables above
```

Each real run costs 5 to 10 Gemini requests. `python -m pytest -m live` sends at most 6 per test.

## Phase 5: real runs that resolve what they find

Label: **real model, single runs, descriptive, not a benchmark.** The owner's assistant sent four runs to `POST /api/runs`
(`gemini-3.5-flash-lite`, Memory OFF, Swarm and reflection off, 3 rounds of at most 2 tests). All four `completed`, and
two e-commerce runs fixed none of the failures they found. Phase 4 had reported "3 of 8 Memory ON runs left a failure
unresolved" and had not asked why. This section is the answer, three changes that follow from it (the **live profile**,
`tailgate/live.py`), and a measurement of them with the request budget of the phase (at most 100 Gemini requests; 94 were
spent, see the ledger). Nothing here is a benchmark: a run with any lever is refused as benchmark evidence by
`validate_pair`, the standard orchestration is byte-identical to before (the Groq wire digests, the protocol pin and both
frozen evidence folders still pass), and the Lab does not show these runs.

Every table below is the output of `python -m tailgate.realtest live-report`, computed from the records under
[`results/real-test/phase5/`](../results/real-test/phase5/): each session folder has the run records as the API returned them,
and a `meta.json` (arm, levers, code revision, every run's requests). `probes/` holds the replayed states and the quota
probes, and `ledger.jsonl` lists the 94 requests counted from the start of the phase (time, model, outcome, duration, process
id; never a body or a key).

### Why real runs left failures unresolved

Read from the four baseline records (`baseline-owner-20261218T0404Z`), and consistent with Phase 4's records:

1. **The Nemesis re-attacks tests that already ran.** The orchestrator re-runs every executed test after each revision, so
   choosing one again spends an attack slot without exploring. Both e-commerce runs picked `EC-LOAD-TIMEOUT` and
   `EC-RESERVATION-EXPIRY` in all three rounds (4 re-selections each) and never ran `EC-DUPLICATE-CALLBACK`; the ticketing run
   never ran `TK-CANCEL-BOOK-RACE`, and the DevOps run never ran `DO-ARTIFACT-NO-RECORD`. This is the pathology benchmark v1
   showed, and v2's change C1 (a sentence in the Nemesis instructions) is aimed at it.
2. **A revision after a repeated failure can be empty.** In rounds 2 and 3 of both e-commerce runs the Strategist returned
   the plan it had, with the rationale "Preserve existing countermeasures. The current plan already includes all catalog
   countermeasures necessary to handle load and consistency without adding unrelated costs.", while both tests were still
   failing. The five countermeasures it had chosen in round 1 held neither `capacity_increase` nor `reservation_validation`,
   which the Verifier needs for those two tests (`REQUIRED_FIXES`, never shown to a model).
3. **A failure the revision did not fix is not shown again.** The Strategist is shown only the failures of the round's own
   attack. In the DevOps run `DO-RETRIED-JOB` failed in round 2, the revision did not fix it, the round-3 attack chose other
   tests, and the round-3 revision never saw it again, so it ended unresolved.

### The live profile

A `Decision` has `live`, a list of levers, empty by default and recorded in the run's `request`. `POST /api/runs` gives a
Gemini run all three when it does not name its own (a client sends `"live": []` for the standard orchestration);
`/api/health` reports them as `live_levers`. Only Gemini was measured, so Groq runs, the scripted provider and every
benchmark get none.

| Lever | What it changes | Where |
|---|---|---|
| `fresh_tests` | The Nemesis is told, in the sentence of protocol v2, that executed tests are re-run automatically, so it should choose tests that have not run yet | `agents/nemesis.py` |
| `revision_repair` | When a revision adds no countermeasure after an executed failure, the Strategist is asked once more with the failing evidence and the names of the catalog countermeasures not yet in the plan. The request carries only that plain list and never says which of them fixes which failure (a test pins its shape) | `agents/strategist.py` |
| `carry_failures` | The Strategist is also shown every failure the latest regression still fails, so a failure the Nemesis stopped re-attacking is not forgotten | `orchestrator.py` |

The brief's third lever (a stronger model for the Strategist) and fourth (more rounds) are not built, see below.
`carry_failures` is not in the brief's list: it is the fix for cause 3.

### How it was measured

* **Model and settings.** `gemini-3.5-flash-lite` (the fallback `gemini-3.1-flash-lite` answered one request), Memory OFF,
  Swarm and reflection off, protocol `v1` (temperature 0), seed 42, up to 3 rounds of at most 2 tests. Every arm sent its
  runs through `POST /api/runs` of a throwaway backend, exactly like the baseline's four.
* **Cases.** `ecommerce-a` (twice), `ticketing-a` and `devops-a` are the four requests the owner's assistant sent, so each arm
  can be compared with the baseline run for run. `ecommerce-b`, `ticketing-b` and `devops-b` are one further decision per
  world (their text is in `realtest.LIVE_CASES`), written before any lever was tried. **The brief asked for two more per world;
  the 100-request budget paid for one.**
* **Arms.** `baseline` (the four records above, plus the three further cases run on the code at `6883c9a` with no lever),
  `lever1` (only `fresh_tests`, the four cases) and `live-all-levers` (all three levers; the four cases and the three further
  ones). **The levers `revision_repair` and `carry_failures` were measured together in whole runs**, and `revision_repair`
  also on its own on recorded states (the probes below): a separate arm for each would have cost about 25 more requests each.
* **Provenance.** Every arm ran from a clean tree, `c0959fa` or `6883c9a`. The baseline's four ran on the demo backend at the
  code of `1103782`; the standard orchestration of today's code sends the same requests (the wire digests pin them).
* **Load.** The VM also ran another project's renders (load average 7 to 12), so wall-clock seconds are not a speed measurement,
  and three of the longest runs include a wait for Google's per-minute limit (the `Waited s` column).

### The runs

**Arms** (the session folders are under `results/real-test/phase5/`; "Requests counted" is the limiter's counter over the session):

| Arm | Levers | Session | Started (UTC) | Code | Runs | Requests counted |
|---|---|---|---|---|---|---|
| baseline | none | `baseline-owner-20261218T0404Z` | 2026-12-18 04:04 | `1103782` | 4 | 23 |
| baseline | none | `baseline-holdout-20261218T0509Z` | 2026-12-18 05:10 | `6883c9a` | 3 | 17 |
| lever1 | `fresh_tests` | `lever1-20261218T0500Z` | 2026-12-18 05:00 | `c0959fa` | 4 | 22 |
| live-all-levers | `fresh_tests`, `revision_repair`, `carry_failures` | `live-all-20261218T0503Z` | 2026-12-18 05:03 | `c0959fa` | 4 | 24 |
| live-all-levers | `fresh_tests`, `revision_repair`, `carry_failures` | `live-all-holdout-20261218T0510Z` | 2026-12-18 05:11 | `6883c9a` | 3 | 23 |

**Every run**, failures included ("Executed" counts distinct catalog tests that ran, "Found" the failures the Verifier
proved, "Fixed" those that pass in the final regression, "Re-selected" tests chosen again in a later round, "Empty
revisions" revisions that added no countermeasure, "Repairs" the second asks and the countermeasures they added):

| Arm | Run | Status | Rounds | Requests | Seconds | Waited s | Executed | Found | Fixed | Unresolved | Untested | Re-selected | Empty revisions | Repairs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | ecommerce-a | completed | 3 | 6 | 11.5 | 0 | 2 | 2 | 0 | EC-LOAD-TIMEOUT, EC-RESERVATION-EXPIRY | EC-DUPLICATE-CALLBACK | 4 | 2 | 0 (+0) |
| baseline | ecommerce-a-r2 | completed | 3 | 6 | 20.4 | 0 | 2 | 2 | 0 | EC-LOAD-TIMEOUT, EC-RESERVATION-EXPIRY | EC-DUPLICATE-CALLBACK | 4 | 2 | 0 (+0) |
| baseline | ticketing-a | completed | 3 | 4 | 19.2 | 0 | 4 | 2 | 2 | none | TK-CANCEL-BOOK-RACE | 2 | 0 | 0 (+0) |
| baseline | devops-a | completed | 3 | 7 | 20.3 | 0 | 4 | 4 | 3 | DO-RETRIED-JOB | DO-ARTIFACT-NO-RECORD | 2 | 0 | 0 (+0) |
| baseline | ecommerce-b | completed | 3 | 6 | 16.5 | 0 | 2 | 2 | 2 | none | EC-DUPLICATE-CALLBACK | 4 | 0 | 0 (+0) |
| baseline | ticketing-b | completed | 3 | 6 | 10.2 | 0 | 4 | 3 | 3 | none | TK-CANCEL-BOOK-RACE | 2 | 0 | 0 (+0) |
| baseline | devops-b | completed | 3 | 5 | 8.1 | 0 | 2 | 2 | 2 | none | DO-RETRIED-JOB, DO-ENV-CLAIM, DO-ARTIFACT-NO-RECORD | 4 | 0 | 0 (+0) |
| lever1 | ecommerce-a | completed | 3 | 5 | 14.4 | 0 | 3 | 2 | 2 | none | none | 2 | 0 | 0 (+0) |
| lever1 | ecommerce-a-r2 | completed | 3 | 6 | 16.2 | 0 | 3 | 3 | 3 | none | none | 2 | 0 | 0 (+0) |
| lever1 | ticketing-a | completed | 3 | 4 | 6.1 | 0 | 5 | 2 | 2 | none | none | 0 | 0 | 0 (+0) |
| lever1 | devops-a | completed | 3 | 7 | 60.8 | 47 | 5 | 4 | 1 | DO-ARTIFACT-NO-RECORD, DO-STALE-LEASE, DO-RETRIED-JOB | none | 0 | 0 | 0 (+0) |
| live-all-levers | ecommerce-a | completed | 3 | 6 | 20.4 | 0 | 3 | 3 | 3 | none | none | 2 | 0 | 0 (+0) |
| live-all-levers | ecommerce-a-r2 | completed | 3 | 7 | 18.4 | 0 | 3 | 3 | 3 | none | none | 2 | 0 | 0 (+0) |
| live-all-levers | ticketing-a | completed | 3 | 5 | 48.8 | 41 | 5 | 2 | 2 | none | none | 0 | 0 | 0 (+0) |
| live-all-levers | devops-a | completed | 3 | 6 | 12.3 | 0 | 5 | 4 | 3 | DO-STALE-LEASE | none | 0 | 0 | 0 (+0) |
| live-all-levers | ecommerce-b | completed | 3 | 6 | 16.3 | 0 | 3 | 3 | 3 | none | none | 2 | 0 | 0 (+0) |
| live-all-levers | ticketing-b | completed | 3 | 8 | 48.4 | 33 | 5 | 4 | 3 | TK-PAID-NO-SEAT | none | 0 | 0 | 0 (+0) |
| live-all-levers | devops-b | completed | 3 | 9 | 14.2 | 0 | 4 | 3 | 3 | none | DO-RETRIED-JOB | 2 | 0 | 0 (+0) |

**Per arm, every run**

| Arm | Runs | Completed | Runs with nothing unresolved | Failures left unresolved | Failures fixed of found | Tests executed (mean) | Untested (total) | Re-selected (total) | Empty revisions | Repairs (countermeasures added) | Requests (mean) | Seconds (mean) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 7 | 7 | 4 | 5 | 12 of 17 | 2.9 | 9 | 22 | 4 | 0 (0) | 5.7 | 15.2 |
| lever1 | 4 | 4 | 3 | 3 | 8 of 11 | 4.0 | 0 | 4 | 0 | 0 (0) | 5.5 | 24.4 |
| live-all-levers | 7 | 7 | 5 | 2 | 20 of 22 | 4.0 | 1 | 8 | 0 | 0 (0) | 6.7 | 25.5 |

**Per arm, the same cases as the baseline's four** (`ecommerce-a` twice, `ticketing-a`, `devops-a`)

| Arm | Runs | Completed | Runs with nothing unresolved | Failures left unresolved | Failures fixed of found | Tests executed (mean) | Untested (total) | Re-selected (total) | Empty revisions | Repairs (countermeasures added) | Requests (mean) | Seconds (mean) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 4 | 4 | 1 | 5 | 5 of 10 | 3.0 | 4 | 12 | 4 | 0 (0) | 5.8 | 17.9 |
| lever1 | 4 | 4 | 3 | 3 | 8 of 11 | 4.0 | 0 | 4 | 0 | 0 (0) | 5.5 | 24.4 |
| live-all-levers | 4 | 4 | 3 | 1 | 11 of 12 | 4.0 | 0 | 4 | 0 | 0 (0) | 6.0 | 25.0 |

**Per arm, the three further cases** (`ecommerce-b`, `ticketing-b`, `devops-b`)

| Arm | Runs | Completed | Runs with nothing unresolved | Failures left unresolved | Failures fixed of found | Tests executed (mean) | Untested (total) | Re-selected (total) | Empty revisions | Repairs (countermeasures added) | Requests (mean) | Seconds (mean) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 3 | 3 | 3 | 0 | 7 of 7 | 2.7 | 5 | 10 | 0 | 0 (0) | 5.7 | 11.6 |
| live-all-levers | 3 | 3 | 2 | 1 | 9 of 10 | 4.0 | 1 | 4 | 0 | 0 (0) | 7.7 | 26.3 |

**Probes: the Strategist asked again from recorded states** (one request each; the plan that comes back is only executed by
the Verifier, never fed into a run)

| Probe | Mode | Asked | State | Answered by | Seconds | Requests | Added | Failing tests now passing |
|---|---|---|---|---|---|---|---|---|
| `repair-empty-revisions` | repair | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest` | `ecommerce-a:2` | `gemini-3.5-flash-lite` | 2.6 | 1 | `capacity_increase` | 1 of 2 |
| `repair-empty-revisions` | repair | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest` | `ecommerce-a:3` | `gemini-3.5-flash-lite` | 2.5 | 1 | `capacity_increase`, `reservation_validation` | 2 of 2 |
| `repair-empty-revisions` | repair | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest` | `ecommerce-a-r2:2` | `gemini-3.5-flash-lite` | 2.4 | 1 | `capacity_increase`, `dedupe_events` | 1 of 2 |
| `repair-empty-revisions` | repair | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest` | `ecommerce-a-r2:3` | `gemini-3.5-flash-lite` | 4.5 | 2 | `capacity_increase`, `reservation_validation` | 2 of 2 |

**Quota probe: one request about a model**

| Model | HTTP | Status | Quotas violated | All of them this model's | Retry delay s | Requests |
|---|---|---|---|---|---|---|
| `gemini-3.1-pro-preview` | 429 | RESOURCE_EXHAUSTED | `GenerateContentInputTokensPerModelPerDay-FreeTier`<br>`GenerateRequestsPerDayPerProjectPerModel-FreeTier`<br>`GenerateRequestsPerMinutePerProjectPerModel-FreeTier`<br>`GenerateContentInputTokensPerModelPerMinute-FreeTier` | yes | 9443.0 | 1 |

### What the numbers say

On the baseline's four cases (n = 4 per arm, one run each):

| | baseline | `fresh_tests` | all three levers |
|---|---|---|---|
| Runs with nothing unresolved | 1 of 4 | 3 of 4 | 3 of 4 |
| Failures left unresolved | 5 | 3 | 1 |
| Failures fixed, of those found | 5 of 10 | 8 of 11 | 11 of 12 |
| Catalog tests never executed | 4 | 0 | 0 |
| Tests re-selected | 12 | 4 | 4 |
| Empty revisions | 4 | 0 | 0 |

On the three further cases (n = 3 per arm): the baseline left nothing unresolved but never executed 5 of the 13 catalog tests
in those worlds (8 executed); the full profile executed 12 of 13, fixed 9 of the 10 failures it found, and left one
(`TK-PAID-NO-SEAT`) unresolved and one test (`DO-RETRIED-JOB`) unexecuted. Over all seven cases the full profile executed 28 of
29 catalog tests against 20, and fixed 20 of the 22 failures it found against 12 of 17; it used more requests (6.7 a run against
5.7).

What that supports, and what it does not:

* The baseline's "nothing unresolved" on the further cases is mostly a smaller search: it fixed what it found because it found
  less. The measure that matters is failures found and fixed together with tests executed, and on that the live profile looked
  at nearly the whole catalog and fixed most of what the Verifier proved.
* `fresh_tests` alone fixed more than the baseline but made DevOps worse (1 of 4 fixed against 3 of 4): with a fresh test each
  round, a failure the revision did not fix is never looked at again (cause 3). That is the case for `carry_failures`, and the
  next arm did fix more (11 of 12). The two cannot be separated in whole runs: `revision_repair` never triggered in the 7 runs
  that had it (and no empty revision occurred in the 4 `fresh_tests` runs either), because once the Nemesis stopped
  re-attacking, the Strategist stopped answering with an unchanged plan. So the step from `lever1` to `live-all-levers` is
  `carry_failures`, or noise.
* **No claim of significance.** One run per cell, 3 to 4 per arm, one model, synthetic simulators. Gemini at temperature 0 is
  not deterministic: the two baseline e-commerce runs ended alike, but the two `lever1` ones did not.
* Two failures were left unresolved in 7 runs with all three levers, and in both a carried failure was shown to the Strategist
  and not fixed: `DO-STALE-LEASE` needs three countermeasures and the model added one per round, and `TK-PAID-NO-SEAT` was
  answered with `idempotency_keys`. The Strategist's instruction is the frozen "add only the fewest that the failures justify".
  Changing it would be iterating prompts in search of a number, which the brief rules out.

### Lever by lever

1. **`fresh_tests`: helps.** Re-selected tests 12 to 4, never-executed tests 4 to 0, runs with nothing unresolved 1 to 3 of 4;
   but a worse DevOps run, as above.
2. **`revision_repair`: helps where it triggers, and in whole runs it never triggered.** The four recorded empty-revision
   states (rounds 2 and 3 of both baseline e-commerce runs) were replayed with the repair, one request each (five were
   counted: one was retried). Every answer added `capacity_increase`; two added `reservation_validation` as well, and then both
   failing tests pass (executed by the Verifier); one added only `capacity_increase` and one `dedupe_events` besides, and in
   those one test passes. The recorded empty revisions fixed none of the 2 tests. The four states are one situation (the same
   five-countermeasure plan and the same two failing tests) taken from two runs, so they are four samples of it, not four
   independent trials.
3. **`carry_failures`: probably helps, not separable** (above).
4. **A stronger Strategist: not built, and not measurable here.** `gemini-3.1-pro-preview` answers HTTP 429
   `RESOURCE_EXHAUSTED` on this key for four per-model free-tier quotas at once (the quota probe: every violated quota names
   model `gemini-3.1-pro`; retry delay 9443 s, the next midnight Pacific). The brief reports `gemini-3.6-flash` at 40 s and a
   60 s timeout for `gemini-3.5-flash` (the owner's assistant's probes, not repeated here); against the 20 s a step may take,
   no candidate qualifies. `GEMINI_STRATEGIST_MODELS` does not exist.
5. **More rounds: not tried.** `Decision.max_rounds` is capped at 3 by the orchestrator budget and every screen assumes it,
   and the request budget went to levers 1 to 3.

### What failed, and what is still not known

* **The first real 429s.** Three on the primary model, each at the 17th to 19th request within a minute (this app's own cap is
  20 a minute): the client waited the retry delay Google sent (33, 41 and 47 s, the `waiting` events), the next request was
  answered, and all three runs completed, so the handling that Phase 4 could only test against a stand-in works against the
  real endpoint. It suggests that Google's per-minute limit for this model on this key is below the default `GEMINI_RPM` of 20,
  but the body of those answers was not recorded (the client keeps no body), so which quota was hit is not known, and a lower
  `GEMINI_RPM` was not tried; the default was not changed. Three more on the pro model (below). 7 of the 94 requests were a 503
  (Phase 4: 24 of 82).
* **A per-model quota walls the whole key.** My first attempt at the stronger-model probe asked for `gemini-3.1-pro-preview`
  through the ordinary client. Its 429 was read as a daily wall, and the shared limiter was blocked for every model and every
  process until midnight Pacific (about 2.7 hours, 9,753 s left when I cleared it). I stopped my probe by its process id and
  cleared the block through the limiter's own locked API about four minutes later; the ledger shows no request from the demo
  backend in that window, and its health showed no wait afterwards. The behaviour is the documented one ("a daily wall is a
  pause, never a silent fallback"), but Google's quotas are per model, so a model without quota in `GEMINI_MODELS` would pause
  every run until the reset. Not changed here: it is a design decision for the owner. `quota-probe` asks one model one question
  around the client, so it cannot do that.
* **The hold-out is smaller than asked** (one further case per world, not two), and `revision_repair` and `carry_failures`
  were not measured one at a time in whole runs.
* **The baseline's four runs** were produced by the demo backend, and Phase 4's Memory ON runs were not repeated: the causes
  above were found on Memory OFF runs of the same orchestration.
* **Not a benchmark.** The live profile would need its own pre-registered protocol to claim an improvement; nothing here is in
  the Lab's verdict.

### Reproduce

```bash
python -m tailgate.realtest adopt --arm baseline --pid <demo pid> --revision <sha> --out results/real-test/phase5/<session> \
    ecommerce-a=<run id> ticketing-a=<run id> devops-a=<run id>          # runs the demo backend already made
python -m tailgate.realtest live --arm lever1 --levers fresh_tests --cases ecommerce-a,ecommerce-a-r2,ticketing-a,devops-a \
    --stop-at <counter + budget> --out results/real-test/phase5/<session>
python -m tailgate.realtest live --arm live-all-levers --levers fresh_tests,revision_repair,carry_failures \
    --cases ecommerce-b,ticketing-b,devops-b --stop-at <counter + budget> --out results/real-test/phase5/<session>
python -m tailgate.realtest probe --session <baseline session> --mode repair ecommerce-a:2 ecommerce-a:3 \
    --out results/real-test/phase5/probes/<name>.json
python -m tailgate.realtest quota-probe --model gemini-3.1-pro-preview --out results/real-test/phase5/probes/<name>.json
python -m tailgate.realtest live-report                                  # the tables above
```

`--stop-at` stops a session before a run that would pass the budget; the limiter's counter (`runs/gemini-quota.json`) is the
source of truth. Each whole run costs 4 to 9 requests.

## Phase 6: the production stack, and Memory Off, On and Both

Label: **real model, single runs, not benchmarks.** Phase 6 put the product behind nginx on a public-mode server and ran it
there, from the Home in a real browser, with the real model and real memory. The records are under
[`results/real-test/phase6/`](../results/real-test/phase6/), each with a `NOTE.md` that says exactly what was run:

| Folder | What it shows |
|---|---|
| `visitor-bank-probe/` | The cost of a disposable per-visitor Hindsight bank (create, recall, retain, reflect, delete: 0.5 to 8.6 seconds a call, none failed in 24 calls) |
| `smoke/` | `deploy/smoke.sh` through nginx: 45 of 45 checks |
| `real-through-edge/` | One Gemini run from the Home through nginx to the unit (7 requests, Memory OFF) |
| `restart-mid-run/` | The unit restarted four seconds after Launch: the page kept asking, showed the interrupted banner, Resume completed the run |
| `memory-off/`, `memory-on/`, `memory-both/` | One run per Memory choice from the Home: 6 requests (OFF, "Memory OFF, nothing recalled"), 5 requests (ON, "Memory ON, recalled 18, stored 3") and a pair of 7 and 10 requests, whose page said "Memory ON did worse here: 2 checks still failing against 0 without memory" |

A visitor's Memory ON run reads the curated bank without writing to it and stores only in a bank of its own: after those
runs, which stored six lessons, the curated bank still reported 18 lessons and 28 observations. The pair is one pair of runs
and the page says so; it is not evidence about memory. The benchmarks are in [BENCHMARK.md](BENCHMARK.md),
[BENCHMARK_V2.md](BENCHMARK_V2.md) and [BENCHMARK_V3.md](BENCHMARK_V3.md).

## Phase 8: your own case, on the public site

Label: **real model, single runs, not benchmarks.** Phase 8 added the gate "Your own case" to the Studio: the visitor
writes a case in plain words, a Case Analyst reads it, the card shows the reading, the run attacks the closest world, and the
case report says what was proved, mapped and supposed. These are four cases written for the test (the companies are
invented), each driven from the Home of the public site in a real browser (Playwright, Chromium 1280 x 720) through
`https://tailgate-live.centralindia.cloudapp.azure.com` to the unit `tailgate-api` running commit `cc6e34d9b4e4`, with the
real model (`gemini-3.5-flash-lite`) and, for the three runs, Memory ON. The driver is
[`frontend/scripts/live-case.mjs`](../frontend/scripts/live-case.mjs); it took the first suggested answer to the first two
questions, so the answers are the test's, not an operator's. Each folder under
[`results/real-test/phase8/`](../results/real-test/phase8/) has a `NOTE.md` that says exactly what was proved and what was not:

| Folder | World, fit | Rounds | Requests | What it showed |
|---|---|---|---|---|
| `hospital-beds/` | ticket booking, partial | 2 | 5 (1 reading, 4 run) | Two of three failure classes tested and fixed in the simulator; capacity overload named in the report as not tested |
| `bank-transfer/` | e-commerce, strong | 3 | 7 (1 reading, 6 run) | Both classes tested; the plan that held has six countermeasures and the run does not say which mattered |
| `food-dispatch/` | ticket booking, partial | 1 | 3 (1 reading, 2 run) | Two classes tested; the owner's question, what breaks first under load, is not answered and the report says so |
| `loan-screening/` | DevOps (closest), weak | none | 2 (a 503, then a 200) | A case no simulator models: the card says "No simulator fits well" and offers "Run the closest simulator anyway"; nothing was run |
| `smoke/` | | | | `deploy/smoke.sh` on the unit alone, 36 of 36 checks, then through nginx on the public name, 54 of 54; after deploy 2 (commit `0b0f403dec45`), 39 of 39 on the unit and 57 of 57 through the public name; after deploy 3 (commit `8fa8640316f6`), 41 of 41 on the unit and 59 of 59 through the public name |
| `sneaker-drop/` | e-commerce, partial | 3 | 7 (1 reading, 6 run) | A case that states its numbers, with the card's boxes left as shown: the analyst proposed two of the five numbers (1,000 workers, 5 redeliveries) and not the 30,000 payments or the 20-minute confirmation, so the run executed and labelled those two; two of three tests still failed after three rounds and nothing was stored in memory |
| `sneaker-drop-3x/` | e-commerce, strong | 3 | 7 (1 reading, 6 run) | The same text with the visitor's own Load = 3 and Confirmation time = 1.33: at 30,000 payments and 1,000 workers the load test fails even with every countermeasure the plan reached (96.7% of payments timed out, then 60%); the other two held at their stated numbers |
| `bank-transfer-banking/` | banking, strong | none (read only) | 1 (a reading) | The text of `bank-transfer/` read again on the release with five worlds (deploy 3): the real analyst now names banking, fit strong, for the same two classes and the card lists `BK-DOUBLE-POSTING` and `BK-LATE-SETTLEMENT`; nothing was run |

Run ids: `7352785e853e4007942a63d12326125e`, `78c9644568714bb283735d36c2ee984e` and `b1b1b3862cc4421787743e5706c8ce94`. In
every run both tests of the case failed first and passed in the final check, the page showed no console message, page error,
CSP violation or failed request, and the Gemini ledger counted exactly the requests above (`ledger.jsonl` lists the 18 counted
requests of the phase, with the one reading made on the dev demo; the rolling count of the unit went from 18 to 35 of 400).

What the three runs say about the feature, and what they do not:

- **Fit is honest where it is measured.** The analyst called the hospital case's fit strong; the catalog backs two of its
  three classes with a test, so the card said partial and the report said why. A class with no test in the closest world is
  listed under *Not tested*, never as a pass.
- **Mapped is not proved for the visitor's system.** Every PROVED figure is a Verifier figure of a synthetic simulator, in
  the simulator's words (seats, stock units, orders), and the report says each time that it shows how the failure class
  behaves there, not how the visitor's system behaves.
- **The case text is not stored.** Each case has a rare word (`marrowby`, `wexcombe`, `tarragon`). It is in the visitor's own
  run record, which is the visitor's, and in no lesson, retained document, reflection or memory event of the run; the
  visitor's own Hindsight bank, read directly after each run (two documents and 12 to 14 memory units), holds it in none of
  the three. One rare word per case is a check on the case's own words, not a proof that nothing else leaked.
- **A one-round run proves little.** The food case converged in the first round: the first plan held in the simulator. No
  prompt was tuned after seeing any of these results.
- The generic sentence for *state transition rules* spoke of "a refunded payment" in cases with no payment. It was reworded
  after these runs; the folders keep what the deployed commit exported.

### Assumptions you can change, on the public site (deploy 2)

Two more cases (`sneaker-drop/` and `sneaker-drop-3x/`, run ids `ab04aaa6542b4ef3a54354abc71f78e5` and
`cad508e37fc54bf782c686fd960b2e87`) ran on commit `0b0f403dec45` after deploy 2, the same invented shop and text (about 30,000
shoppers, about 1,000 requests at once, a 15-minute hold, a confirmation that can take 20 minutes, up to 5 redeliveries), the
same real model (`gemini-3.5-flash-lite`), Memory ON. Fourteen more requests were counted (`ledger.jsonl` now lists 32 for the
phase; the rolling count of the unit went from 35 to 49 of 400). What they say about the feature, and what they do not:

- **The analyst proposes only what the text states in the simulator's own units.** It proposed 1,000 workers and 5
  redeliveries, both read straight off the text, and no load multiplier (30,000 is 3 times the simulator's 10,000, an
  arithmetic step) and no confirmation ratio (20 minutes over a 15-minute hold, 1.33). The card shows those boxes empty, and
  the first run therefore executed only what the card carried: its report lists exactly two numbers and says every other
  value is the simulator's default. A visitor can fill the rest in; the second run did.
- **A stated number changes the proof, and the proof can say that nothing in the vocabulary holds.** With Load = 3 (30,000
  payments) and 1,000 workers the load test failed first (96.7% of payments timed out) and still failed after the plan had a
  waiting queue and a capacity increase (4,000 workers served, 60% timed out): that is a finding about the stated numbers, and
  the report prints "Run at 3x load, 1,000 workers" beside it. The other two tests held at 1.33x the hold and 5 redeliveries.
- **A run of the visitor's own numbers stores nothing.** Both runs recalled the curated bank's 18 lessons read-only, their events
  carry `memory_readonly` with `reason: "assumptions"`, and the visitor's own bank, read directly afterwards, holds 0 documents
  and 0 memory units (`quillfeather`, the rare word of the case, is in neither, nor in any memory line of the run).
- **A real model's plan can prove little.** In the first run two of three tests still failed after three rounds because the
  model's plans never added `capacity_increase` or `idempotency_keys`; no prompt was tuned after seeing it.

Reproduce one case (3 to 7 Gemini requests in these runs): `cd frontend && node scripts/live-case.mjs --base <public url>
--text-file case.txt --canary <rare word> --agents real --answers 2 --out <folder>`; `--analysis-only` stops at the card;
`--assume "Load=3,Confirmation time=1.33"` types those numbers into the card's boxes by their labels.

### Two more worlds, on the public site (deploy 3)

Part 3 added the banking and logistics worlds (five tests each) and a sixth gate on the Home. Commit `8fa8640316f6` went live as
the third and last deploy of the phase (previous `0b0f403dec45`). The smoke test passed **41 of 41** on the unit and **59 of 59**
through the public name (`results/real-test/phase8/smoke/bare-unit-41.txt` and `public-name-59.txt`); two of those checks are
new: one scripted run of each new world through the public API, which must complete with every final check passing and with
nothing but `BK-` or `LG-` tests (no model, no memory).

One real read followed (`bank-transfer-banking/`, one request, so the phase has counted **33 of its 40**; the unit's rolling
count went from 49 to 50 of 400): the text of the first bank-transfer case, written again into the Home. What it says, and what
it does not:

- **The model chose the new world when it was offered.** The text that was read as e-commerce on the release of three worlds is
  read as banking, fit strong, for the same two failure classes; the card is worded in the bank's own words ("Banking, the
  closest of the five worlds") and lists `BK-DOUBLE-POSTING` and `BK-LATE-SETTLEMENT`. The keyword table that reads a case
  when no model answers does not agree: it reads this same text as e-commerce, partial (the text matches one signal each of
  e-commerce, ticketing and banking, "Savings" and "ledger" for the bank, and a bare "transfer" is not a banking word, on
  purpose: a hospital transfer is not a bank transfer). The fallback is the less apt reader here and was not changed after
  seeing it. Neither reading shows that one world is a better map of the text than the other: both are synthetic.
- **No real model has played the new worlds.** Nothing was run. A full real run in these tests cost 7 requests (a reading and
  six for three rounds), the cap of the phase is 40 and 33 were counted, so one repair or one more round would have broken it;
  the new worlds were run with the scripted agents (labelled so, in `results/demo/world-banking.json` and
  `world-logistics.json`) and by the smoke test, and no figure about how a real model plays them exists.
- **A scripted banking run in a real browser on the public site** (`world-banking-public/`, no model) completed with a quiet console and no CSP violation. It also showed that at 1280 x 720 the
  second row of gates sits partly under the dock on the live Home: a layout fault of Part 3, fixed on `main` after the three deploys of the phase were used, so it is not yet live.
- **The defaults the card shows for the new tests are the draws of their seeds.** The card says "1 to 3" repeated deliveries and
  a confirmation "3 to 4" times the hold for `BK-DOUBLE-POSTING` and `BK-LATE-SETTLEMENT`; 200 seeds of the new tests draw
  exactly those (1 to 3 redeliveries, a settlement 3.002 to 3.993 times the hold after it was placed, 2 to 4 actors in the
  allocation tests), and a unit test added after this read keeps it so.

Reproduce it (one Gemini request): `cd frontend && node scripts/live-case.mjs --base <public url> --text-file
../results/real-test/phase8/bank-transfer/case.txt --canary wexcombe --agents real --answers 2 --analysis-only --out <folder>`.
