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
`TBD`: this benchmark has not produced published evidence. It runs from a frozen
checkout and the Lab shows its progress. This section is written from the committed
raw records by `python -m tailgate.report --write` once they are in `results/`.
<!-- results:end -->
