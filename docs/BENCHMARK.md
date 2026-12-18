# Benchmark: Memory ON vs Memory OFF, measured

Everything on this page is derived from the raw records in
[`results/groq-ffcfecf0cc12480eb84dc225eb0179c9/`](../results/groq-ffcfecf0cc12480eb84dc225eb0179c9/)
(16 JSON files with SHA-256 checksums in `manifest.json`). `make bench` produced them and
`python -m tailgate.benchmark --evidence <id> --validate` re-checks them. Nothing was tuned after seeing results.

## v1, v2 and v3 side by side

Every benchmark that was run is published, each labelled with its protocol, model, temperature, number of pairs,
request count and evidence folder. This block is written by `python -m tailgate.report --write` from the validated
evidence only, so a benchmark that is not finished has no numbers and the table says where it is. The sections below
describe **v1** in detail; the full **v2** and **v3** reports (every repetition, paired differences, sign test, attack
sequences) are in [BENCHMARK_V2.md](BENCHMARK_V2.md#results) and [BENCHMARK_V3.md](BENCHMARK_V3.md#results).

<!-- benchmark-compare:start -->
| Metric | v1 · 🔕 OFF | v1 · 🔔 ON | v2 · 🔕 OFF | v2 · 🔔 ON | v3 · 🔕 OFF | v3 · 🔔 ON |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Known failure modes discovered | 4 [4, 4] | 2 [2, 2] | 4.4 [4, 5] | 4 [3, 5] | 2.8 [2, 4] | 2.8 [2, 3] |
| Failure detection rate | 0.853 [0.667, 1] | 0.58 [0.5, 0.6] | 0.88 [0.8, 1] | 0.773 [0.6, 1] | 0.526 [0.4, 0.8] | 0.466 [0.4, 0.571] |
| Repeated failed approaches | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] |
| Valid executable tests | 4.8 [4, 6] | 5.2 [5, 6] | 5 [5, 5] | 5.2 [5, 6] | 5.4 [5, 7] | 6.4 [5, 7] |
| Regression tests passed | 3.4 [3, 4] | 2.8 [2, 3] | 2.8 [1, 4] | 4.6 [4, 5] | 5 [5, 5] | 5 [5, 5] |
| Rounds required | 0 of 5 finished | 0 of 5 finished | 0 of 5 finished | 3 of 5 finished, median 3 | 3.2 [3, 4] | 3.6 [3, 4] |
| Cross-domain lesson transfer | 0 [0, 0] | 1 [1, 1] | 0 [0, 0] | 0.4 [0, 1] | 0 [0, 0] | 1 [1, 1] |

> [!NOTE]
> Measured, not estimated. Cells are mean [min, max] over the paired repetitions. At temperature
> 0 the repetitions share nearly the same model behaviour, so their ranges understate real
> variability. The samples are small, so they are indicative, not conclusive. Rounds required is
> how many rounds passed until every test of the scenario had been run and passed; where a
> repetition did not get there within the round budget it has no number of rounds, which is a
> measured outcome, so the cell says how many repetitions finished ("3 of 5 finished, median 3")
> and no mean is taken over the others. A benchmark that is not finished and validated has no
> numbers; its state is in the second table, and nothing is extrapolated. Memory ON and OFF
> prompts differ only in the recalled-lessons section. Every repetition, the paired differences,
> the descriptive sign test and the attack sequences: [v2](BENCHMARK_V2.md#results),
> [v3](BENCHMARK_V3.md#results) and the Lab.

| | `v1` | `v2` | `v3` |
|---|---|---|---|
| Protocol | `v1` (measured before protocols were versioned) | [`v2`, pre-registered](BENCHMARK_V2.md) | [`v3`, pre-registered](BENCHMARK_V3.md) |
| State | complete, validated | complete, validated | complete, validated |
| Model | `openai/gpt-oss-120b` | `openai/gpt-oss-120b` | `gemini-3.5-flash-lite` |
| Temperature | 0 | 0.6 | 0.6 |
| Paired repetitions | 5 of 5 | 5 of 5 | 5 of 5 |
| Budget per run | up to 3 rounds, 2 tests each | up to 3 rounds, 2 tests each | up to 5 rounds, 2 tests each |
| Provider limits | 100 requests per day, 8,000 tokens per minute | 100 requests per day, 8,000 tokens per minute | 300 requests per day |
| Model requests | 112 | 94 | 109 |
| Waited for quota | 5 min | 405 min | 0 s |
| Run on | 2026-12-16 | 2026-12-17 | 2026-12-18 |
| Evidence | [`results/groq-ffcfecf0cc12480eb84dc225eb0179c9/`](../results/groq-ffcfecf0cc12480eb84dc225eb0179c9/) | [`results/groq-675a440fb8114180843473ca8ffc316b/`](../results/groq-675a440fb8114180843473ca8ffc316b/) | [`results/gemini-95b590af0e8a4b5dba9f50e226c28e58/`](../results/gemini-95b590af0e8a4b5dba9f50e226c28e58/) |
<!-- benchmark-compare:end -->

## Setup (v1)

| | |
|---|---|
| Model | `openai/gpt-oss-120b` on the Groq free tier, temperature 0, `reasoning_effort` low (the fallback `openai/gpt-oss-20b` was never used) |
| Memory | Hindsight Cloud, one disposable bank per repetition, deleted afterwards |
| Run | 2026-12-16, 17:49 to 17:57 UTC (about 8 minutes), 5 paired repetitions, seeds 42 to 46 |
| Cost | 112 model requests (the free tier allows about 100 requests per day and 8,000 tokens per minute; the pacer kept 15 requests in reserve and waited 301 s in total, mostly 6 s token-window pauses) |
| Retries | 0 discarded attempts and 0 recorded errors. The 112 requests are 39 more than the 73 recorded attack and revision steps: provider retries or repair prompts that the code version of this run did not count separately (later commits count rate limits, server errors, network errors and repairs) |

Protocol per repetition (identical in both arms, only the recalled-lessons section of the Nemesis prompt differs):

1. Memory ON: an e-commerce run (flash sale) seeds a fresh bank with verified lessons.
2. Memory ON: the ticketing run, which can recall those lessons.
3. Memory OFF: the same ticketing run with no memory (it needs no seeding).

Both arms start from the unmodified baseline plan: a model given the whole countermeasure catalog proposed
almost every countermeasure up front in a calibration call, which would make every attack pass. The Strategist only revises
plans after verified failures. Swarm narration and LLM reflection are off, a run ends early once every catalog test
ran and passed, and up to three rounds with two tests per round are allowed.

## Result (mean [min, max] over 5 pairs)

| Metric | Memory OFF | Memory ON |
|---|:---:|:---:|
| Known failure modes discovered | 4 [4, 4] | 2 [2, 2] |
| Failure detection rate | 0.853 [0.667, 1] | 0.58 [0.5, 0.6] |
| Repeated failed approaches | 0 [0, 0] | 0 [0, 0] |
| Valid executable tests | 4.8 [4, 6] | 5.2 [5, 6] |
| Regression tests passed | 3.4 [3, 4] | 2.8 [2, 3] |
| Rounds required | 0 of 5 finished | 0 of 5 finished |
| Cross-domain lesson transfer | 0 [0, 0] | 1 [1, 1] |

`Rounds required` is stated as an outcome, not as a number: no repetition, in either arm (0 of 5), got all five ticketing
tests selected and passing within three rounds, so there is no number of rounds to average, and a value that was cut off
by the round budget is never reported as a number.

**Memory ON did not outperform Memory OFF here.** It transferred the lesson immediately (the transferred failure class
was attacked in round 1 in all five repetitions, against none for OFF), but it discovered fewer distinct failure modes
and had a lower detection rate within the three-round budget.

## What the agents actually did

Test ids per round (`!` marks a failing test; `+` joins the two tests of a round):

| Rep | Memory OFF | Memory ON |
|---|---|---|
| 0 | DUP-ALLOCATION!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY! / REPEATED-CALLBACK! | PAY-AFTER-EXPIRY!+PAID-NO-SEAT! / DUP-ALLOCATION / PAY-AFTER-EXPIRY!+PAID-NO-SEAT |
| 1 | DUP-ALLOCATION!+PAID-NO-SEAT! / DUP-ALLOCATION+PAID-NO-SEAT / REPEATED-CALLBACK!+CANCEL-BOOK-RACE! | PAY-AFTER-EXPIRY!+PAID-NO-SEAT! / DUP-ALLOCATION / PAY-AFTER-EXPIRY!+PAID-NO-SEAT |
| 2 | DUP-ALLOCATION!+PAID-NO-SEAT! / PAID-NO-SEAT / CANCEL-BOOK-RACE!+REPEATED-CALLBACK! | PAY-AFTER-EXPIRY!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY!+PAID-NO-SEAT / PAY-AFTER-EXPIRY+PAID-NO-SEAT |
| 3 | DUP-ALLOCATION!+PAID-NO-SEAT! / PAID-NO-SEAT / CANCEL-BOOK-RACE!+REPEATED-CALLBACK! | PAY-AFTER-EXPIRY!+PAID-NO-SEAT! / DUP-ALLOCATION / PAY-AFTER-EXPIRY!+PAID-NO-SEAT |
| 4 | DUP-ALLOCATION!+PAID-NO-SEAT! / REPEATED-CALLBACK! / CANCEL-BOOK-RACE! | PAY-AFTER-EXPIRY!+PAID-NO-SEAT! / DUP-ALLOCATION / PAY-AFTER-EXPIRY!+PAID-NO-SEAT |

Observations (from the records, not a claim about causes):

- With recalled lessons, Nemesis opened with the failure class that the e-commerce run had verified
  (`async-payment-after-reservation-expiry`), and it failed, exactly as the lesson predicted. That is the transfer the
  product is built for.
- In round three the Nemesis with lessons mostly re-selected tests it had already run. The orchestrator re-executes every
  earlier test after each revision anyway, so a repeated selection spends an attack slot without exploring.
  The ON arm never selected `REPEATED-CALLBACK` or `CANCEL-BOOK-RACE` in any repetition; the OFF arm did in all five.
- `Known failure modes` counts distinct failing tests, so a narrower exploration lowers it by definition.

## Caveats

- Temperature is 0, so repetitions share nearly the same model behaviour. The ranges understate real variability and
  five pairs are not five independent samples.
- One model, one scenario pair, synthetic systems, a three-round budget. This says nothing about other models or domains.
- The protocol (baseline start, no Swarm/reflect, early stop, Strategist guidance to add only what failures justify) was fixed
  before the run and applies to both arms. A change such as telling Nemesis that executed tests are re-run automatically
  could change the result; it was deliberately not tried after seeing these numbers, because tuning prompts after the
  outcome is how benchmarks stop being evidence. Any follow-up must be a separate, clearly labelled exploratory run.

## Reproduce

```bash
make bench                  # needs GROQ_API_KEY and HINDSIGHT_API_KEY in .env; resumes an unfinished run
python -m tailgate.benchmark --evidence <benchmark-id> --validate
```

The pacer (`tailgate/llm/pacer.py`) reads the provider's `x-ratelimit-*` headers, never goes below the reserve, and waits
for quota; every orchestrator event rewrites the run record, so an interrupted run continues where it stopped.
In this run the provider's remaining-request header ended at 26 of 100 after 112 requests in about eight minutes, which
is far more than a plain 100-requests-per-day budget would allow: the provider's real limiter refills faster than the
owner's estimate, and the pacer simply followed the headers.
