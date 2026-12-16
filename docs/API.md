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

Optional fields: `objectives`, `constraints`, `seed`, `max_rounds` (bounded by the
orchestrator budget), `tests_per_round`, `provider` (`scripted` or `groq`), `memory`.
Missing real-provider credentials return HTTP 503 rather than silently switching providers.
Bad input returns HTTP 422.

`GET /api/runs/{id}` returns status, provider/source, actual executed evidence and
traces, plans, hypothetical stakeholder consequences, regressions, recalled
lessons, retained IDs, errors, and the final report. Unknown IDs return HTTP 404.
Completion is not a production safety guarantee: inspect `report.unresolved` and
`report.untested`. Restarted jobs are marked `interrupted`, never left running.

`GET /api/runs/{id}/events` streams SSE. Each data frame contains the persisted
`Event` JSON and a monotonic `id`. Reconnect with `Last-Event-ID` or `?after=...`;
the stream sends only newer events and closes at a terminal status. Existing runs
can be fully replayed. Keepalive comments do not represent simulation results.

## Memory

`GET /api/memory?query=...` recalls strictly verified experiences from the
persistent `HINDSIGHT_BANK`. It returns `available`, `source`, `bank`, and
`experiences`. Without credentials it returns an explicit unavailable state and
an empty list. A configured but unreachable Hindsight service returns HTTP 503.
There is deliberately no endpoint for retaining arbitrary hypothetical material.

## Benchmark

`POST /api/benchmark` accepts `provider`, `repetitions`, and `seed`, returning HTTP
202 with a job ID. Real runs require both service credentials and the plan's
minimum repetitions. Scripted runs only test plumbing and are labelled throughout.

`GET /api/benchmark/{id}` returns queued/running/terminal status, raw-record
references, fairness settings, and derived mean/range summaries. Committed
`results/{id}/manifest.json` records can also be loaded by ID after a restart.
Failed jobs do not provide real benchmark claims. Metric definitions and the
README evidence guard are in `tailgate/benchmark.py`.

`GET /api/health` reports application health, default provider, and credential
presence booleans. It does not imply external-provider availability.

## Persistence and deployment

SQLite in `runs/` stores runs, ordered events and benchmark job status. Published
benchmark JSON lives in `results/`. Worker concurrency is bounded per process;
run a single API worker for this local MVP. Startup marks unfinished local work
interrupted. SSE readers use persisted snapshots rather than an in-memory queue.
Frontend development uses Vite's `/api` proxy; direct local development origins
are also explicitly allowed by CORS.
