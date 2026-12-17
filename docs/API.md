# Tailgate API

Run `make dev`; interactive schemas are at <http://localhost:8000/docs>.
The server loads `.env` and environment variables and never returns credentials.
This is a local demo API, not an authenticated public multi-tenant deployment.
Do not expose it directly to the internet.

## Runs

`POST /api/runs` returns HTTP 202 and a queued run. Example:

```sh
curl -s http://localhost:8000/api/runs \
  -H 'Content-Type: application/json' \
  -d '{"decision":"Launch the festival flash sale","domain":"ecommerce","provider":"scripted","memory":false}'
```

Optional fields: `domain` (`ecommerce`, the default, `ticketing` or `devops`, which selects the test and
countermeasure catalog), `objectives`, `constraints`, `seed`, `max_rounds` (bounded by the
orchestrator budget), `tests_per_round`, `provider` (`scripted` or `groq`), `memory`,
`swarm` and `reflect` (both default true; false skips the hypothetical stakeholder narration and the
Hindsight reflection, which saves model requests), `initial_plan` (`baseline`, the default, attacks the
decision as submitted; `strategist` lets the model propose the first plan) and `protocol` (`v1`, the default,
or `v2`: the declared benchmark settings, that is the extra Nemesis sentence and temperature 0.6 of
[BENCHMARK_V2.md](BENCHMARK_V2.md); `v1` requests are byte-identical to the published first benchmark).
Missing real-provider credentials return HTTP 503 rather than silently switching providers.
Bad input returns HTTP 422. A run ends early (event `converged`) once every catalog test of its
domain has run and passes. When the free-tier quota is used up the run does not fail and does not sleep
for hours: a short wait (the 60 s token window) is slept through and reported as `waiting` events, and a
longer one pauses the run (status `interrupted`, event `paused`) with everything verified so far saved.
`POST /api/runs/{id}/resume` continues it.

`GET /api/runs/{id}` returns status, provider/source, actual executed evidence and
traces, plans, hypothetical stakeholder consequences, regressions, recalled
lessons, retained IDs, errors, and the final report. Unknown IDs return HTTP 404.
Completion is not a production safety guarantee: inspect `report.unresolved` and
`report.untested`. Restarted jobs are marked `interrupted`, never left running, and can be resumed too.

`POST /api/runs/{id}/resume` continues an `interrupted` run from its saved record: the rounds already
executed are kept and the run emits `resumed`. It returns HTTP 202 and the queued run. Unknown IDs return
404, a run that is not `interrupted` returns 409, missing provider credentials return 503, and when the
Groq free tier cannot serve the next request within the API's wait limit it returns 429 with a
`Retry-After` (seconds) and the wait in plain words, so an early resume loses nothing.

`GET /api/runs/{id}/events` streams SSE. Each data frame contains the persisted
`Event` JSON and a monotonic `id`. Reconnect with `Last-Event-ID` or `?after=...`;
the stream sends only newer events and closes at a terminal status (`completed`, `failed` or `interrupted`).
Event kinds: `started`, `resumed`, `waiting` (`seconds`, `reason`: the run is sleeping for the free tier),
`paused` (`reason`, `wait_seconds` or null, `message`, `rounds_done`: the run stopped, resumably),
`recalled`, `strategy` (with `model`, or `source: "baseline"`), `attack`, `test_result`,
`swarm`, `revision`, `regression`, `converged`, `retained`, `memory_op`, `error`, `completed`; `strategy`,
`attack` and `revision` may carry `adjustments` (deterministic clean-ups of the model output). Existing runs
can be fully replayed. Keepalive comments do not represent simulation results.

`memory_op` events are the memory calls of a Memory ON run, each recorded by the adapter that made
the call and never reconstructed: `op` (`create_bank`, `retain`, `recall`, `reflect`; the read-only
`overview` also exists but is only produced by `GET /api/memory/bank`, never inside a run), `source`
(`hindsight`, or `scripted` for the in-process fixture), `bank`, `tags`, `document_ids`, `results`, `latency_ms`,
`ok` and `error` (only the error type and HTTP status), a short `detail`, the `query`, and a `link` to the step
the call fed: `{"step": "recalled"}`, `{"step": "retained", "test_id": ..., "experience_id": ...}` or
`{"step": "setup"}`. A Memory OFF run has none.

## Memory

`GET /api/memory?query=...` recalls strictly verified experiences from the
persistent `HINDSIGHT_BANK`. It returns `available`, `source`, `bank`, and
`experiences`. Without credentials it returns an explicit unavailable state and
an empty list. Before the first Memory ON run creates the bank it returns
`available: true`, `bank_exists: false` and no experiences. A configured but unreachable
Hindsight service returns HTTP 503.
There is deliberately no endpoint for retaining arbitrary hypothetical material.

`GET /api/memory/bank` is the read-only picture of the persistent bank behind the Memory Vault: no call
it makes writes to Hindsight. Without credentials it returns `{"available": false, "reason": ...}`
with HTTP 200. A bank that does not exist yet returns `bank_exists: false` with empty lists. An
unreachable service returns HTTP 503 and no data. Otherwise:

```json
{
  "available": true, "source": "hindsight", "bank": "tailgate", "bank_exists": true,
  "missions": {"reflect": "...", "retain": null, "observations": "..."},
  "settings": {"observations_enabled": true, "skepticism": 5, "literalism": 5, "empathy": 1},
  "directives": [{"id": "...", "name": "verified-only", "content": "...", "priority": 10,
                  "is_active": true, "tags": []}],
  "lessons": [{"document_id": "...", "tags": ["..."], "domain": "ecommerce",
               "failure_class": "capacity-overload", "test_id": "EC-LOAD-TIMEOUT", "run_id": "...",
               "seed": 42, "lesson": "...", "created_at": "...", "updated_at": "...",
               "facts": [{"id": "...", "type": "world", "text": "..."}],
               "observation_ids": ["..."]}],
  "observations": [{"id": "...", "text": "...", "tags": ["..."], "proof_count": 2,
                    "source_document_ids": ["..."], "source_facts": 2, "updated_at": "..."}],
  "counts": {"documents": 14, "verified_lessons": 14, "unverified_in_bank": 0, "facts": 38,
             "observations": 24, "verified_observations": 24, "unverified_observations": 0},
  "truncated": false,
  "operations": [{"op": "overview", "source": "hindsight", "latency_ms": 484, "...": "..."}],
  "reuse": {"runs_examined": 2,
            "by_document": {"<document id>": [{"run_id": "...", "domain": "ticketing",
                                               "created_at": "...", "status": "completed",
                                               "via": "recall",
                                               "tests": [{"test_id": "TK-PAY-AFTER-EXPIRY",
                                                          "round": 1, "failed": true,
                                                          "fixed": true}]}]}},
  "fetched_ms": 2147
}
```

Only documents tagged `verified` and carrying no foreign tag (the same allowlist as recall) are returned
as `lessons`; every other document is only counted in `unverified_in_bank`. The same rule applies to
`observations`, which Hindsight itself consolidates from verified facts (`source_document_ids` are
resolved through their source memory units). `operations` holds one `overview` operation per Hindsight
read, with its measured latency. `reuse` is computed from the persisted run records of Memory ON runs:
a run reused a lesson when its recall operation on this bank, answered by Hindsight, returned the
document (records written before operation logging fall back to their `lessons` list, `via: "lessons"`).
`tests` are the tests of the lesson's failure class that the run executed afterwards, and `fixed` means
the test failed and passed again in the same round's regression. A lesson no stored run recalled has an
empty list. `truncated` is true when the bank holds more documents or memory units than one response
reads (500 documents, 1000 units).

## Benchmark

`POST /api/benchmark` accepts `provider`, `repetitions`, and `seed`, returning HTTP
202 with a job ID. Real runs require both service credentials and the plan's
minimum repetitions. Scripted runs only test plumbing and are labelled throughout.

`GET /api/benchmark/{id}` returns queued/running/terminal status, raw-record
references, fairness settings, and derived mean/range summaries. Committed
`results/{id}/manifest.json` records can also be loaded by ID after a restart.
Failed jobs do not provide real benchmark claims. Metric definitions and the
README evidence guard are in `tailgate/benchmark.py`.

`GET /api/evidence` returns `{available, benchmark, reason, running}`. `benchmark` is the newest
manifest that passes full validation as real-model evidence (SHA-256 of every record, seeds, fairness,
one model, no errors, protocol); scripted and mock-transport runs are never returned here. `running`
describes a real benchmark that is executing or paused (`id`, `status`, `pairs_done`, `repetitions`,
`requests_used`, `waiting`, `updated_at`); a rate-limit wait is reported there as normal progress.

`GET /api/health` reports application health, default provider, credential presence
booleans, the usable Groq `models` (primary first) and, once a response was seen, the
free-tier `quota` estimate (`limit` and `remaining` requests per day, `tokens_per_minute`).
It does not imply external-provider availability.

## Model quota

Groq's free tier allows about 100 requests per day and 8,000 tokens per minute. Every Groq request goes
through a pacer (`tailgate/llm/pacer.py`) that reads the `x-ratelimit-*` headers, keeps a reserve unused
(15 requests for benchmarks), never exceeds the token window, and shares its state through
`runs/groq-quota.json`. The API's pacer sleeps through a wait of up to 90 seconds (the 60-second token
window) and shows it as `waiting` events; a longer wait, such as an exhausted daily quota, pauses the
run instead and `POST /api/runs/{id}/resume` continues it (it answers 429 until the quota allows a
request). Benchmarks wait for refills and resume after interruption: `make bench` continues an
unfinished run of the same request.

## Persistence and deployment

SQLite in `runs/` stores runs, ordered events and benchmark job status. Published
benchmark JSON lives in `results/`. Worker concurrency is bounded per process;
run a single API worker for this local MVP. Startup marks unfinished local work
interrupted. SSE readers use persisted snapshots rather than an in-memory queue.
Frontend development uses Vite's `/api` proxy; direct local development origins
are also explicitly allowed by CORS.
