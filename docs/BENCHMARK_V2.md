# Benchmark v2: pre-registration

This page was written and committed **before any v2 model request was sent**. The commit order in git history is the
proof: this file, then the code that implements protocol v2, then the first v2 record. Everything above the line
`<!-- registered:end -->` is the registration and is never edited afterwards (the manifest of the run stores its SHA-256,
and a test fails if the text changes). Deviations and results are appended below that line.

v1 (`results/groq-ffcfecf0cc12480eb84dc225eb0179c9/`, [BENCHMARK.md](BENCHMARK.md)) stays published exactly as measured.
v2 is a **new benchmark** with its own folder, protocol version and seeds. It does not replace v1 and the two are never pooled.

## 1. Why a second protocol

v1 (5 paired repetitions, `openai/gpt-oss-120b`, temperature 0) found that Memory ON did not outperform Memory OFF. Two
weaknesses of v1 are known, and they are the only things v2 is allowed to address:

1. At temperature 0 the repetitions were nearly identical, so the reported ranges understate variability.
2. The Nemesis was never told that the orchestrator re-runs every executed test automatically after each plan revision.
   In v1 the ON arm kept re-selecting tests it had already run, spending attack slots without exploring.

## 2. Hypothesis

* **H1 (primary):** with those two weaknesses addressed, Memory ON discovers more distinct failure modes than Memory OFF
  on the ticketing scenario within the three-round budget: the mean of `known_failure_modes` is higher for ON than for OFF.
* **H2 (mechanical check, not a success criterion):** Memory ON still attacks the transferred failure class in round 1,
  so `cross_domain_transfer` is at least 1 for ON in every repetition and 0 for OFF.

H1 is falsifiable. If ON is equal or lower, v2 says so, with the same prominence as a positive result.

## 3. Declared changes

Exactly three, applied identically to both arms and to the e-commerce seeding run. The only difference between the
arms stays the recalled-lessons section of the Nemesis prompt.

| # | v1 | v2 |
|---|---|---|
| C1 | Nemesis system instructions without the sentence below | one sentence appended to the shared Nemesis instructions: *"Every executed test is re-run automatically after each plan revision, so choose tests that have not run yet."* |
| C2 | temperature 0 | fixed temperature **0.6**, sent with every chat completion request |
| C3 | seeds 42 to 46 | seeds **142 to 146** |

Everything else is unchanged and is part of the registration: model `openai/gpt-oss-120b` with the same fallback chain
and `reasoning_effort` low, JSON mode, maximum 3 rounds and 2 tests per round, both arms start from the unmodified
baseline plan, Swarm narration and LLM reflection are off, a run ends early once every catalog test ran and passed,
only the ON arm seeds memory (one e-commerce run per repetition), the Hindsight bank configuration and verified-only
filters, one disposable bank per repetition attempt (deleted afterwards), the seven metric definitions in
`tailgate/benchmark.py::metrics`, and the evidence gate.

Changes in the code since v1 are additive and do not alter any prompt, request or call order: the protocol version, git
provenance, per-pair checksums and Hindsight operation records. Tests assert that the v1 requests are byte-identical to
the protocol-v1 ones and that the v2 requests differ from them only by C1 and C2.

## 4. Design

* n = **5 paired repetitions**, repetition *i* uses seed `142 + i` for the verifier schedule and for the provider `seed`
  parameter, in both arms and in the seeding run.
* Per repetition: (1) ON arm, e-commerce run that seeds a fresh Hindsight bank with verified lessons; (2) ON arm,
  ticketing run that can recall them; (3) OFF arm, the same ticketing run with no memory.
* The registered request is `{"provider": "groq", "repetitions": 5, "seed": 142, "attempts": 3, "protocol": "v2"}`.

## 5. Metrics

The same seven as v1, each computed from recorded results by the unchanged `metrics()` function. The direction decides
what "better" means in the verdict; it is fixed here and not chosen after the data.

| Metric | Better is |
|---|---|
| Known failure modes discovered | higher |
| Failure detection rate | higher |
| Repeated failed approaches | lower |
| Valid executable tests | higher |
| Regression tests passed | higher |
| Rounds required | lower (`TBD` when any repetition never reached all five tests: a censored value is never reported as a number) |
| Cross-domain lesson transfer | higher |

**Exploratory metrics** (labelled as such everywhere, never replacing or reweighting a primary metric, never part of the
verdict), computed from `rounds[].attack.test_ids` of the committed raw records:

* `redundant_selections`: over rounds 2 and later, the number of selected test ids that had already been selected in an
  earlier round of the same run.
* `distinct_tests_selected`: the number of distinct catalog tests selected over the run.

## 6. Stop rules

* The benchmark stops after the 5th accepted pair. n is **not** extended on the basis of results (the brief's ceiling of
  8 is not used: adding repetitions after seeing data is optional stopping).
* An attempt of a repetition is discarded **only** for an infrastructure or validity reason: the run did not complete, has
  a recorded error, mixed models (the fallback answered), the seeding run failed, or Memory ON recalled nothing. Never
  because of a metric value. At most 3 attempts per repetition; every discarded attempt stays in the manifest and in
  `discarded/`.
* If 3 attempts of one repetition fail, the benchmark is marked `failed` and published as incomplete with the n reached. It
  is not restarted with changed code: changed code would be a new protocol version with its own pre-registration.
* Provider rate limits are normal operation, not failures. The pacer follows the provider's `x-ratelimit-*` headers, keeps
  15 requests in reserve for the owner's live demo and resumes by itself, so the run may take many hours. If the hackathon
  deadline arrives first, the n reached is published as **incomplete, n of 5**, with its checksums, and nothing is
  extrapolated; the README cells of an unfinished benchmark stay `TBD`.
* Looking at partial results (the Lab shows progress) changes nothing about the run.

## 7. Reporting

Whatever v2 shows is published, including if Memory ON is still not better. The report contains:

* for every metric and repetition, the OFF value, the ON value and the paired difference ON minus OFF, then mean
  [minimum, maximum] per arm and the mean paired difference;
* an exact two-sided **sign test** over the repetitions with a non-zero paired difference (ties are dropped), labelled
  **descriptive**. With 5 pairs and no ties the smallest possible two-sided p-value is 2 x (1/2)^5 = 0.0625, so p < 0.05 is
  unattainable by construction; the p-value is never used to declare success;
* a verdict line computed from the data with the direction table: for example "Memory ON was better on 1, equal on 2, worse
  on 3 and not measurable on 1 of 7 metrics";
* the attack sequence of every repetition (test ids by round, failing or passing);
* request counts, provider incidents (rate limits, server errors, network errors, repair prompts), time spent waiting for
  quota and every discarded attempt;
* the exploratory metrics, labelled exploratory;
* v1 and v2 side by side in the README, in [BENCHMARK.md](BENCHMARK.md) and in the Lab, each labelled with protocol, model,
  temperature, n, request counts and evidence folder. Cells without a value stay `TBD`.

If ON is still not better, an honest analysis section is added. Prompts are **not** iterated in search of a win. Any later
experiment is protocol v3 with its own pre-registration, and every version that was run stays published.

## 8. Provenance and isolation

* The benchmark runs from a separate `git worktree` pinned at a commit that contains this file, with its own virtualenv, a
  copy of `.env` with mode 600, and `RUNS_DIR` pointing at the main checkout's `runs/` so the quota state is shared. Work on
  `main` (UI, domains, docs) cannot change the code that produces the evidence.
* The manifest records `protocol_version` `v2`, the git revision and whether the tree was clean, the temperature, the exact
  Nemesis sentence, and the SHA-256 of the registered part of this file.
* The evidence gate accepts a v2 folder only if: it is completed with 5 pairs; its request equals the registered request;
  the seeds are 142 to 146; the recorded temperature and sentence match this page; the git revision is present and the tree
  was clean; the registration hash matches; every checksum matches; every run is complete, error-free and single-model; the
  ON arm recalled lessons and the OFF arm never read memory; and the stored summary equals the one recomputed from the raw
  records.
* Raw records are copied unchanged from the worktree's `results/<id>/` into the main tree and committed.

<!-- registered:end -->

## Deviations from the registration

Nothing about the protocol, the request, the prompts, the seeds, the metrics or the stop rules deviates from the
registration above. One statement about the provenance tooling was too strong, and it is corrected here (this section is
outside the registered text, which is unchanged):

* **D1, scope of the stored registration hash (found 2026-12-17, before any v2 result existed).** The registration says
  the manifest stores the SHA-256 of the registered part of this page. The code computes it over the text before the
  *first* occurrence of the marker string, and that string also appears inline in this page's introduction, so the value
  stored in the manifest (`preregistration_sha256`, `4176a2cb4f1e...`) covers only the first 265 characters. The
  registration itself was never edited: the whole registered section (9,055 characters, SHA-256 `7894d6c361f7...`) is
  byte-identical today and in commit `56d2aac`, which preceded the code and the first request. It is protected by
  `tests/test_protocol.py` in two ways that do not depend on the manifest: the full-text SHA-256, and a comparison with
  the text in `56d2aac` read from git history. The frozen benchmark code was not changed to repair the narrower hash.

## Results

<!-- results:start -->
`groq-675a440fb8114180843473ca8ffc316b`: 5 of 5 paired repetitions, `openai/gpt-oss-120b`, temperature 0.6, git revision `373616638fb7` (clean tree), 94 model requests, 405 min waiting for quota, provider incidents: rate_limited 11, 0 attempts discarded. Evidence: [`results/groq-675a440fb8114180843473ca8ffc316b/`](../results/groq-675a440fb8114180843473ca8ffc316b/).

**Verdict, computed from the data:** Memory ON was not better on 4 of 7 metrics. better on 3, equal on 1, worse on 2, not measurable on 1

Every repetition, the paired difference (ON minus OFF) and the mean [min, max] per arm:

| Metric | Better is | Arm | rep 1 | rep 2 | rep 3 | rep 4 | rep 5 | mean [min, max] |
|---|---|---|---|---|---|---|---|---|
| Known failure modes discovered | higher | 🔕 OFF | 4 | 5 | 5 | 4 | 4 | 4.4 [4, 5] |
| | | 🔔 ON | 4 | 5 | 4 | 4 | 3 | 4 [3, 5] |
| | | ON − OFF | +0 | +0 | -1 | +0 | -1 | mean -0.4 |
| Failure detection rate | higher | 🔕 OFF | 0.8 | 1 | 1 | 0.8 | 0.8 | 0.88 [0.8, 1] |
| | | 🔔 ON | 0.8 | 1 | 0.8 | 0.667 | 0.6 | 0.773 [0.6, 1] |
| | | ON − OFF | +0 | +0 | -0.2 | -0.133 | -0.2 | mean -0.107 |
| Repeated failed approaches | lower | 🔕 OFF | 0 | 0 | 0 | 0 | 0 | 0 [0, 0] |
| | | 🔔 ON | 0 | 0 | 0 | 0 | 0 | 0 [0, 0] |
| | | ON − OFF | +0 | +0 | +0 | +0 | +0 | mean +0 |
| Valid executable tests | higher | 🔕 OFF | 5 | 5 | 5 | 5 | 5 | 5 [5, 5] |
| | | 🔔 ON | 5 | 5 | 5 | 6 | 5 | 5.2 [5, 6] |
| | | ON − OFF | +0 | +0 | +0 | +1 | +0 | mean +0.2 |
| Regression tests passed | higher | 🔕 OFF | 3 | 1 | 2 | 4 | 4 | 2.8 [1, 4] |
| | | 🔔 ON | 5 | 4 | 5 | 5 | 4 | 4.6 [4, 5] |
| | | ON − OFF | +2 | +3 | +3 | +1 | +0 | mean +1.8 |
| Rounds required | lower | 🔕 OFF | — | — | — | — | — | 0 of 5 finished |
| | | 🔔 ON | 3 | — | 3 | 3 | — | 3 of 5 finished, median 3 |
| | | ON − OFF | — | — | — | — | — | — |
| Cross-domain lesson transfer | higher | 🔕 OFF | 0 | 0 | 0 | 0 | 0 | 0 [0, 0] |
| | | 🔔 ON | 1 | 0 | 0 | 0 | 1 | 0.4 [0, 1] |
| | | ON − OFF | +1 | +0 | +0 | +0 | +1 | mean +0.4 |

**Rounds required.** A repetition that did not get every test of the scenario selected and passing within the round budget (3 rounds) has no number of rounds (— in the table): that is a measured outcome, not a missing value, and nothing is imputed. Memory OFF: 0 of 5 finished. Memory ON: 3 of 5 finished, median 3.

Exact two-sided sign test over the repetitions with a non-zero difference (ties dropped). It is descriptive: with 5 pairs and no ties the smallest possible p is 0.0625, so p below 0.05 is unattainable by construction and no p-value is used to declare success. The p-value is undefined when no pair differs.

| Metric | ON better | ON worse | ties | exact two-sided p |
|---|:---:|:---:|:---:|:---:|
| Known failure modes discovered | 0 | 2 | 3 | 0.5 |
| Failure detection rate | 0 | 3 | 2 | 0.25 |
| Repeated failed approaches | 0 | 0 | 5 | undefined |
| Valid executable tests | 1 | 0 | 4 | 1 |
| Regression tests passed | 4 | 0 | 1 | 0.125 |
| Rounds required | 0 | 0 | 0 | undefined |
| Cross-domain lesson transfer | 2 | 0 | 3 | 0.5 |

Attack sequences (test ids by round, `!` marks a failing test, `+` joins the tests of a round):

| Rep | seed | 🔕 OFF | 🔔 ON |
|---|---|---|---|
| 1 | 142 | DUP-ALLOCATION!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY!+REPEATED-CALLBACK! / CANCEL-BOOK-RACE | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / REPEATED-CALLBACK!+PAID-NO-SEAT / CANCEL-BOOK-RACE! |
| 2 | 143 | DUP-ALLOCATION! / PAY-AFTER-EXPIRY!+REPEATED-CALLBACK! / PAID-NO-SEAT!+CANCEL-BOOK-RACE! | DUP-ALLOCATION!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY!+REPEATED-CALLBACK! / CANCEL-BOOK-RACE! |
| 3 | 144 | DUP-ALLOCATION!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY!+REPEATED-CALLBACK! / CANCEL-BOOK-RACE! | DUP-ALLOCATION!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY!+REPEATED-CALLBACK! / CANCEL-BOOK-RACE |
| 4 | 145 | DUP-ALLOCATION!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY!+REPEATED-CALLBACK! / CANCEL-BOOK-RACE | DUP-ALLOCATION!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY!+REPEATED-CALLBACK! / CANCEL-BOOK-RACE+REPEATED-CALLBACK |
| 5 | 146 | DUP-ALLOCATION!+PAID-NO-SEAT! / PAY-AFTER-EXPIRY!+REPEATED-CALLBACK! / CANCEL-BOOK-RACE | PAY-AFTER-EXPIRY!+DUP-ALLOCATION! / REPEATED-CALLBACK!+PAID-NO-SEAT / CANCEL-BOOK-RACE |

Exploratory metrics, labelled exploratory and never part of the verdict:

| Exploratory metric | 🔕 OFF | 🔔 ON |
|---|:---:|:---:|
| Redundant selections (exploratory) | 0 [0, 0] | 0.2 [0, 1] |
| Distinct tests selected (exploratory) | 5 [5, 5] | 5 [5, 5] |
<!-- results:end -->

## Reading the v2 result

Written by hand after the report above was generated. Nothing was changed in response to the data: the benchmark ran from the
pinned, clean worktree, the prompt was not iterated, and the registration forbids tuning it.

**The hypotheses.** H1, the primary one, was not supported. Memory ON discovered 4 [3, 5] distinct failure modes against
4.4 [4, 5] for Memory OFF, a mean paired difference of -0.4: ON was lower in 2 repetitions, tied in 3 and higher in none. The
sign test is descriptive, cannot reach p below 0.05 with 5 pairs, and is not used to declare anything. H2, the mechanical
check, held in 2 of 5 repetitions instead of all five: ON attacked the transferred failure class (`TK-PAY-AFTER-EXPIRY`) in
round 1 in repetitions 1 and 5, and only in round 2 in repetitions 2 to 4.

**What the records show about H2.** All five e-commerce seeding runs completed and retained the same three verified
experiences, and every ON ticketing run recalled lessons of all three failure classes, among them the one that
`TK-PAY-AFTER-EXPIRY` belongs to. So memory did its part in every repetition. In three of them the Nemesis chose other tests
first. In v1, at temperature 0, the same transfer happened in all five repetitions (1 [1, 1]). v2 changed the temperature
to 0.6 and added one sentence to the Nemesis instructions at the same time, so the data cannot say which of the two changed
how often the lesson was used first, and nothing here tests it.

**Where ON was ahead, and where it was not.** Descriptively, ON passed more regression tests (4.6 [4, 5] against 2.8 [1, 4],
higher in 4 repetitions and tied in 1), ran slightly more valid executable tests (5.2 against 5), and carried a lesson into
the new domain in round 1 twice against never for OFF. OFF detected a larger share of the failures (0.88 [0.8, 1] against
0.773 [0.6, 1]; ON lower in 3 repetitions, tied in 2). The verdict counts the metrics the registration lists, in the
directions it fixed: better on 3, equal on 1, worse on 2, not measurable on 1.

**Against v1.** In v1 ON found 2 failure modes against 4 for OFF; in v2 it was 4 against 4.4. The gap narrowed and did not
reverse. The weakness the registration named in v1, ON re-selecting tests it had already run, was rare in v2 (exploratory:
0.2 [0, 1] redundant selections per ON run, one in five repetitions, against 0 for OFF). At temperature 0.6 the five
repetitions differ from one another, which the nearly identical temperature-0 repetitions of v1 could not show.

**What it does and does not show.** One model, two synthetic scenarios, five pairs, and a design in which p below 0.05 is
unreachable: v2 does not show that Hindsight memory makes the agents discover more failure modes, and it does not show that it
cannot. It shows that a verified lesson is stored, recalled and available in every repetition, and that whether the model
acts on it first varies. Tailgate therefore claims for memory only what is measured: verified lessons persist and transfer
across domains. An improvement in discovery is not demonstrated.

**What is not done.** The prompt is not iterated in search of a better number. A further experiment would be protocol v3, with
its own pre-registration; none has been run, and every version that was run stays published.

## Presentation change (2026-12-18)

This changes how the result is worded on the published pages, not the protocol, the data or the verdict. The registered text
above (sections 5 to 7) says that a metric that cannot be measured is shown with a three-letter placeholder instead of a
number; that text is unchanged, and so is every raw record under `results/groq-675a440fb8114180843473ca8ffc316b/`.

The metric concerned is **Rounds required**. A repetition that did not get all five ticketing tests selected and passing
within the three-round budget has no number of rounds. That is a measured outcome, not a missing value: the run ended and
what happened is known. The README table, the generated results block above, `BENCHMARK.md` and the Lab (its Rounds tile, its data
table and its metric key) therefore say it in words and counts, and take no mean over the repetitions that did not finish:

| Arm | The pages say | What it means |
|---|---|---|
| Memory OFF | 0 of 5 finished | no repetition got all five tests within 3 rounds |
| Memory ON | 3 of 5 finished, median 3 | repetitions 1, 3 and 4 needed 3 rounds; repetitions 2 and 5 did not finish |

"Finished" counts the repetitions that have a number of rounds, and the median is taken over those alone. The paired
difference of a repetition in which either arm did not finish is not defined, so the sign test for this metric has no pair
to compare and its p-value is said to be undefined. The same words are used for v1 (0 of 5 finished in both arms). The
verdict is unchanged: it is computed from the same records by the same rule, and its counts above are the published ones.
