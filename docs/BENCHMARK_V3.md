# Benchmark v3: pre-registration

This page was written and committed **before any v3 model request was sent**. The commit order in git history is the
proof: this file, then the code that implements protocol v3, then the first v3 record. Everything above the registered-end
marker line (the HTML comment that closes section 9) is the registration and is never edited afterwards: the manifest of the
run stores its SHA-256, and a test fails if the text changes. Deviations and results are appended below that line.

The marker appears once in this file, at the end of the registration, so the stored hash covers the whole registered text
(v2's covered only its first 265 characters, deviation D1 in [BENCHMARK_V2.md](BENCHMARK_V2.md)).

v1 (`results/groq-ffcfecf0cc12480eb84dc225eb0179c9/`, [BENCHMARK.md](BENCHMARK.md)) and v2
(`results/groq-675a440fb8114180843473ca8ffc316b/`, [BENCHMARK_V2.md](BENCHMARK_V2.md)) stay published exactly as measured. v3 is
a **new benchmark** with its own folder, protocol version and seeds. It does not replace v1 or v2, and the three are never
pooled.

## 1. Why a third protocol

v1 and v2 measured `openai/gpt-oss-120b` on Groq, with the standard orchestration and a budget of three rounds. The product
the owner runs and shows is different: it runs Gemini (`gemini-3.5-flash-lite`) with the live profile, the three orchestration
levers of `tailgate/live.py` that were each measured in [REAL_TEST.md](REAL_TEST.md) before they became defaults. A product
that runs Gemini should be measured on Gemini, the way it runs. v3 asks the question of v1 and v2 of that product, and
changes nothing else it is not allowed to change.

Two things in v2 shaped the design:

1. `Rounds required` could not be observed. Three rounds were too few for the scenario's five tests to be selected and fixed:
   5 of 5 Memory OFF repetitions and 2 of 5 Memory ON repetitions never reached it within the budget (the table in
   [BENCHMARK_V2.md](BENCHMARK_V2.md)). v3 gives both arms five rounds, so that it can be observed.
2. v2's only model-visible difference between the arms was the recalled-lessons section of the Nemesis prompt, and the
   Strategist never sees a lesson. v3 keeps exactly that: how recalled lessons are presented is **not** changed, so v3 tests no
   presentation change and there is no second control to compare against.

## 2. Hypotheses

* **H1 (primary, unchanged from v2):** with the same model and settings in both arms, Memory ON discovers more distinct
  failure modes than Memory OFF on the ticketing scenario within the five-round budget: the mean of `known_failure_modes` is
  higher for ON than for OFF.
* **H2 (mechanical check, not a success criterion, unchanged from v2):** Memory ON attacks the transferred failure class in
  round 1, so `cross_domain_transfer` is at least 1 for ON in every repetition and 0 for OFF.

H1 is falsifiable. If ON is equal or lower, v3 says so with the same prominence as a positive result. The ticketing scenario
has five catalog tests, and with five rounds of two tests both arms can attack all of them: if both do in every repetition,
`known_failure_modes` is 5 against 5 and H1 is reported as **equal**, which is not support. That is accepted in advance.

No other hypothesis is registered. Every other metric is reported and none is a success criterion.

## 3. Declared differences from v2

Exactly five, applied identically to both arms and to the e-commerce seeding run. The only difference between the arms stays
the recalled-lessons section of the Nemesis prompt.

| # | v2 | v3 |
|---|---|---|
| D1 | Groq, `openai/gpt-oss-120b`, with a fallback chain | Google Gemini, exactly one model, **`gemini-3.5-flash-lite`**, with no fallback model. A request the model cannot answer after 6 attempts (a 503 "high demand", a timeout, a network error) fails its run, which is then discarded as an infrastructure failure (section 7) |
| D2 | at most 3 rounds, 2 tests per round | at most **5 rounds**, 2 tests per round |
| D3 | the standard orchestration, no levers | the **live profile**, the same three levers in every run of both arms: `fresh_tests`, `revision_repair` and `carry_failures` (`tailgate/live.py`). `fresh_tests` is the sentence v2 added to the Nemesis instructions |
| D4 | seeds 142 to 146, also sent to the provider | seeds **242 to 246**, used for the Verifier's schedule only: the Gemini endpoint refuses a `seed`, so no model seed is sent |
| D5 | paced by Groq's `x-ratelimit-*` headers, 15 requests in reserve | paced by the app's own request limiter, which counts every request of every process on this machine (section 6), with **100 requests in reserve** |

Everything else is unchanged and is part of the registration: temperature **0.6**, sent with every chat completion request;
JSON mode; both arms start from the unmodified baseline plan (no model call); Swarm narration and LLM reflection are off; a
run ends early once every catalog test ran and passed; only the ON arm seeds memory, with one e-commerce run per repetition;
the Hindsight bank configuration and verified-only filters, one disposable bank per repetition attempt (deleted afterwards);
the seven metric definitions in `tailgate/benchmark.py::metrics`; and the evidence gate's structure (section 9).

Changes in the code since v2 are additive: they do not alter any prompt, request or call order of a v1 or v2 run, and tests
assert that the v1 and v2 requests stay byte-identical to the registered ones and that a v3 request carries the registered
model, temperature and levers and no seed.

## 4. Design

* n = **5 paired repetitions**. Repetition *i* uses seed `242 + i` for the Verifier's schedule, in both arms and in the seeding
  run.
* Per repetition: (1) ON arm, an e-commerce run that seeds a fresh Hindsight bank with verified lessons; (2) ON arm, the
  ticketing run, which can recall them; (3) OFF arm, the same ticketing run with no memory. The three run one after another.
* The registered request is `{"provider": "gemini", "repetitions": 5, "seed": 242, "attempts": 3, "protocol": "v3"}`.

## 5. Metrics

The same seven as v1 and v2, each computed from recorded results by the unchanged `metrics()` function. The direction decides
what "better" means in the verdict; it is fixed here and not chosen after the data.

| Metric | Better is |
|---|---|
| Known failure modes discovered | higher |
| Failure detection rate | higher |
| Repeated failed approaches | lower |
| Valid executable tests | higher |
| Regression tests passed | higher |
| Rounds required | lower (see the rule below) |
| Cross-domain lesson transfer | higher |

**The rule for a repetition that did not finish.** `Rounds required` is the earliest round after which every catalog test of
the scenario has been selected and its latest regression passed. A repetition that did not get there within five rounds has no
number of rounds. That is a **measured outcome** ("did not finish within 5 rounds"), not a missing value: it is never
imputed, never averaged and never shown as a number of rounds. For each arm the report states how many repetitions finished
(*k* of 5) and, among those, the median number of rounds. The verdict compares *k* first (more finished is better); when both
arms finished the same number, above zero, the lower median is better; when neither arm finished in any repetition the two are
equal. The other six metrics are compared by their means, as in v2.

**Exploratory metrics** (labelled as such everywhere, never replacing or reweighting a primary metric, never part of the
verdict), the two of v2, computed from the committed raw records:

* `redundant_selections`: over rounds 2 and later, the number of selected test ids that had already been selected in an
  earlier round of the same run.
* `distinct_tests_selected`: the number of distinct catalog tests selected over the run.

The requests a benchmark spends are reported for the benchmark as a whole (the manifest's `requests_used`, which counts what
this process sent through the limiter), not per run.

## 6. Quota arithmetic and pacing

* The limiter is the file-locked counter the live API uses (`/var/lib/tailgate/state/gemini-quota.*`). It counts every request
  of every process, retries and 503s included, over a rolling 24 hours, with a cap of 400 and at most 20 per minute. The
  benchmark runs behind a limiter whose cap is **300**, the 400 less a reserve of 100: it never sends a request that would take
  the 24-hour count above 300, so it never spends the last 100 of the 400, which stay for the owner's live demos. When the
  window is full it waits, reports that it is waiting, and resumes by itself.
* Runs: 5 repetitions x 3 runs = **15 runs**. The 29 recorded real-model runs (`tailgate/public.py::REAL_RUN_REQUESTS`)
  spent 4 to 10 requests each, median 6, at a budget of three rounds. At five rounds a run can take up to 5/3 as many: a
  ceiling of 17 requests per run. Of the 199 requests to `gemini-3.5-flash-lite` in the committed ledgers under
  `results/real-test/`, 37 were answered 503, and a retry spends a request, so the ceiling is raised by a fifth, to **20 per
  run**. 15 x 20 = **300**, which is the cap.
* The expectation is lower than the ceiling: the median of 6 scaled to five rounds is 10 per run, about 150 requests (an
  estimate made before the run, not a measurement). The ceiling is stated because a benchmark that would need more than the
  cap does not get it: it waits, and if the hackathon deadline arrives first it is published as incomplete (section 7).
* Other use of the key (the owner's demos, tests of the product) takes from the same window, so the benchmark may take more
  than a day. Nothing is paused or hurried to fit a clock; looking at partial results changes nothing about the run.

## 7. Stop rules

* The benchmark stops after the 5th accepted pair. n is **not** extended on the basis of results: adding repetitions after
  seeing data is optional stopping.
* An attempt of a repetition is discarded **only** for an infrastructure or validity reason: a run did not complete, has a
  recorded error (this includes a request the model could not answer after 6 attempts), answered with a model other than
  `gemini-3.5-flash-lite`, the seeding run failed, or Memory ON recalled nothing. Never because of a metric value. At most 3
  attempts per repetition; every discarded attempt stays in the manifest and in `discarded/`.
* If 3 attempts of one repetition fail, the benchmark is marked `failed` and published as incomplete with the n reached. It is
  not restarted with changed code: changed code would be a new protocol version with its own pre-registration.
* Provider limits are normal operation, not failures: the limiter waits and the run resumes by itself. If the hackathon
  deadline arrives first, the n reached is published as **incomplete, n of 5**, with its checksums, and nothing is
  extrapolated.

## 8. Reporting

Whatever v3 shows is published, including if Memory ON is not better. The report contains:

* for every metric and repetition, the OFF value, the ON value and the paired difference ON minus OFF, then mean
  [minimum, maximum] per arm and the mean paired difference; for `Rounds required`, how many repetitions finished in each arm
  and the median rounds among them, in words, as section 5 defines;
* an exact two-sided **sign test** over the repetitions with a non-zero paired difference (ties are dropped), labelled
  **descriptive**. With 5 pairs and no ties the smallest possible two-sided p-value is 2 x (1/2)^5 = 0.0625, so p < 0.05 is
  unattainable by construction; the p-value is never used to declare success;
* a verdict line computed from the data, with the same rule and the same sentence as v2 ("Memory ON was not better on *k* of
  7 metrics", or "better on all 7") and the counts better, equal, worse and not measurable behind it; the direction table
  above and the rule for `Rounds required` decide each metric, and a metric the rule cannot compare is counted as not
  measurable;
* the attack sequence of every repetition (test ids by round, failing or passing);
* request counts, provider incidents (rate limits, server errors, network errors), time spent waiting for quota and every
  discarded attempt;
* the exploratory metrics, labelled exploratory;
* v1, v2 and v3 side by side in the README, in [BENCHMARK.md](BENCHMARK.md) and in the Lab, each labelled with protocol,
  model, temperature, n, request counts and evidence folder.

If ON is not better, an honest analysis section is added. Prompts are **not** iterated in search of a win. Any later
experiment is protocol v4 with its own pre-registration, and every version that was run stays published.

## 9. Provenance and isolation

* The benchmark runs from a separate `git worktree` pinned at a commit that contains this file and the code that implements v3,
  with its own virtualenv, a copy of `.env` with mode 600, and the limiter state shared with the live API (section 6). Work on
  `main` (UI, domains, docs) cannot change the code that produces the evidence.
* The manifest records `protocol_version` `v3`, the git revision and whether the tree was clean, the temperature, the model, the
  three levers, the round budget, and the SHA-256 of the registered part of this file.
* The evidence gate accepts a v3 folder only if: it is completed with 5 pairs; its request equals the registered request; the
  seeds are 242 to 246; the recorded temperature, model, levers and budget match this page; the git revision is present and
  the tree was clean; the registration hash matches; every checksum matches; every run is complete, error-free and answered
  by `gemini-3.5-flash-lite` alone; the three levers are on in every run; the ON arm recalled lessons and the OFF arm never
  read memory; and the stored summary equals the one recomputed from the raw records.
* Raw records are copied unchanged from the worktree's `results/<id>/` into the main tree and committed.

<!-- registered:end -->

## Deviations from the registration

None. The benchmark ran from a clean worktree pinned at `e246787` (the commit with the v3 code, after this registration in
`a548558`), with the registered request and no other settings. No attempt was discarded, nothing was extended or restarted,
and the manifest and the 15 raw records in `results/gemini-95b590af0e8a4b5dba9f50e226c28e58/` are byte-identical to the
worktree's. The evidence gate that validated it is the one this page registered (section 9).

## Results

<!-- results:start -->
`gemini-95b590af0e8a4b5dba9f50e226c28e58`: 5 of 5 paired repetitions, `gemini-3.5-flash-lite`, temperature 0.6, git revision `e24678774414` (clean tree), 109 model requests, 0 s waiting for quota, provider incidents: server_error 19, 0 attempts discarded. Evidence: [`results/gemini-95b590af0e8a4b5dba9f50e226c28e58/`](../results/gemini-95b590af0e8a4b5dba9f50e226c28e58/).

**Verdict, computed from the data:** Memory ON was not better on 5 of 7 metrics. better on 2, equal on 3, worse on 2, not measurable on 0

Every repetition, the paired difference (ON minus OFF) and the mean [min, max] per arm:

| Metric | Better is | Arm | rep 1 | rep 2 | rep 3 | rep 4 | rep 5 | mean [min, max] |
|---|---|---|---|---|---|---|---|---|
| Known failure modes discovered | higher | 🔕 OFF | 2 | 4 | 2 | 3 | 3 | 2.8 [2, 4] |
| | | 🔔 ON | 3 | 3 | 3 | 2 | 3 | 2.8 [2, 3] |
| | | ON − OFF | +1 | -1 | +1 | -1 | +0 | mean +0 |
| Failure detection rate | higher | 🔕 OFF | 0.4 | 0.8 | 0.4 | 0.6 | 0.429 | 0.526 [0.4, 0.8] |
| | | 🔔 ON | 0.429 | 0.5 | 0.571 | 0.4 | 0.429 | 0.466 [0.4, 0.571] |
| | | ON − OFF | +0.0286 | -0.3 | +0.171 | -0.2 | +0 | mean -0.06 |
| Repeated failed approaches | lower | 🔕 OFF | 0 | 0 | 0 | 0 | 0 | 0 [0, 0] |
| | | 🔔 ON | 0 | 0 | 0 | 0 | 0 | 0 [0, 0] |
| | | ON − OFF | +0 | +0 | +0 | +0 | +0 | mean +0 |
| Valid executable tests | higher | 🔕 OFF | 5 | 5 | 5 | 5 | 7 | 5.4 [5, 7] |
| | | 🔔 ON | 7 | 6 | 7 | 5 | 7 | 6.4 [5, 7] |
| | | ON − OFF | +2 | +1 | +2 | +0 | +0 | mean +1 |
| Regression tests passed | higher | 🔕 OFF | 5 | 5 | 5 | 5 | 5 | 5 [5, 5] |
| | | 🔔 ON | 5 | 5 | 5 | 5 | 5 | 5 [5, 5] |
| | | ON − OFF | +0 | +0 | +0 | +0 | +0 | mean +0 |
| Rounds required | lower | 🔕 OFF | 3 | 3 | 3 | 3 | 4 | 3.2 [3, 4] |
| | | 🔔 ON | 4 | 3 | 4 | 3 | 4 | 3.6 [3, 4] |
| | | ON − OFF | +1 | +0 | +1 | +0 | +0 | mean +0.4 |
| Cross-domain lesson transfer | higher | 🔕 OFF | 0 | 0 | 0 | 0 | 0 | 0 [0, 0] |
| | | 🔔 ON | 1 | 1 | 1 | 1 | 1 | 1 [1, 1] |
| | | ON − OFF | +1 | +1 | +1 | +1 | +1 | mean +1 |

Exact two-sided sign test over the repetitions with a non-zero difference (ties dropped). It is descriptive: with 5 pairs and no ties the smallest possible p is 0.0625, so p below 0.05 is unattainable by construction and no p-value is used to declare success. The p-value is undefined when no pair differs.

| Metric | ON better | ON worse | ties | exact two-sided p |
|---|:---:|:---:|:---:|:---:|
| Known failure modes discovered | 2 | 2 | 1 | 1 |
| Failure detection rate | 2 | 2 | 1 | 1 |
| Repeated failed approaches | 0 | 0 | 5 | undefined |
| Valid executable tests | 3 | 0 | 2 | 0.25 |
| Regression tests passed | 0 | 0 | 5 | undefined |
| Rounds required | 2 | 0 | 3 | 0.5 |
| Cross-domain lesson transfer | 5 | 0 | 0 | 0.0625 |

Attack sequences (test ids by round, `!` marks a failing test, `+` joins the tests of a round):

| Rep | seed | 🔕 OFF | 🔔 ON |
|---|---|---|---|
| 1 | 242 | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / PAID-NO-SEAT+CANCEL-BOOK-RACE / REPEATED-CALLBACK | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / REPEATED-CALLBACK!+PAID-NO-SEAT / CANCEL-BOOK-RACE / PAY-AFTER-EXPIRY+DUP-ALLOCATION |
| 2 | 243 | DUP-ALLOCATION!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY!+REPEATED-CALLBACK! / CANCEL-BOOK-RACE | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / REPEATED-CALLBACK!+PAID-NO-SEAT / CANCEL-BOOK-RACE+PAY-AFTER-EXPIRY |
| 3 | 244 | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / REPEATED-CALLBACK+PAID-NO-SEAT / CANCEL-BOOK-RACE | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / PAY-AFTER-EXPIRY!+DUP-ALLOCATION / REPEATED-CALLBACK!+PAID-NO-SEAT / CANCEL-BOOK-RACE |
| 4 | 245 | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / PAID-NO-SEAT+REPEATED-CALLBACK! / CANCEL-BOOK-RACE | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / REPEATED-CALLBACK+PAID-NO-SEAT / CANCEL-BOOK-RACE |
| 5 | 246 | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / REPEATED-CALLBACK!+PAID-NO-SEAT / PAY-AFTER-EXPIRY+DUP-ALLOCATION / CANCEL-BOOK-RACE | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / PAID-NO-SEAT+CANCEL-BOOK-RACE / REPEATED-CALLBACK! / PAY-AFTER-EXPIRY+DUP-ALLOCATION |

Exploratory metrics, labelled exploratory and never part of the verdict:

| Exploratory metric | 🔕 OFF | 🔔 ON |
|---|:---:|:---:|
| Redundant selections (exploratory) | 0.4 [0, 2] | 1.4 [0, 2] |
| Distinct tests selected (exploratory) | 5 [5, 5] | 5 [5, 5] |
<!-- results:end -->

## Reading the v3 result

Written by hand after the report above was generated. Nothing was changed in response to the data: the benchmark ran from the
pinned, clean worktree, no prompt was iterated, and the registration forbids tuning it.

**The hypotheses.** H1, the primary one, was not supported: Memory ON discovered 2.8 [2, 3] distinct failure modes and Memory
OFF 2.8 [2, 4], a mean paired difference of 0 (ON higher in 2 repetitions, lower in 2, tied in 1). The registration accepted
this outcome in advance: equal is not support. H2, the mechanical check, held: the transferred failure class
(`TK-PAY-AFTER-EXPIRY`) was among ON's first-round attacks in all five repetitions, so `cross_domain_transfer` was 1 for ON in
every repetition and 0 for OFF in every repetition.

**What the records say about H2.** The metric is 0 for OFF by construction, because OFF recalls nothing. The attack
sequences show that OFF also attacked `TK-PAY-AFTER-EXPIRY` in round 1 in 4 of its 5 repetitions (all but repetition 2), so
recalling the lesson did not change which test came first in those. ON recalled 9 or 10 lessons in every repetition, and every
seeding run completed and retained 3 verified experiences. What the lesson contributed to ON's choices cannot be told apart
from the model's own habit with this design.

**Where ON was ahead and where it was not.** ON ran more valid executable tests (6.4 against 5.4), but the difference is
exactly its extra redundant selections (exploratory: 1.4 [0, 2] against 0.4 [0, 2], with 5 distinct tests in both arms): ON
re-selected tests it had already run more often, which adds executions and no coverage. ON needed more rounds: all ten runs
finished, so every run has a number of rounds, and by the registered rule (the same number finished, so the lower median is
better) ON is worse, with a median of 4 against 3 (ON needed more rounds in 2 repetitions and the same number in 3). ON
detected a slightly smaller share of failures (0.466 [0.4, 0.571] against 0.526 [0.4, 0.8]; ON higher in 2 repetitions, lower
in 2, tied in 1). Both arms ended every run with all five catalog checks passing in the final regression (5 of 5 in all ten
runs), and neither repeated a failed approach. The verdict counts follow the directions fixed in the registration: better on 2,
equal on 3, worse on 2, not measurable on 0.

**Against v1 and v2.** In v1 ON found 2 failure modes against 4 for OFF, in v2 4 against 4.4, and here 2.8 against 2.8. The gap
in OFF's favour of v1 and v2 is absent, and ON is not ahead either. Three things changed at once relative to v2, as the
registration declared (the provider and model, five rounds, and the live profile's levers), so the data cannot say which of
them closed the gap, and nothing here tests it. v3 did remove the observation problem of v2: with five rounds, "Rounds
required" has a number in every repetition of both arms.

**What it does and does not show.** One model, two synthetic scenarios, five pairs, and a design in which p below 0.05 is
unreachable (the smallest p of any metric here is 0.0625, for `Cross-domain lesson transfer`): v3 does not show that Hindsight
memory makes the agents discover more failure modes, and it does not show that it cannot. It adds that, on Gemini with the live
profile, a verified lesson is stored and recalled in every repetition, that the first-round attack already contained the
transferred class without the lesson in most repetitions, and that memory came with some extra rounds and re-selected tests.
Tailgate therefore keeps claiming for memory only what is measured: verified lessons persist and transfer across domains. An
improvement in discovery is not demonstrated by any of the three benchmarks.

**Provider trouble and cost.** 19 of the 109 requests were answered 503 "high demand" (17.4%; the registration expected about
a fifth) and the client retried them within its six attempts: no run failed, no attempt was discarded, and the benchmark never
waited for the request limiter (the 24-hour window stood at 290 of its 300 cap when it finished). It took about 8.5 minutes and
7.3 requests per run on average, against the 10 the registration expected and the 20 it allowed.

**What is not done.** The prompt is not iterated in search of a better number. A further experiment would be protocol v4, with
its own pre-registration; none has been run, and every version that was run stays published.