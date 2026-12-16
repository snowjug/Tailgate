"""The whole `make bench` pipeline, end to end, against a labelled mock transport.

Everything here runs the real client, orchestrator, recording, hashing, validation and README
code. Only the model server is a scripted stand-in, so none of it is evidence."""

import json
import shutil
from pathlib import Path

import pytest
from groq_mock import FAKE_KEY, MockGroq, groq, status

from tailgate.benchmark import (
    METRIC_LABELS,
    Backends,
    BenchmarkRequest,
    main,
    run_benchmark,
    update_readme,
    validate_evidence,
)
from tailgate.config import Settings
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.scripted import ScriptedMemory
from tailgate.models import Run

TABLE = "\n".join(
    ["# Scratch README", "", "| Metric | OFF | ON |", "|---|:---:|:---:|"]
    + [f"| {label} | `TBD` | `TBD` |" for label in METRIC_LABELS.values()]
    + ["", "Closing words stay untouched."]
)


def rehearsal_backends(mock: MockGroq | None = None) -> Backends:
    shared = mock or MockGroq()
    return Backends(
        "mock-transport",
        "scripted",
        lambda seed: groq(shared),
        lambda bank: ScriptedMemory(),
    )


@pytest.fixture(scope="module")
def rehearsal(tmp_path_factory):
    results = tmp_path_factory.mktemp("results")
    settings = Settings(results_dir=results, groq_api_key=FAKE_KEY, hindsight_api_key="")
    request = BenchmarkRequest(provider="groq", repetitions=5)
    manifest = run_benchmark(request, settings, "rehearsal", rehearsal_backends())
    return results, manifest


def scratch_readme(tmp_path: Path) -> Path:
    readme = tmp_path / "README.md"
    readme.write_text(TABLE)
    return readme


def test_five_fair_pairs_run_through_the_real_client_and_recording_code(rehearsal):
    results, manifest = rehearsal
    folder = results / "rehearsal"
    assert manifest["status"] == "completed" and manifest["evidence"] == "mock-transport"
    assert "MOCK TRANSPORT" in manifest["notice"] and manifest["discarded"] == []
    assert len(manifest["pairs"]) == 5 and len(manifest["files"]) == 10
    assert json.loads((folder / "manifest.json").read_text()) == manifest
    for index, pair in enumerate(manifest["pairs"]):
        off = Run.model_validate_json((folder / pair["off"]).read_text())
        on = Run.model_validate_json((folder / pair["on"]).read_text())
        assert off.request.seed == on.request.seed == 42 + index
        assert off.source == on.source == "groq" and off.model == on.model == "primary"
        assert off.lessons == [] and off.retained == [] and not off.errors
        assert on.lessons and on.retained and not on.errors
    for arm in ("off", "on"):
        assert manifest["summary"][arm]["valid_executable_tests"]["mean"] > 0


def test_mock_evidence_validates_only_when_explicitly_allowed(rehearsal):
    results, _ = rehearsal
    with pytest.raises(ValueError, match="real-model"):
        validate_evidence(results / "rehearsal")
    records = validate_evidence(results / "rehearsal", allow_mock=True)
    assert [len(runs) for runs in records.values()] == [5, 5]


def test_mock_evidence_can_never_reach_the_readme_through_the_cli(rehearsal, tmp_path, monkeypatch):
    results, _ = rehearsal
    readme = scratch_readme(tmp_path)
    monkeypatch.setenv("RESULTS_DIR", str(results))
    with pytest.raises(ValueError, match="real-model"):
        update_readme(results / "rehearsal", readme)
    argv = ["--evidence", "rehearsal", "--update-readme", "--readme", str(readme)]
    assert main(argv) == 2
    assert readme.read_text() == TABLE
    assert "(mock)" not in Path("README.md").read_text()


def test_labelled_rehearsal_rewrites_only_the_metric_cells_of_a_scratch_readme(rehearsal, tmp_path):
    results, _ = rehearsal
    readme = scratch_readme(tmp_path)
    update_readme(results / "rehearsal", readme, allow_mock=True)
    before, after = TABLE.splitlines(), readme.read_text().splitlines()
    assert len(before) == len(after)
    changed = [line for old, line in zip(before, after, strict=True) if old != line]
    assert len(changed) == len(METRIC_LABELS)
    assert all(line.count("(mock)") >= 1 and "TBD" not in line.split("|")[2] for line in changed)
    assert after[-1] == "Closing words stay untouched."


def test_a_record_edited_after_the_run_is_detected(rehearsal, tmp_path):
    results, _ = rehearsal
    copy = tmp_path / "rehearsal"
    shutil.copytree(results / "rehearsal", copy)
    victim = copy / "2-on-ticketing.json"
    victim.write_text(victim.read_text().replace('"passed": false', '"passed": true', 1))
    with pytest.raises(ValueError, match="changed after the run"):
        validate_evidence(copy, allow_mock=True)


def test_evidence_with_a_removed_checksum_or_wrong_seed_is_rejected(rehearsal, tmp_path):
    results, _ = rehearsal
    copy = tmp_path / "rehearsal"
    shutil.copytree(results / "rehearsal", copy)
    manifest = json.loads((copy / "manifest.json").read_text())
    manifest["request"]["seed"] += 1
    (copy / "manifest.json").write_text(json.dumps(manifest))
    with pytest.raises(ValueError, match="seed"):
        validate_evidence(copy, allow_mock=True)
    manifest["request"]["seed"] -= 1
    del manifest["files"]["0-off-ticketing.json"]
    (copy / "manifest.json").write_text(json.dumps(manifest))
    with pytest.raises(ValueError, match="changed after the run"):
        validate_evidence(copy, allow_mock=True)


def test_make_bench_without_credentials_stops_before_touching_anything(
    tmp_path, monkeypatch, capsys
):
    readme = scratch_readme(tmp_path)
    for name in ("GROQ_API_KEY", "HINDSIGHT_API_KEY"):
        monkeypatch.setenv(name, "")
    monkeypatch.setenv("RESULTS_DIR", str(tmp_path / "results"))
    argv = ["--provider", "groq", "--repetitions", "5", "--update-readme", "--readme", str(readme)]
    assert main(argv) == 2
    assert "GROQ_API_KEY" in capsys.readouterr().err
    assert not (tmp_path / "results").exists() and readme.read_text() == TABLE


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
        BenchmarkRequest(repetitions=2), settings, "flaky", flaky_backends({3})
    )
    folder = tmp_path / "flaky"
    assert manifest["status"] == "completed" and len(manifest["pairs"]) == 2
    assert [(d["repetition"], d["attempt"]) for d in manifest["discarded"]] == [(1, 1)]
    assert "seeding" in manifest["discarded"][0]["reason"]
    assert sorted(path.name for path in (folder / "discarded").iterdir()) == [
        "attempt1-1-off-ecommerce.json"
    ]
    assert (folder / "1-on-ticketing.json").exists()


def test_retries_are_bounded_and_a_failed_benchmark_publishes_no_pair(tmp_path):
    settings = Settings(results_dir=tmp_path)
    request = BenchmarkRequest(repetitions=2, attempts=2)
    with pytest.raises(ValueError, match="seeding"):
        run_benchmark(request, settings, "down", flaky_backends(set(range(1, 99))))
    manifest = json.loads((tmp_path / "down" / "manifest.json").read_text())
    assert manifest["status"] == "failed" and manifest["pairs"] == []
    assert [(d["repetition"], d["attempt"]) for d in manifest["discarded"]] == [(0, 1), (0, 2)]
