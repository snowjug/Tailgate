"""The whole `make bench` pipeline, end to end, against labelled mock transports.

Everything here runs the real client, pacer, orchestrator, recording, hashing, validation and
README code. Only the model server is a scripted stand-in, so none of it is evidence."""

import json
import shutil
from pathlib import Path

import pytest
from groq_mock import (
    FAKE_KEY,
    FakeClock,
    MockGroq,
    QuotaServer,
    groq,
    interrupt,
    status,
)

from tailgate.benchmark import (
    METRIC_LABELS,
    Backends,
    BenchmarkRequest,
    aggregate,
    digest,
    find_unfinished,
    main,
    registered_request,
    run_benchmark,
    update_readme,
    validate_evidence,
)
from tailgate.config import Settings
from tailgate.llm.pacer import Pacer
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.scripted import ScriptedMemory
from tailgate.models import Run
from tailgate.protocol import NEMESIS_V2, PROTOCOLS

WARNING = [
    "> [!WARNING]",
    "> Nothing in this table has been measured yet. All results must be recorded.",
]
TABLE = "\n".join(
    ["# Scratch README", "", "| Metric | OFF | ON |", "|---|:---:|:---:|"]
    + [f"| {label} | `TBD` | `TBD` |" for label in METRIC_LABELS.values()]
    + ["", *WARNING, "", "Closing words stay untouched."]
)
REQUEST = BenchmarkRequest(provider="groq", repetitions=5)
V2 = PROTOCOLS["v2"]
V2_REQUEST = registered_request(V2)
CLEAN = {"git_revision": "a" * 40, "git_clean": True, "dirty_paths": []}


def settings_in(folder: Path, hindsight_key: str = "") -> Settings:
    return Settings(
        results_dir=folder / "results",
        runs_dir=folder / "runs",
        groq_api_key=FAKE_KEY,
        hindsight_api_key=hindsight_key,
    )


def rehearsal_backends(server, clock, pacer=None, temperature=0) -> Backends:
    pacer = pacer or Pacer(reserve=15, clock=clock.time, sleep=clock.sleep)
    return Backends(
        "mock-transport",
        "scripted",
        lambda seed: groq(server, clock, seed=seed, temperature=temperature, pacer=pacer),
        lambda bank: ScriptedMemory(),
        pacer,
    )


@pytest.fixture(scope="module")
def rehearsal(tmp_path_factory):
    settings = settings_in(tmp_path_factory.mktemp("rehearsal"))
    mock = MockGroq()
    manifest = run_benchmark(REQUEST, settings, "rehearsal", rehearsal_backends(mock, FakeClock()))
    return settings.results_dir, manifest, mock


def scratch_readme(tmp_path: Path) -> Path:
    readme = tmp_path / "README.md"
    readme.write_text(TABLE)
    return readme


def test_five_fair_pairs_run_through_the_real_client_and_recording_code(rehearsal):
    results, manifest, _ = rehearsal
    folder = results / "rehearsal"
    assert manifest["status"] == "completed" and manifest["evidence"] == "mock-transport"
    assert "MOCK TRANSPORT" in manifest["notice"] and manifest["discarded"] == []
    assert len(manifest["pairs"]) == 5 and len(manifest["files"]) == 15
    assert json.loads((folder / "manifest.json").read_text()) == manifest
    assert not list(folder.glob("*-off-ecommerce.json"))
    for index, pair in enumerate(manifest["pairs"]):
        seed = Run.model_validate_json((folder / pair["seed"]).read_text())
        off = Run.model_validate_json((folder / pair["off"]).read_text())
        on = Run.model_validate_json((folder / pair["on"]).read_text())
        assert seed.request.domain == "ecommerce" and seed.request.memory and seed.retained
        assert off.request.seed == on.request.seed == 42 + index
        assert off.source == on.source == "groq" and off.model == on.model == "primary"
        assert off.lessons == [] and off.retained == [] and not off.errors
        assert on.lessons and on.retained and not on.errors
        for run in (off, on):
            assert run.request.swarm is False and run.request.reflect is False
    for arm in ("off", "on"):
        assert manifest["summary"][arm]["valid_executable_tests"]["mean"] > 0


def test_the_protocol_spends_only_strategist_and_nemesis_calls_within_the_free_tier(rehearsal):
    _, manifest, mock = rehearsal
    assert set(mock.calls) == {"Strategist", "Nemesis"}
    assert len(mock.requests) <= 21 * 5
    assert manifest["requests_used"] == len(mock.requests)
    assert manifest["progress"]["provider_incidents"] == {}
    assert max(len(json.dumps(request["messages"])) for request in mock.requests) < 6000


def test_mock_evidence_validates_only_when_explicitly_allowed(rehearsal):
    results, _, _ = rehearsal
    with pytest.raises(ValueError, match="real-model"):
        validate_evidence(results / "rehearsal")
    records = validate_evidence(results / "rehearsal", allow_mock=True)
    assert [len(runs) for runs in records.values()] == [5, 5]


def test_mock_evidence_can_never_reach_the_readme_through_the_cli(rehearsal, tmp_path, monkeypatch):
    results, _, _ = rehearsal
    readme = scratch_readme(tmp_path)
    monkeypatch.setenv("RESULTS_DIR", str(results))
    with pytest.raises(ValueError, match="real-model"):
        update_readme(results / "rehearsal", readme)
    argv = ["--evidence", "rehearsal", "--update-readme", "--readme", str(readme)]
    assert main(argv) == 2
    assert readme.read_text() == TABLE
    assert "(mock)" not in Path("README.md").read_text()


def test_labelled_rehearsal_rewrites_only_metric_cells_and_the_managed_note(rehearsal, tmp_path):
    results, _, _ = rehearsal
    readme = scratch_readme(tmp_path)
    update_readme(results / "rehearsal", readme, allow_mock=True)
    text = readme.read_text()
    before, after = TABLE.splitlines(), text.splitlines()
    assert "Nothing in this table has been measured" not in text
    assert after[: len(METRIC_LABELS) + 4].count("`TBD`") == 0 and "(mock)" in after[4]
    assert after[-1] == "Closing words stay untouched." and after[:4] == before[:4]
    note = text[text.index("<!-- benchmark-note:start -->") :]
    for fragment in ("MOCK TRANSPORT rehearsal, not evidence", "`primary`", "5 paired repetitions"):
        assert fragment in note
    assert "results/rehearsal/" in note and "8,000 tokens per minute" in note
    assert "temperature 0" in note and "understate real variability" in note
    update_readme(results / "rehearsal", readme, allow_mock=True)
    assert readme.read_text() == text and text.count("benchmark-note:start") == 1


def test_a_record_edited_after_the_run_is_detected(rehearsal, tmp_path):
    results, _, _ = rehearsal
    copy = tmp_path / "rehearsal"
    shutil.copytree(results / "rehearsal", copy)
    victim = copy / "2-on-ticketing.json"
    victim.write_text(victim.read_text().replace('"passed": false', '"passed": true', 1))
    with pytest.raises(ValueError, match="changed after the run"):
        validate_evidence(copy, allow_mock=True)


def test_evidence_with_a_wrong_seed_or_missing_checksum_is_rejected(rehearsal, tmp_path):
    results, _, _ = rehearsal
    copy = tmp_path / "rehearsal"
    shutil.copytree(results / "rehearsal", copy)
    manifest = json.loads((copy / "manifest.json").read_text())
    manifest["request"]["seed"] += 1
    (copy / "manifest.json").write_text(json.dumps(manifest))
    with pytest.raises(ValueError, match="seed"):
        validate_evidence(copy, allow_mock=True)
    manifest["request"]["seed"] -= 1
    del manifest["files"]["0-on-ecommerce.json"]
    (copy / "manifest.json").write_text(json.dumps(manifest))
    with pytest.raises(ValueError, match="changed after the run"):
        validate_evidence(copy, allow_mock=True)


def test_make_bench_without_credentials_stops_before_touching_anything(
    tmp_path, monkeypatch, capsys
):
    readme = scratch_readme(tmp_path)
    monkeypatch.setenv("RESULTS_DIR", str(tmp_path / "results"))
    argv = ["--provider", "groq", "--repetitions", "5", "--update-readme", "--readme", str(readme)]
    assert main(argv) == 2
    assert "GROQ_API_KEY" in capsys.readouterr().err
    assert not (tmp_path / "results").exists() and readme.read_text() == TABLE


def test_a_whole_benchmark_fits_a_nearly_empty_free_tier_without_one_rate_limit_error(tmp_path):
    clock = FakeClock()
    server = QuotaServer(clock, remaining=30)
    pacer = Pacer(
        reserve=15, clock=clock.time, sleep=clock.sleep, state_path=tmp_path / "runs" / "quota.json"
    )
    settings = settings_in(tmp_path)
    manifest = run_benchmark(REQUEST, settings, "quota", rehearsal_backends(server, clock, pacer))
    assert manifest["status"] == "completed"
    assert server.rejected == 0, "the pacer must prevent every 429"
    assert server.lowest >= 15, "the reserve for the owner's demo was spent"
    assert sum(clock.sleeps) > 3600, "it had to wait for the quota to refill"
    assert manifest["requests_used"] == len(server.requests) <= 105
    assert manifest["progress"]["quota"]["limit"] == 100
    assert manifest["progress"]["waited_seconds"] > 3600
    validate_evidence(settings.results_dir / "quota", allow_mock=True)
    assert json.loads((tmp_path / "runs" / "quota.json").read_text())["limit_requests"] == 100


def test_an_interrupted_benchmark_resumes_exactly_where_it_stopped(rehearsal, tmp_path):
    _, baseline, baseline_mock = rehearsal
    total = len(baseline_mock.requests)
    settings, clock = settings_in(tmp_path), FakeClock()
    cut = total // 2
    first = MockGroq({cut: interrupt})
    with pytest.raises(KeyboardInterrupt):
        run_benchmark(REQUEST, settings, "resumable", rehearsal_backends(first, clock))
    folder = settings.results_dir / "resumable"
    paused = json.loads((folder / "manifest.json").read_text())
    assert paused["status"] == "paused" and 0 < len(paused["pairs"]) < 5
    assert find_unfinished(settings.results_dir, REQUEST) == "resumable"
    other = BenchmarkRequest(provider="groq", repetitions=6)
    assert find_unfinished(settings.results_dir, other) is None
    second = MockGroq()
    manifest = run_benchmark(
        REQUEST, settings, "resumable", rehearsal_backends(second, clock), resume=True
    )
    assert manifest["status"] == "completed" and len(manifest["pairs"]) == 5
    assert cut + len(second.requests) - total in (0, 1), "quota was spent twice"
    assert manifest["requests_used"] - (cut + len(second.requests)) in (0, 1)
    assert manifest["summary"] == baseline["summary"]
    assert find_unfinished(settings.results_dir, REQUEST) is None
    validate_evidence(folder, allow_mock=True)
    with pytest.raises(ValueError, match="same benchmark request"):
        run_benchmark(
            BenchmarkRequest(provider="groq", repetitions=6),
            settings,
            "resumable",
            rehearsal_backends(MockGroq(), clock),
            resume=True,
        )


def flaky_backends(failing_calls: set[int]) -> Backends:
    """Scripted backends whose model server is down for the listed make_llm calls."""
    calls = {"count": 0}

    def make_llm(seed):
        calls["count"] += 1
        if calls["count"] in failing_calls:
            return groq(MockGroq(always=status(503)))
        return ScriptedLLM()

    return Backends("scripted", "scripted", make_llm, lambda bank: ScriptedMemory())


def test_infrastructure_failures_are_retried_and_every_discard_is_recorded(tmp_path):
    settings = Settings(results_dir=tmp_path)
    manifest = run_benchmark(
        BenchmarkRequest(repetitions=2), settings, "flaky", flaky_backends({4})
    )
    folder = tmp_path / "flaky"
    assert manifest["status"] == "completed" and len(manifest["pairs"]) == 2
    assert [(d["repetition"], d["attempt"]) for d in manifest["discarded"]] == [(1, 1)]
    assert "seeding" in manifest["discarded"][0]["reason"]
    assert sorted(path.name for path in (folder / "discarded").iterdir()) == [
        "attempt1-1-on-ecommerce.json"
    ]
    assert (folder / "1-on-ticketing.json").exists() and (folder / "1-off-ticketing.json").exists()


def test_retries_are_bounded_and_a_failed_benchmark_publishes_no_pair(tmp_path):
    settings = Settings(results_dir=tmp_path)
    request = BenchmarkRequest(repetitions=2, attempts=2)
    with pytest.raises(ValueError, match="seeding"):
        run_benchmark(request, settings, "down", flaky_backends(set(range(1, 99))))
    manifest = json.loads((tmp_path / "down" / "manifest.json").read_text())
    assert manifest["status"] == "failed" and manifest["pairs"] == []
    assert [(d["repetition"], d["attempt"]) for d in manifest["discarded"]] == [(0, 1), (0, 2)]


# ---- protocol v2: the same pipeline under its declared settings, provenance and gate ----


def v2_backends(server, clock) -> Backends:
    return rehearsal_backends(server, clock, temperature=V2.temperature)


@pytest.fixture(scope="module")
def rehearsal_v2(tmp_path_factory):
    settings = settings_in(tmp_path_factory.mktemp("rehearsal-v2"))
    mock = MockGroq()
    manifest = run_benchmark(
        V2_REQUEST, settings, "rehearsal-v2", v2_backends(mock, FakeClock()), provenance=CLEAN
    )
    return settings.results_dir, manifest, mock


def test_a_v2_rehearsal_records_the_declared_settings_and_its_provenance(rehearsal_v2):
    results, manifest, mock = rehearsal_v2
    folder = results / "rehearsal-v2"
    assert manifest["status"] == "completed" and manifest["evidence"] == "mock-transport"
    assert manifest["protocol_version"] == "v2" and manifest["temperature"] == 0.6
    assert manifest["nemesis_guidance"] == NEMESIS_V2
    assert manifest["request"] == {
        "provider": "groq",
        "repetitions": 5,
        "seed": 142,
        "attempts": 3,
        "protocol": "v2",
    }
    assert manifest["provenance"] == {**CLEAN, "preregistration_sha256": V2.registration_digest()}
    assert all(body["temperature"] == 0.6 for body in mock.requests)
    declared = [NEMESIS_V2 in json.dumps(body["messages"]) for body in mock.requests]
    assert sum(declared) == mock.calls["Nemesis"] > 0
    for index, pair in enumerate(manifest["pairs"]):
        for key in ("seed", "on", "off"):
            run = Run.model_validate_json((folder / pair[key]).read_text())
            assert run.request.seed == 142 + index and run.request.protocol == "v2"
    validate_evidence(folder, allow_mock=True)


def test_v2_runs_only_with_its_registered_request(tmp_path):
    for changed in (
        {"seed": 7},
        {"repetitions": 6},
        {"attempts": 5},
    ):
        request = V2_REQUEST.model_copy(update=changed)
        with pytest.raises(ValueError, match="pre-registered"):
            run_benchmark(
                request,
                settings_in(tmp_path),
                "off-script",
                v2_backends(MockGroq(), FakeClock()),
                provenance=CLEAN,
            )
    assert not (tmp_path / "results").exists()


@pytest.mark.parametrize(
    "provenance", [{**CLEAN, "git_clean": False}, {**CLEAN, "git_revision": None}, {}]
)
def test_real_v2_evidence_needs_a_clean_committed_checkout_before_any_request(tmp_path, provenance):
    settings = settings_in(tmp_path, hindsight_key="not-used")
    with pytest.raises(ValueError, match="clean, committed checkout"):
        run_benchmark(V2_REQUEST, settings, "dirty", provenance=provenance)
    assert not (tmp_path / "results").exists()


def edited_copy(rehearsal_v2, tmp_path, change=None, *, record=None, real=False) -> Path:
    """A copy of the rehearsal evidence with one change; `record` edits one raw record and
    re-checksums it so only the gate rule under test can object."""
    results, _, _ = rehearsal_v2
    copy = tmp_path / "evidence"
    shutil.copytree(results / "rehearsal-v2", copy)
    manifest = json.loads((copy / "manifest.json").read_text())
    if record:
        name, edit = record
        data = json.loads((copy / name).read_text())
        edit(data)
        (copy / name).write_text(json.dumps(data, indent=2) + "\n")
        manifest["files"][name] = digest(copy / name)
    if real:
        manifest["evidence"], manifest["memory_backend"] = "real-model", "hindsight"
    if change:
        change(manifest)
    (copy / "manifest.json").write_text(json.dumps(manifest))
    return copy


def set_in(path, value):
    def change(manifest):
        target = manifest
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value

    return change


GATE_REJECTIONS = {
    "temperature": (set_in(["temperature"], 0), "declared protocol v2"),
    "instruction sentence": (set_in(["nemesis_guidance"], ""), "declared protocol v2"),
    "seed": (set_in(["request", "seed"], 7), "pre-registered"),
    "repetitions": (set_in(["request", "repetitions"], 6), "pre-registered"),
    "registration hash": (
        set_in(["provenance", "preregistration_sha256"], "0" * 64),
        "pre-registration changed",
    ),
    "summary": (
        set_in(["summary", "on", "known_failure_modes", "mean"], 99),
        "summary does not match",
    ),
    "protocol label": (set_in(["protocol_version"], "v1"), "inconsistent protocol"),
    "unknown protocol": (set_in(["protocol_version"], "v3"), "inconsistent protocol"),
}


@pytest.mark.parametrize("rule", sorted(GATE_REJECTIONS))
def test_the_gate_rejects_each_v2_departure_from_the_registration(rehearsal_v2, tmp_path, rule):
    change, message = GATE_REJECTIONS[rule]
    with pytest.raises(ValueError, match=message):
        validate_evidence(edited_copy(rehearsal_v2, tmp_path, change), allow_mock=True)


def test_the_gate_rejects_records_that_break_a_run_level_rule(rehearsal_v2, tmp_path):
    def other_protocol(data):
        data["request"]["protocol"] = "v1"

    def memory_in_the_off_arm(data):
        data["events"].append({"sequence": 99, "kind": "memory_op", "timestamp": "", "data": {}})

    def unfinished_seeding(data):
        data["status"] = "failed"

    for name, edit, message in (
        ("2-on-ticketing.json", other_protocol, "different protocol"),
        ("3-off-ticketing.json", memory_in_the_off_arm, "OFF arm touched memory"),
        ("1-on-ecommerce.json", unfinished_seeding, "seeding run"),
    ):
        copy = edited_copy(rehearsal_v2, tmp_path / name, record=(name, edit))
        with pytest.raises(ValueError, match=message):
            validate_evidence(copy, allow_mock=True)


def test_real_model_v2_evidence_must_name_a_clean_revision(rehearsal_v2, tmp_path):
    results, manifest, _ = rehearsal_v2
    assert validate_evidence(edited_copy(rehearsal_v2, tmp_path / "ok", real=True))
    for name, provenance in (
        ("dirty", {**CLEAN, "git_clean": False}),
        ("unknown", {**CLEAN, "git_clean": None}),
        ("no-revision", {**CLEAN, "git_revision": None}),
        ("short-revision", {**CLEAN, "git_revision": "abc123"}),
    ):
        change = set_in(
            ["provenance"], {**provenance, "preregistration_sha256": V2.registration_digest()}
        )
        copy = edited_copy(rehearsal_v2, tmp_path / name, change, real=True)
        with pytest.raises(ValueError, match="clean, committed checkout"):
            validate_evidence(copy)


def test_v1_evidence_keeps_validating_without_provenance_fields(rehearsal, tmp_path):
    results, _, _ = rehearsal
    copy = tmp_path / "v1"
    shutil.copytree(results / "rehearsal", copy)
    manifest = json.loads((copy / "manifest.json").read_text())
    for key in ("protocol_version", "nemesis_guidance", "provenance"):
        manifest.pop(key, None)
    manifest["request"].pop("protocol")
    (copy / "manifest.json").write_text(json.dumps(manifest))
    assert [len(runs) for runs in validate_evidence(copy, allow_mock=True).values()] == [5, 5]


def test_the_published_v1_evidence_still_passes_the_stricter_gate():
    folder = Path("results/groq-ffcfecf0cc12480eb84dc225eb0179c9")
    records = validate_evidence(folder)
    manifest = json.loads((folder / "manifest.json").read_text())
    assert [len(runs) for runs in records.values()] == [5, 5]
    assert manifest["summary"] == {arm: aggregate(runs) for arm, runs in records.items()}
    assert "protocol_version" not in manifest, "v1 is published exactly as measured"


def test_an_interrupted_v2_run_publishes_checksummed_pairs_and_resumes_on_the_same_code(
    rehearsal_v2, tmp_path
):
    _, baseline, baseline_mock = rehearsal_v2
    settings, clock = settings_in(tmp_path), FakeClock()
    cut = len(baseline_mock.requests) * 3 // 5
    first = MockGroq({cut: interrupt})
    with pytest.raises(KeyboardInterrupt):
        run_benchmark(V2_REQUEST, settings, "partial", v2_backends(first, clock), provenance=CLEAN)
    folder = settings.results_dir / "partial"
    paused = json.loads((folder / "manifest.json").read_text())
    done = len(paused["pairs"])
    assert paused["status"] == "paused" and 0 < done < 5
    assert sorted(paused["files"]) == sorted(n for pair in paused["pairs"] for n in pair.values())
    with pytest.raises(ValueError, match="completed real-model"):
        validate_evidence(folder, allow_mock=True)
    partial = validate_evidence(folder, allow_mock=True, partial=True)
    assert [len(runs) for runs in partial.values()] == [done, done]
    assert paused["summary"] == {arm: aggregate(runs) for arm, runs in partial.items()}
    with pytest.raises(ValueError, match="same code revision"):
        run_benchmark(
            V2_REQUEST,
            settings,
            "partial",
            v2_backends(MockGroq(), clock),
            resume=True,
            provenance={**CLEAN, "git_revision": "b" * 40},
        )
    resumed = run_benchmark(
        V2_REQUEST,
        settings,
        "partial",
        v2_backends(MockGroq(), clock),
        resume=True,
        provenance=CLEAN,
    )
    assert resumed["status"] == "completed" and resumed["summary"] == baseline["summary"]
    validate_evidence(folder, allow_mock=True)


def test_the_cli_runs_a_protocol_with_its_own_seed(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("RESULTS_DIR", str(tmp_path))
    argv = ["--provider", "scripted", "--protocol", "v2", "--repetitions", "1"]
    assert main([*argv, "--benchmark-id", "cli-v2"]) == 0
    manifest = json.loads((tmp_path / "cli-v2" / "manifest.json").read_text())
    assert manifest["request"]["seed"] == 142 and manifest["protocol_version"] == "v2"
    assert manifest["evidence"] == "scripted" and "protocol=v2" in capsys.readouterr().out
    readme = scratch_readme(tmp_path)
    assert main(["--evidence", "cli-v2", "--update-readme", "--readme", str(readme)]) == 2
    assert readme.read_text() == TABLE
