# Tailgate API

Run `make dev`; interactive schemas are at <http://localhost:8000/docs>.
The server loads `.env` and environment variables and never returns credentials.
By default this is the trusted local API for one person's machine: no per-client limits, and every
provider and the benchmark are open. **Public mode** (`TAILGATE_PUBLIC=1`, below) is what the live site
runs: limits, refusals with a stable shape, an owner's access code, per-visitor memory, and no `/docs`.
Its files, ports, limits and runbook are in [DEPLOYMENT.md](DEPLOYMENT.md).

## Public mode

With `TAILGATE_PUBLIC=1`:

* **A client** is the opaque `tg_visitor` cookie the server sets (HttpOnly, Secure, SameSite=Lax; only a salted
  hash of it is kept) together with the address nginx saw, taken from `X-Forwarded-For` only when the request
  comes from 127.0.0.1. Defaults, all overridable by environment: 3 real-model runs per visitor per hour and 8
  per day, 30 scripted runs per hour, three times those per address; at most 2 real runs executing and 4
  waiting; a wall-clock cap of 900 s per run; a 64 KB body.
* **Every error** is `{"detail": <a sentence>, "code": <stable>, "retry_after": <seconds or null>}` with the
  matching status and, when there is a wait, a `Retry-After` header. The generic codes follow the status
  (`bad_request` 400, `forbidden` 403, `not_found` 404, `conflict` 409, `body_too_large` 413, `invalid_request`
  422, `rate_limited` 429, `unavailable` 503). The specific ones, each with its status:
  `real_hourly_limit`, `real_daily_limit`, `scripted_hourly_limit`, `case_hourly_limit`, `case_daily_limit`,
  `too_many_attempts`,
  `memory_query_limit`, `forget_rate_limited` and `provider_paused` (429), `run_in_progress` (409),
  `not_a_visitor` (422), `real_budget_used`, `busy`, `provider_unconfigured` and
  `memory_unconfigured` (503), `benchmark_disabled`, `provider_disabled` and `not_your_run` (403), and `case_gone`
  (410). The page words each of them
  (`frontend/src/lib/errors.ts`), and a test fails for a code it has no words for. The waits are rolling windows,
  so `retry_after` is "about N hours", not a clock time. A 422 carries only `type`, `loc` and `msg` of each
  problem, never what was sent (a lone surrogate in a text field used to make the body un-encodable).
* **Refused without the owner's code:** `POST /api/benchmark` and `GET /api/benchmark/{id}`, the Groq provider, and
  any write to the curated bank. `/docs`, `/openapi.json` and CORS are off. A real run is admitted only while the
  shared Gemini daily cap has 10 requests free (`limits.real_run_requests`) per run beyond a reserve of 100
  (`limits.real_reserve_requests`) that only the owner's code may spend; runs already admitted and still
  waiting or running count at that full price, so a burst cannot spend the reserve between two admissions.
* **A run is private to its visitor.** `GET /api/runs/{id}` and `GET /api/runs/{id}/events` answer only the
  visitor who started the run (the same `tg_visitor` cookie) or a caller with the owner's code; anybody else gets
  the 404 an unknown id gets, because the public memory overview lists the ids of the runs that reused a lesson.
* **The owner's code** is the secret `TAILGATE_ACCESS_CODE`, sent as the header `X-Tailgate-Access` (the Customize
  sheet keeps it in `localStorage`). It lifts the per-client limits (never the shared Gemini cap), allows Groq, the
  benchmark and writes to the curated bank, and may spend the reserve. It is compared in constant time and never
  echoed. An address gets ten wrong codes an hour, counted in memory (no database row per guess); after that every
  request from it that carries the header is answered 429 `too_many_attempts` **before any comparison**, the right
  code included, until the oldest wrong guess is an hour old. Requests without the header are not affected. A public
  server refuses to start when the code is set and shorter than 24 characters (an unset code turns the owner's
  features off).
* **Memory** is isolated: a visitor's Memory ON run recalls from the curated bank **read-only** and from a disposable
  bank of their own (`tg-visit-<random>`, deleted after 24 idle hours, at most 200 exist) and stores only there. With
  no bank of their own (the cap, or `TAILGATE_VISITOR_BANKS_MAX=0`) it recalls and stores nothing, and the run
  emits `memory_readonly` instead of `retained`.
* **A visitor can delete what the site keeps for them:** `DELETE /api/visitor/data` deletes the visitor's own bank
  (`tg-visit-…`, never the curated one), the runs they started (found through the limits ledger) and the cases
  they wrote (the stored analyses), and answers `{"notebook": "deleted" | "none" | "failed", "runs": <n>,
  "analyses": <n>}`. Whose data it is comes from the cookie of the request and from nothing the request says (a
  query string or body naming another visitor is ignored). It is safe to repeat (a second call finds nothing and
  says `none`); a bank that cannot be deleted now stays registered, is reported `failed` and can be asked for again
  (or is swept after 24 idle hours); a bank that is already gone counts as deleted. A visitor with a run still
  queued or running is refused with 409 `run_in_progress` (this costs no turn), a fourth call in an hour is a
  429 `forget_rate_limited` (3 per visitor and 10 per address an hour, counted in memory), and the owner or a
  local server is told 422 `not_a_visitor`. The counters that keep the limits honest (when a run started, from
  which address) stay for two days with their link to the run cut. Browsers cannot ask for it from another site:
  public mode has no CORS, so the preflight of a cross-site `DELETE` fails, and the cookie is `SameSite=Lax`.

## Runs

`POST /api/runs` returns HTTP 202 and a queued run. Example:

```sh
curl -s http://localhost:8000/api/runs \
  -H 'Content-Type: application/json' \
  -d '{"decision":"Launch the festival flash sale","domain":"ecommerce","provider":"scripted","memory":false}'
```

Optional fields: `domain` (`ecommerce`, the default, `ticketing`, `devops`, `banking` or `logistics`, which selects the test and
countermeasure catalog), `objectives`, `constraints`, `seed`, `max_rounds` (1 to 3; the API refuses more with
HTTP 422, because the five rounds of protocol v3 are for its benchmark only), `tests_per_round`, `provider` (`scripted`, `groq` or `gemini`), `memory`,
`swarm` and `reflect` (both default true; false skips the hypothetical stakeholder narration and the
Hindsight reflection, which saves model requests), `initial_plan` (`baseline`, the default, attacks the
decision as submitted; `strategist` lets the model propose the first plan) and `protocol` (`v1`, the default,
`v2` or `v3`: the declared benchmark settings, that is the extra Nemesis sentence and temperature 0.6 of
[BENCHMARK_V2.md](BENCHMARK_V2.md), and the pinned model, levers and temperature of
[BENCHMARK_V3.md](BENCHMARK_V3.md); `v1` requests are byte-identical to the published first benchmark) and `live`
(the live-profile levers of this run, a list of `fresh_tests`, `revision_repair` and `carry_failures`, described in
[REAL_TEST.md](REAL_TEST.md#phase-5-real-runs-that-resolve-what-they-find) and `tailgate/live.py`; a run with
`provider: "gemini"` that does not send the field gets all three, because that is what was measured, `"live": []` is the
standard orchestration, and a Groq or scripted run gets none unless it asks). The levers a run used are recorded in its
`request.live`, a run with any lever is never accepted as benchmark evidence (except protocol v3, whose registration
makes the three levers part of the protocol and checks that every run of both arms used exactly them), and
`/api/benchmark` never sets one.
Missing real-provider credentials return HTTP 503 naming the variable (`GROQ_API_KEY` or `GEMINI_API_KEY`)
rather than silently switching providers. A run with `provider: "gemini"` is a single run: its record says
`source: "gemini"`, every step records the model that answered, and nothing aggregates it into a benchmark
(`POST /api/benchmark` accepts only `scripted` and `groq`: a Gemini benchmark, protocol v3, is started from the
command line with `make bench-v3`, and `provider: "gemini"` is refused with HTTP 422).
Bad input returns HTTP 422. A run ends early (event `converged`) once every catalog test of its
domain has run and passes. When a real provider's limits are reached the run does not fail and does not
sleep for hours: a short wait (Groq's 60 s token window, Gemini's per-minute cap) is slept through and
reported as `waiting` events, and a longer one (the Groq daily quota, the Gemini daily cap) pauses the run
(status `interrupted`, event `paused`) with everything verified so far saved. `POST /api/runs/{id}/resume`
continues it. A run whose API key the provider refuses ends `failed` at once with one error that names the
variable to check, instead of retrying every model.

`GET /api/runs/{id}` returns status, provider/source, actual executed evidence and
traces, plans, hypothetical stakeholder consequences, regressions, recalled
lessons, retained IDs, errors, and the final report. Unknown IDs return HTTP 404 (in public mode so does
another visitor's run).
Completion is not a production safety guarantee: inspect `report.unresolved` and
`report.untested`. Restarted jobs are marked `interrupted`, never left running, and can be resumed too.
A run that is one half of a pair carries `pair_id`.

`POST /api/pairs` ("Both" on the Home) takes the same body as `POST /api/runs` and starts that decision
**twice**, once with `memory: false` and once with `memory: true`, whatever the body says about memory. It
returns HTTP 202 `{"pair_id": ..., "off": <run>, "on": <run>}`; both runs carry the `pair_id`, and each is
streamed and resumed like any other run. In public mode the pair is admitted whole or refused whole (one
admission for two runs: it counts as two against the visitor's limits and needs two places in the queue). The
pair is a convenience, not a new kind of evidence: `pair_id` is not part of the `Decision`, so no protocol and no
golden request sees it, and the page labels what it shows "one pair of runs, not a benchmark".

`POST /api/runs/{id}/resume` continues an `interrupted` run from its saved record: the rounds already
executed are kept and the run emits `resumed`. It returns HTTP 202 and the queued run. Unknown IDs return
404, a run that is not `interrupted` returns 409, missing provider credentials return 503, and when the
run's provider cannot serve the next request within the API's wait limit (90 s) it returns 429 with a
`Retry-After` (seconds) and the wait in plain words ("The Groq free tier needs about ..." or "The Gemini
request limit needs about ..."), so an early resume loses nothing. The change from `interrupted` to `queued` is
one compare-and-set in the store: of several resumes of one run that arrive together (a double click, a script)
exactly one is accepted and starts one execution, and the others get 409. In public mode a resumed real run needs
the shared budget like a new one (503 `real_budget_used`, the run stays `interrupted`), except for the owner.

`GET /api/runs/{id}/events` streams SSE. Each data frame contains the persisted
`Event` JSON and a monotonic `id`. Reconnect with `Last-Event-ID` or `?after=...`;
the stream sends only newer events and closes at a terminal status (`completed`, `failed` or `interrupted`).
Event kinds: `started`, `resumed`, `waiting` (`seconds`, `reason`: the run is sleeping for its provider's
limits, "Groq free-tier limits" or "Gemini request limits"),
`paused` (`reason`, `wait_seconds` or null, `message`, `rounds_done`: the run stopped, resumably),
`recalled`, `strategy` (with `model`, or `source: "baseline"`), `attack`, `test_result`,
`swarm`, `revision`, `regression`, `converged`, `retained`, `memory_readonly`, `memory_op`, `error`, `completed`; `strategy`,
`attack` and `revision` may carry `adjustments` (deterministic clean-ups of the model output), and a `revision` carries
`repair` (`not_yet_chosen` and `added`) when the live profile's `revision_repair` asked the Strategist a second time.
`recalled` carries the `lessons`, the `reflection` and `fixes`: for each recalled lesson id, the countermeasures the
Verifier's catalog says fix that lesson's test, so the page can say a lesson "matches" a plan (an overlap, never a
cause). `fixes` is for the page only: no model is ever sent it. `memory_readonly` (`discovered`) replaces `retained`
for a Memory ON run that was allowed to recall but not to store (public mode, no bank of its own; or a run of a
visitor's own case with assumptions, which says `reason: "assumptions"`). `completed`
carries `requests`, the model requests the run spent (null for a run with no model; a resumed run counts only
its last segment).
Existing runs
can be fully replayed. Keepalive comments do not represent simulation results.

`memory_op` events are the memory calls of a Memory ON run, each recorded by the adapter that made
the call and never reconstructed: `op` (`create_bank`, `retain`, `recall`, `reflect`; the read-only
`overview` also exists but is only produced by `GET /api/memory/bank`, never inside a run), `source`
(`hindsight`, or `scripted` for the in-process fixture), `bank`, `tags`, `document_ids`, `results`, `latency_ms`,
`ok` and `error` (only the error type and HTTP status), a short `detail`, the `query`, and a `link` to the step
the call fed: `{"step": "recalled"}`, `{"step": "retained", "test_id": ..., "experience_id": ...}` or
`{"step": "setup"}`. A Memory OFF run has none.

## Your own case

A visitor who types a case that none of the worlds fits is not sent to a world blindly: the case is read once, the
visitor sees what would be proved and what cannot be, and only then does a run start. Three evidence levels are
used everywhere (the page, the report, these docs): **PROVED** (the Verifier executed it in a simulator; the numbers
come from that execution), **MAPPED** (the case's failure class matches one proved in the closest simulator: it
shows how that class behaves there, not how the visitor's system behaves) and **HYPOTHETICAL** (model reasoning
that was not executed: no numbers, never stored in memory). A model never writes a verdict: the analysis below can
name only things of the catalog's closed sets, and the Verifier does not know that the text exists.

`POST /api/cases/analyze` takes `{"text": <40 to 4000 characters once control and hidden characters are removed>,
"provider": "scripted" | "gemini" | "groq"}` and answers 200 with the analysis, which the server keeps for an
hour for this visitor only (`id`, `expires_at`):

* `source` and `model`: who read the case. `model` is a real model (its words are labelled as its own), `scripted`
  is the keyword table chosen with the scripted agents (no model reads anything), and `fallback` is the same table
  answering because no model answer could be used (`note` says why). One request and at most one repair go to the
  model, and an analysis may not spend more than those two requests of the shared cap however its model client
  retries or moves down the model chain (a request past that, or a wait that would end after the deadline, is
  refused before it is spent or slept); an answer that is still invalid after the repair, a model that cannot be
  reached within `TAILGATE_CASE_SECONDS`, or a reached request limit all end in the labelled table, never in an
  error. `requests` is how many model requests the analysis spent.
* `restatement` (at most 240 characters), `questions` (at most five, each at most 160 characters, numbered `q1` to
  `q5`, with at most four short suggested answers and always "Not sure" last), `classes` (candidate failure
  classes, only the six of the catalog, each with a reason of at most 200 characters and a confidence of `low`,
  `medium` or `high`), `unknowns` and `cannot_test` (at most five lines each: what the model cannot know, and what
  the simulators cannot test here, both model-written and labelled as such by the page). Every string is plain
  words on one line: no markup, link, code or entity, and a longer or invalid answer is repaired once and then
  replaced by the table.
* `plan`: computed by the server from the catalog and `classes`, never by a model. `world` is the closest world
  (and `world_reason`), `tests` are the catalog tests of the named classes that will run (id, failure class and
  the catalog's one-line description, strongest class first), `covers` and `untestable` split the named classes into
  those with a test in that world and those without, and `fit` is `strong` (every named class has a test there),
  `partial` (at least half do) or `weak`. `analyst_fit` is what the model claimed; a fit it claimed above what the
  catalog backs is lowered and `fit_note` says why. When no named class has a test in the world, `closest_only` is
  true and every test of the world runs, as the closest simulator.
* `assumptions`: the numbers the visitor may state before the run, one entry for each knob of
  `tailgate/verifier/knobs.py` that changes at least one test of the plan: `knob`, `label`, `meaning`, `default`
  (the simulator's own constant, or null when the simulator draws it from the seed, said in `default_words`),
  `minimum`, `maximum`, `integer`, `applies_to` (the plan's tests it changes) and, when the analyst proposed a value
  from a number the case itself states, `suggested` and its `reason` (the analyst's words). A suggestion is only a
  suggestion: it was dropped, on its own and at no cost, if it was not a number of the knob's range, and the visitor
  sees it and may change it. Five knobs exist: `load_multiplier` (0.5 to 5, times the default 10,000 payments of the
  burst) and `workers` (250 to 4,000, payments served at once) for `EC-LOAD-TIMEOUT`; `confirmation_ratio` (0.1 to
  10, how long the payment takes to confirm as a multiple of how long the hold lasts: below 1 it confirms in time and
  the failure cannot happen) for `EC-RESERVATION-EXPIRY` and `TK-PAY-AFTER-EXPIRY`; `redeliveries` (1 to 50) for
  `EC-DUPLICATE-CALLBACK`, `TK-REPEATED-CALLBACK` and `DO-RETRIED-JOB`; and `concurrency` (2 to 100, the actors that
  act on one resource at once; the default is 2 to 4 drawn from the seed, 2 to 3 for the allocation workers of a
  payment) for `TK-DUP-ALLOCATION`, `EC-DUPLICATE-CALLBACK` and `DO-ENV-CLAIM`. The tests of
  the other failure classes (a payment without its resource, a race) have no quantity a case can change, and a
  knob that none of the plan's tests uses is not offered.

`POST /api/cases/{id}/runs` (HTTP 202, a run) and `POST /api/cases/{id}/pairs` (HTTP 202, a pair: the same case
twice after one analysis, Memory OFF and ON) start a run from a stored analysis. The body is
`{"answers": [{"id": "q1", "answer": "..."}], "memory": false, "assumptions": {"load_multiplier": 3}}` and nothing
else is read: the world, the tests, the provider and the rounds come from the stored analysis, so a client cannot
invent an analysis, name tests the analyst
did not, choose a dearer provider than the one the analysis was paid for, or start a custom run without the intake
having been counted. An answer must belong to a question the analysis asked, at most once, in at most 160
characters (a 422 says which rule, and never what was sent); "Not sure" and an empty answer are no answer. The
answers follow the case in the run's decision as `question: answer` lines, within the decision's 4,000 characters
(a longer case is cut at a word, never the answers). `assumptions` maps a knob offered by the analysis to a number:
anything else (a knob the plan does not use, a string, a boolean, a value that is not finite, a fraction for a whole
count, a value outside the range) is a 422 `invalid_request` whose words name the knob and its range and never
repeat what was sent, and a refused request costs the visitor no run. The ranges are enforced here and again by the
engine for every execution, so a value that did not pass them cannot reach a simulator. A knob that is not stated
keeps the simulator's own default, and a pair runs both of its runs with the same values.
The run record carries `case`: the analysis as it was when the
run started (restatement, classes, unknowns, `cannot_test`, `plan`, answers) and `assumptions` (for each value
the run used: `knob`, `label`, `value`, `phrase`, the words a result names it by, such as "3x load", and `source`,
`suggested` when the value is the one the analyst proposed and `visitor` when it is any other), which is what the
page's Case report is built from. Every `TestResult` of such a run carries `assumptions` as well, the values of the
knobs that changed that test: a result at the simulators' defaults has no `assumptions` key at all, so every
recorded run, golden file and request that holds one is byte-identical to what it was before assumptions existed. A
run with assumptions recalls from memory but stores no lesson (`memory_readonly` with `reason: "assumptions"`): the
memory boundary re-executes a failure at the simulators' defaults before it keeps it, and a visitor's numbers are not
a lesson. `case` is not part of the `Decision`, exactly as `pair_id` is not, so no protocol, golden request
or benchmark record carries it. The Nemesis of a custom run sees only the tests of the plan, and is told which
failure classes the analysis read, strongest first, as hypotheses; no other run gets that sentence. Hindsight is
asked, for recall and reflection, in the authored words of the lessons of the named classes: no word of the case
is sent to it, and a lesson is stored only for a failure the Verifier executed, in the Verifier's own words. The
run's limits are those of any run (`/api/runs`). A simulation is held to 250,000 steps and 20 seconds of its own; the
largest case a visitor may state (five times the load, no countermeasure) takes about 100,000 steps, and one that
passed either limit would end the run with an error rather than a result.

An analysis that is unknown, expired (an hour), malformed or another visitor's is refused identically, with HTTP
410 and the code `case_gone` ("Analyze the case again"), so none of them can be told from another; the owner's code
does not lift this, because an analysis is bound to the visit that asked for it. Each analysis counts against its
own hourly limit per visitor (`TAILGATE_CASE_PER_HOUR`, 10; a network gets `TAILGATE_IP_FACTOR` times that; 429
`case_hourly_limit`), against the shared Gemini cap like any request (a real analysis needs room for its two
requests beyond the reserve of 100, counting the runs and the analyses already admitted at their full price, or 503
`real_budget_used`; the owner may spend the reserve), and, when a real model reads it, against a daily limit of its
own (`TAILGATE_REAL_PER_DAY`, 8 for a visitor, a network three times that; 429 `case_daily_limit`: one reading for
each real run a visitor may start; the scripted analyst has only the hourly limit). It takes one of
`TAILGATE_CASE_RUNNING` (4) places while it is read (503 `busy`). The text of a case is logged only as a salted hash
and its length (`case_analyzed`), never as words.

`/api/health` says whether cases are available and their shape: `cases` has `available`, `text_min`, `text_max`,
`questions_max`, `answer_max` and `expires_minutes`; in public mode `limits` adds `case_per_hour`, `case_running`
and `case_seconds`, and `visitor.case` is what the visitor has left: `hour_left`, `hour_next` for every analysis and
`day_left`, `day_next` for the analyses by a real model.
`available` is false for a visitor when `TAILGATE_CASE_PER_HOUR` is 0.

## Memory

`GET /api/memory?query=...` recalls strictly verified experiences from the
persistent `HINDSIGHT_BANK`. It returns `available`, `source`, `bank`, and
`experiences`. Without credentials it returns an explicit unavailable state and
an empty list. Before the first Memory ON run creates the bank it returns
`available: true`, `bank_exists: false` and no experiences. A configured but unreachable
Hindsight service returns HTTP 503. A `query` is plain text of at most 200 printable characters, folded to one key
(Unicode NFKC, lower case, one space between words); anything else is a 422 `invalid_request`. Every search but the
default one is a Hindsight recall somebody pays for, so in public mode the default search and the bank view are
cached for `TAILGATE_MEMORY_CACHE_SECONDS` apart from the others, which share a cache of 64 keys (least recently used
first, expired answers dropped as it is used), and a visitor may make `TAILGATE_MEMORY_QUERIES_PER_HOUR` different
searches an hour (5; a network three times as many; the owner is not limited): one more is a 429
`memory_query_limit` with the wait. A search made again within the hour is free.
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
reads (500 documents, 1000 units). In public mode the answer is cached for about a minute and gains
`scope` (`curated`, or `owner` for the owner's code) and `visitor`
(`{"mode": "per-visitor", "has_bank": true, "lessons": 3, "idle_hours": 24}`): the bank shown is the
curated one unless `scope=own` was asked, and `visitor` says whether the caller has a bank of their own as well.

`GET /api/memory/bank?scope=curated|own` (`curated` by default: the read above, unchanged) lets the Memory
Vault draw a visitor's own bank beside the shared one. It is read-only like the rest of the route.

* **`scope=own`** answers in the same shape with `scope: "own"`, `bank` the visitor's own bank and `visitor` as
  above. Which bank is theirs is the server's registry row for the caller's own visitor cookie (`tg_visitor`) and
  nothing else: no parameter, header or id in the request names a bank, so a visitor cannot read another's, and
  it is never the curated bank. The same allowlist applies, so only verified lessons are returned.
* **No bank yet.** A visitor who has none gets HTTP 200 with `available: true`, `bank_exists: false`, `bank: ""`,
  empty lists, zero counts, `reuse: {"runs_examined": 0, "by_document": {}}` and `fetched_ms: 0`. Nothing is
  asked of Hindsight, and asking does not make a bank.
* **Reuse** counts only the caller's own runs: the stored runs that made a memory call on their bank (a record
  from before operation logging names no bank, so it is never counted). `runs_examined` is how many of them were
  looked at, out of the newest 200 runs with Memory ON.
* **Cache and writes.** Each visitor's own answer is cached for the same short window, in a cache apart from the
  curated one (a crowd of visitors cannot push the curated answer out), under the bank's id and the registry's
  last-use time, so a lesson a run has just stored shows at once. The read writes nothing, not to Hindsight and
  not to the registry: it does not count as a use, so it never keeps a bank from being deleted.
* **Refusals.** A `scope` that is not `curated` or `own` is HTTP 422 `invalid_request` in the usual
  `{"detail", "code", "retry_after"}` shape, before anything is read. The owner (the access code) and a server
  that is not in public mode have no own bank: `scope=own` is a 422 there, with a `detail` that says so (the page
  offers its Mine | Curated switch only when `visitor.mode` is `per-visitor`). Without the Hindsight key the
  answer is `{"available": false, ...}`, as for the curated read, and an own bank that will not answer is a 503,
  never the curated bank.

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

`GET /api/health` reports application health, default provider and credential presence booleans. It
does not imply external-provider availability. Every real provider is listed under `providers`
(`gemini` and `groq`), each with `configured`, its `models` (the chain, primary first; empty without a
key) and a `quota`:

```json
{
  "status": "ok", "default_provider": "scripted", "memory_configured": true,
  "real_model_configured": true, "real_provider": "gemini",
  "models": ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-lite-latest"],
  "quota": {"provider": "gemini", "limit": 400, "used": 12, "remaining": 388, "per_minute": 20,
            "tokens_per_minute": null, "wait_seconds": 0, "as_of": 1797508903.8},
  "providers": {
    "gemini": {"configured": true, "models": ["gemini-3.5-flash-lite", "..."], "quota": {"...": "..."}},
    "groq": {"configured": true, "models": ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
             "quota": {"provider": "groq", "limit": 100.0, "remaining": 33, "tokens_per_minute": 8000.0,
                       "as_of": 1797508903.8}}
  }
}
```

`real_provider` is what "Real model" means by default: the first configured provider, Gemini before Groq
(`null` with no key), and `real_model_configured`, `models` and `quota` describe that provider (they are
Groq's when only Groq has a key, exactly as before). `live_levers` is the list a Gemini run gets when it does not
name its own `live` levers. In public mode the answer also tells a visitor what they may do, and never prints a
secret:

```json
{
  "public_mode": true, "version": "<the commit>", "memory_mode": "per-visitor",
  "limits": {"real_per_hour": 3, "real_per_day": 8, "scripted_per_hour": 30, "real_running": 2,
             "real_waiting": 4, "run_seconds": 900, "body_bytes": 65536, "real_run_requests": 10,
             "real_reserve_requests": 100, "retention_days": 14, "visitor_bank_idle_hours": 24},
  "access": {"enabled": true, "valid": false},
  "can": {"real_runs": true, "scripted_runs": true, "benchmarks": false, "groq": false,
          "write_curated_bank": false},
  "visitor": {"real": {"hour_left": 3, "hour_next": null, "day_left": 8, "day_next": null},
              "scripted": {"hour_left": 30, "hour_next": null}}
}
```

`memory_mode` is what Memory ON does for this caller: `off` (no memory service), `curated-readonly` (recalls the
curated bank and stores nothing), `per-visitor` (recalls the curated bank read-only and the caller's own bank, and
stores only in the latter) or `curated-write` (the owner's, or a local server: recalls and stores in the one bank).
`access.valid` says whether the `X-Tailgate-Access` header the caller sent is the owner's code. `visitor` is what the
caller has left per window, with the seconds until a slot opens (`*_next`) when none does; on a local server `limits`
and `visitor` are null. Groq's `quota` is the provider's own free-tier estimate
from its last response (`null` until one was seen). Gemini sends no limit headers, so its `quota` is what
this app has spent against its own caps: `limit` is `GEMINI_DAILY_CAP` (default 400) over a rolling 24
hours, `used` the requests sent in that window, `per_minute` is `GEMINI_RPM` (default 20) and `wait_seconds`
how long the next request would wait right now. The count is kept in `gemini-quota.json` in `GEMINI_STATE_DIR`
(`runs/` unless set; `/var/lib/tailgate/state` on the live site), shared by every
process on the machine behind a file lock, and every request is appended with its model, status and latency to
`gemini-quota.jsonl` beside it (never a body or a key). It is a cap this app sets, not Google's quota, which is
unknown from here.

## Model quota

Groq's free tier allows about 100 requests per day and 8,000 tokens per minute. Every Groq request goes
through a pacer (`tailgate/llm/pacer.py`) that reads the `x-ratelimit-*` headers, keeps a reserve unused
(15 requests for benchmarks), never exceeds the token window, and shares its state through
`runs/groq-quota.json`. The API's pacer sleeps through a wait of up to 90 seconds (the 60-second token
window) and shows it as `waiting` events; a longer wait, such as an exhausted daily quota, pauses the
run instead and `POST /api/runs/{id}/resume` continues it (it answers 429 until the quota allows a
request). Benchmarks wait for refills and resume after interruption: `make bench` continues an
unfinished run of the same request.

Gemini works the same way from the outside but sends no limit headers, so its limiter
(`tailgate/llm/limiter.py`) counts the requests this app sends: never more than `GEMINI_RPM` in any minute
(default 20; the wait is slept through and shown) and never more than `GEMINI_DAILY_CAP` in any rolling 24 hours
(default 400; reaching it pauses the run, resumably, and nothing falls back to another provider). The caps
exist so that a key whose billing is unknown cannot run away. If Google itself answers 429, the limiter obeys the
`retryDelay` it gives; a per-day quota wall holds every request until midnight Pacific time, when Google
resets daily quotas (this follows Google's documented error format and is tested against a stand-in: no real
429 has been observed from the key yet). A model that answers 404 (retired or unknown) is skipped for a day, a 503 "high
demand" is retried once and then the next model of `GEMINI_MODELS` answers, and a request that has not
answered within 30 seconds is cut off and retried.

## Persistence and deployment

SQLite in `runs/` stores runs, ordered events and benchmark job status. Published
benchmark JSON lives in `results/`. Worker concurrency is bounded per process;
run a single API worker for this local MVP. Startup marks unfinished local work
interrupted. SSE readers use persisted snapshots rather than an in-memory queue.
Frontend development uses Vite's `/api` proxy; direct local development origins
are also explicitly allowed by CORS.
