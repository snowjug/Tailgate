# Real test: Gemini and Hindsight, end to end

Label: **real model, single run, not a benchmark.** Phase 4 tested the whole product with a real model (Gemini, through its
OpenAI-compatible endpoint) and real Hindsight Cloud memory, through the API, through the UI in a real browser, and on the
running demo. The simulators are synthetic and the Verifier is the same deterministic Verifier as always; only the agents
and the memory are real. Nothing here is aggregated into a benchmark, nothing here is in the Lab's verdict, and a Gemini
benchmark would be a new protocol with its own pre-registration (none has been run).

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

* **A real 429 was never seen.** The per-minute and daily limits are this app's own counters, and the handling of Google's
  own 429 (`retryDelay`, a per-day quota that resets at midnight Pacific) follows Google's documented error format and is
  tested only against a stand-in for it.
* **Three of the eight Memory ON runs left failures unresolved.** That is the model's play on these synthetic worlds, not
  something the product hides; why was not investigated.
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
