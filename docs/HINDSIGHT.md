# How Tailgate uses Hindsight

Hindsight is Tailgate's only long-term memory. Everything a run learns that should outlive the run goes through one
adapter, `tailgate/memory/hindsight.py`, to Hindsight Cloud (the `hindsight-client` package, configured by
`HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY` and the bank name `HINDSIGHT_BANK`, default `tailgate`). Without a key,
Memory ON is refused with HTTP 503; it is never faked.

The one rule: **only what the deterministic Verifier executed becomes memory.** A hypothesis an LLM proposed, including
the Swarm's stakeholder consequences, is never retained as a verified fact.

## The loop, call by call

| Step | Where in the code | Hindsight call | What is sent |
|---|---|---|---|
| Set up the bank | `execute_run` in `tailgate/api.py` calls `HindsightMemory.create_bank` for every Memory ON run | `create_bank`, `list_directives`, `create_directive` | the missions, observations and dispositions below, and the `verified-only` directive. Idempotent |
| Recall before the attack | `Historian.lessons_for` (`tailgate/agents/historian.py`), called at the start of `Orchestrator.run` | `recall` | `tags=["verified"]`, `tags_match="any_strict"`, `types=["world", "experience"]`, `max_tokens=4096` |
| Reflect | `Historian.lessons_for` again (skipped when a run sets `reflect: false`, which saves a request) | `reflect` | `tags=["verified"]`, `tags_match="any_strict"`, `fact_types=["world", "experience", "observation"]`, `apply_all_directives=True`, `exclude_mental_models=True`, `max_tokens=512` |
| Retain after the proof | `retain_verified` in `tailgate/orchestrator.py`, after the final regression, through `Historian.retain_verified` | `retain` | one document per executed failure: content, `tags=["verified", <domain>, <failure class>]`, metadata, a stable `document_id`, `retain_async=False` |
| Consolidate | Hindsight itself | (none) | `enable_observations` with an `observations_mission`: recurring verified failures become domain-neutral observations, which `reflect` can use |
| Inspect, read only | `GET /api/memory/bank` calls `HindsightMemory.overview` | `get_bank_config`, `list_directives`, `documents.list_documents`, `list_memories` | nothing is written |

`GET /api/memory?query=...` (the Vault's recall) uses the same `recall`.

## Bank configuration

`create_bank` applies `BANK_CONFIG` (in `hindsight.py`) on every Memory ON run:

- `reflect_mission`: answer only from verified synthetic test evidence, cite test ids, and present every suggestion as a
  hypothesis to be tested.
- `retain_mission`: extract the executed failure, the violated invariant, the verified countermeasures and the
  domain-neutral lesson; keep test ids and domains.
- `enable_observations` and `observations_mission`: consolidate recurring verified failure patterns across domains into
  reusable lessons.
- Dispositions: skepticism 5, literalism 5, empathy 1.
- The directive `verified-only` (priority 10, created once): never present a countermeasure as effective unless the
  memory records that the Verifier confirmed it.

## Why only verified results get in

1. **The write gate.** `HindsightMemory.retain` accepts only a `VerifiedExperience` (`tailgate/memory/models.py`) and
   re-validates it on the way in. Its validator executes the failing test again with the same seed and countermeasures and
   refuses the experience unless the recomputed result equals the claimed one; a resolution must be an executed, passing,
   matching result; the lesson text must be the Verifier-authored lesson of the failure class, not model prose.
2. **Stable ids.** The document id is `<test id>-<first 10 hex of sha256(test | seed | countermeasures)>`, so the same
   executed failure always maps to the same document and a repeat replaces it instead of piling up duplicates.
3. **The read gate.** `recall` and `reflect` filter on the `verified` tag with `tags_match="any_strict"`. As defence in
   depth, `HindsightMemory.admit` then drops any result that lacks the tag or carries a tag outside the allowlist (for
   example a consolidated fact that merged a verified and an unverified source).
4. **Unresolved failures are labelled.** A failure the run could not fix is retained with "unresolved; no countermeasure is
   claimed to work", never as a success.

## Where the lessons go

Recalled lessons and the reflection go to **Nemesis** (`tailgate/agents/nemesis.py`, fields `recalled_lessons` and
`reflection`), which uses them to pick its attacks. The Historian deliberately does not filter by domain, so a lesson
verified in one world (for example e-commerce) can shape the attack on another (ticketing, DevOps). The Strategist does
not receive the recalled lessons.

## Failure behaviour

A recall or retain failure is recorded as a run error (`memory recall: ...`, `memory retain: ...`) and the run goes on; the
UI says plainly that memory had no effect on it. Nothing is silently skipped, and nothing is retained for a run that did not
complete: lessons are stored once, after the final regression.

## Every call is recorded

The adapter times each call and records it as a `MemoryOperation`: `op`, `source` (`hindsight`, or `scripted` for the
in-process fixture), `bank`, `tags`, `document_ids`, `results`, `latency_ms`, `ok`, `error` (the error type and HTTP status
only), a short `detail`, and the `query` (at most 200 characters). The orchestrator persists them as `memory_op` events
linked to the step they fed. They are never reconstructed afterwards, and a Memory OFF run has none. The Memory Vault shows
them as a timeline beside the lessons, the bank's configuration, and which stored runs reused each lesson
(`tailgate/memory/reuse.py`, computed from run records: only recall operations the real service answered for that bank
count).

## Three memory modes

| Mode | Class | Used for |
|---|---|---|
| Memory OFF | `NullMemory` | the control arm: no calls, no lessons |
| Memory ON | `HindsightMemory` | the real service; the only mode that counts as Hindsight evidence |
| Scripted fixture | `ScriptedMemory` | offline tests and scripted demos; its bank is named "scripted fixture (in process, not Hindsight)" and its operations carry `source: "scripted"` |

## Banks

The persistent bank (`HINDSIGHT_BANK`) is created by the first Memory ON run. Tests use disposable `tg-test-*` banks and
benchmark pairs use `tg-bench-*` banks (a fresh one per repetition and attempt, so repetitions cannot contaminate each
other); `HindsightMemory.delete_bank` refuses every other name.

## What proves it

- Offline, with no network: `tests/test_memory.py` drives the adapter against a stub client and checks the gates (tampered
  evidence, a forged lesson or id, the filters on recall and reflect, the bank configuration with exactly one directive,
  every call recorded without the provider's message), `tests/test_memory_overview.py` and `tests/test_memory_reuse.py` use
  a fake client (`tests/hindsight_fake.py`) and stored run records.
- Against the real service (`pytest -m live`, needs `HINDSIGHT_API_KEY`; each test creates its own disposable bank and
  deletes it):
  1. a retained experience round-trips through recall and reflect, and an unverified document, even when searched for by
     its exact marker text, is never returned;
  2. through the real API, a ticketing run recalls the e-commerce lesson that an earlier run retained;
  3. a benchmark pair (mock model, real bank) recalls only the e-commerce lesson in its Memory ON run and nothing in its
     Memory OFF run, and the bank is gone afterwards;
  4. the missions and the directive are applied once, re-retaining the same experience replaces it, and Hindsight
     consolidates observations that are all tagged `verified`;
  5. the bank overview returns what was retained with its provenance, and counts an unverified document without ever
     showing it as a lesson.

  The agents in those runs are scripted and labelled so; the Hindsight calls are real. Tests 1 and 2 write their raw
  records to `results/integration/`.
- Fact extraction and observation consolidation are done by Hindsight with a language model, so the number of facts per
  document varies; the tests assert properties (a document is replaced, a result is tagged `verified`), not counts.
- With a real model and real Hindsight together ([REAL_TEST.md](REAL_TEST.md)): eight Memory ON runs played by Gemini, on
  disposable banks and, for the story (Mode Story in the Studio, called Live story when it was run), on the persistent one,
  made 8 `create_bank`, 8 `recall`, 8 `reflect` and 18
  `retain` calls and none failed (p50 1.9 s, 0.7 s, 8.1 s and 3.9 s). In that story the ticket-booking chapter recalled
  lessons, among them one the e-commerce chapter had just stored (`reuse` in `bank-after.json` of the story folder), and the
  persistent bank went from 14 to 18 verified lessons. One run each, not a benchmark.

## What memory achieved in the measured benchmarks

Measured, not asserted: see [BENCHMARK.md](BENCHMARK.md) for the first benchmark and [BENCHMARK_V2.md](BENCHMARK_V2.md) for the
pre-registered second one. Both show every repetition, including the ones where Memory ON did not help; the README's
"Reading the v1 result" says what the first one did and did not show.
