"""Protocol v3 end to end on a labelled stand-in for Gemini: the real client code and the real
benchmark pipeline, scripted answers. Nothing here is model output or benchmark evidence."""

import json
import shutil
from pathlib import Path

import pytest
from gemini_mock import MockGemini, gemini
from groq_mock import FakeClock, settings_in

from tailgate.benchmark import (
    Backends,
    BenchmarkRequest,
    digest,
    registered_request,
    run_benchmark,
    validate_evidence,
)
from tailgate.config import Settings
from tailgate.evidence import Arm, analyse, arm_of, finished_first, list_entries
from tailgate.llm.limiter import RequestLimiter
from tailgate.memory.scripted import ScriptedMemory
from tailgate.protocol import PROTOCOLS
from tailgate.report import MOCK_NOTE, pick, render_all, render_compare, render_results

ROOT = Path(__file__).resolve().parents[1]
V2_ID = "groq-675a440fb8114180843473ca8ffc316b"
V3 = PROTOCOLS["v3"]
CLEAN = {"git_revision": "a" * 40, "git_clean": True, "dirty_paths": []}
LEVERS = ["fresh_tests", "revision_repair", "carry_failures"]


def rehearsal(mock: MockGemini, clock: FakeClock) -> tuple[Backends, RequestLimiter]:
    limiter = RequestLimiter(rpm=1000, daily_cap=100_000, clock=clock.time, sleep=clock.sleep)
    return (
        Backends(
            "mock-transport",
            "scripted",
            lambda seed: gemini(
                mock,
                clock,
                limiter=limiter,
                models=[V3.model],
                temperature=V3.temperature,
                max_attempts=V3.request_attempts,
            ),
            lambda bank: ScriptedMemory(),
            limiter,
        ),
        limiter,
    )


@pytest.fixture(scope="module")
def complete(tmp_path_factory):
    settings = settings_in(tmp_path_factory.mktemp("v3"))
    mock, clock = MockGemini(), FakeClock()
    backends, limiter = rehearsal(mock, clock)
    manifest = run_benchmark(
        registered_request(V3), settings, "v3-complete", backends, provenance=CLEAN
    )
    return settings.results_dir, manifest, mock, limiter


def test_a_v3_benchmark_records_what_its_registration_declares(complete):
    results, manifest, mock, limiter = complete
    assert manifest["status"] == "completed" and len(manifest["pairs"]) == 5
    assert manifest["protocol_version"] == "v3" and manifest["source"] == "gemini"
    assert manifest["evidence"] == "mock-transport"
    assert "scripted stand-in for Gemini" in manifest["notice"]
    assert manifest["models"] == ["gemini-3.5-flash-lite"] and manifest["temperature"] == 0.6
    assert manifest["max_rounds"] == 5 and manifest["levers"] == LEVERS
    assert manifest["nemesis_guidance"] == "" and manifest["protocol"]["reserve_requests"] == 100
    assert manifest["request"] == registered_request(V3).model_dump()
    assert manifest["provenance"]["preregistration_sha256"] == V3.registration_digest()
    # What the limiter counted is what the stand-in received, across all 15 runs.
    assert manifest["requests_used"] == limiter.requests == len(mock.requests) > 15
    assert {body["model"] for body in mock.requests} == {"gemini-3.5-flash-lite"}
    assert not any("seed" in body for body in mock.requests)


def test_every_v3_run_uses_the_registered_levers_budget_and_seed_of_its_repetition(complete):
    results, manifest, *_ = complete
    for index, pair in enumerate(manifest["pairs"]):
        assert set(pair) == {"seed", "on", "off"}
        for name in pair.values():
            record = json.loads((results / "v3-complete" / name).read_text())
            assert record["request"]["live"] == LEVERS and record["request"]["max_rounds"] == 5
            assert record["request"]["seed"] == 242 + index and record["source"] == "gemini"
            assert record["model"] == "gemini-3.5-flash-lite" and record["status"] == "completed"
            assert len(record["rounds"]) <= 5


def test_the_evidence_gate_accepts_it_only_as_a_rehearsal_and_labels_it(complete):
    results, *_ = complete
    assert len(validate_evidence(results / "v3-complete", allow_mock=True)["on"]) == 5
    with pytest.raises(ValueError, match="real-model Hindsight evidence"):
        validate_evidence(results / "v3-complete")
    entries = list_entries([results], allow_mock=True)
    entry = pick(entries, "v3")
    assert entry is not None and entry.state == "complete" and entry.analysis is not None
    block = render_compare(entries, {e.id for e in entries})
    assert "| Metric | v3 · 🔕 OFF (mock) | v3 · 🔔 ON (mock) |" in block
    assert block.replace("\n> ", " ").count(MOCK_NOTE) == 1 and "TBD" not in block
    assert "[`v3`, pre-registered](docs/BENCHMARK_V3.md)" in block
    assert "| Model | not run yet | not run yet | `gemini-3.5-flash-lite` |" in block
    assert "| Temperature | 0 (registered) | 0.6 (registered) | 0.6 |" in block
    assert "| Budget per run | not run yet | not run yet | up to 5 rounds, 2 tests each |" in block
    assert "docs/BENCHMARK_V3.md" in render_all(entries, set())
    detail = render_results(entry)
    assert "`gemini-3.5-flash-lite`" in detail and "temperature 0.6" in detail


def tamper(complete, tmp_path, edit):
    """A copy of the complete rehearsal with one change, its checksums kept honest."""
    results = complete[0]
    folder = tmp_path / "results" / "v3-complete"
    shutil.copytree(results / "v3-complete", folder)
    manifest_path = folder / "manifest.json"
    manifest = json.loads(manifest_path.read_text())

    def record(name: str, change) -> None:
        path = folder / name
        data = json.loads(path.read_text())
        change(data)
        path.write_text(json.dumps(data, indent=2) + "\n")
        manifest["files"][name] = digest(path)

    edit(manifest, folder, record)
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
    return folder


def rejected(complete, tmp_path, edit, message):
    folder = tamper(complete, tmp_path, edit)
    with pytest.raises(ValueError, match=message):
        validate_evidence(folder, allow_mock=True)


def test_the_gate_rejects_a_v3_folder_that_departs_from_the_registration(complete, tmp_path):
    def manifest_field(key, value):
        return lambda manifest, folder, record: manifest.__setitem__(key, value)

    declared = "does not use the declared protocol v3 model and budget"
    rejected(complete, tmp_path / "a", manifest_field("max_rounds", 3), declared)
    rejected(complete, tmp_path / "b", manifest_field("levers", []), declared)
    rejected(complete, tmp_path / "c", manifest_field("models", ["gemini-3-flash"]), declared)
    rejected(complete, tmp_path / "d", manifest_field("temperature", 0), "declared protocol v3")
    rejected(complete, tmp_path / "e", manifest_field("source", "groq"), "provider declared")
    rejected(
        complete,
        tmp_path / "f",
        lambda manifest, folder, record: manifest["provenance"].__setitem__(
            "preregistration_sha256", "0" * 64
        ),
        "pre-registration changed",
    )

    def dirty_real_model(manifest, folder, record):
        manifest.update(evidence="real-model", memory_backend="hindsight")
        manifest["provenance"]["git_clean"] = False

    # Only evidence that claims to be a real model must come from a clean, committed checkout.
    rejected(complete, tmp_path / "g", dirty_real_model, "clean, committed checkout")


def test_the_gate_rejects_runs_that_do_not_use_the_registered_levers_budget_or_model(
    complete, tmp_path
):
    def both_arms(change):
        def edit(manifest, folder, record):
            for name in (manifest["pairs"][0]["off"], manifest["pairs"][0]["on"]):
                record(name, change)

        return edit

    def seeding(change):
        return lambda manifest, folder, record: record(manifest["pairs"][0]["seed"], change)

    rejected(
        complete,
        tmp_path / "a",
        both_arms(lambda data: data["request"].__setitem__("live", ["fresh_tests"])),
        "runs use exactly its levers",
    )
    rejected(
        complete,
        tmp_path / "b",
        both_arms(lambda data: data.__setitem__("model", "gemini-3-flash")),
        "same-model records",
    )
    rejected(
        complete,
        tmp_path / "c",
        seeding(lambda data: data["request"].__setitem__("live", [])),
        "seeding run does not use the declared protocol settings",
    )
    rejected(
        complete,
        tmp_path / "d",
        seeding(lambda data: data["request"].__setitem__("max_rounds", 3)),
        "round budget its protocol does not declare",
    )
    rejected(
        complete,
        tmp_path / "e",
        lambda manifest, folder, record: record(
            manifest["pairs"][1]["on"], lambda data: data.__setitem__("status", "failed")
        ),
        "same-model records",
    )


def test_a_v3_record_edited_after_the_run_is_detected(complete, tmp_path):
    def edit(manifest, folder, record):
        path = folder / manifest["pairs"][2]["off"]
        path.write_text(path.read_text().replace('"passed": false', '"passed": true', 1))

    rejected(complete, tmp_path, edit, "changed after the run")


def test_a_v3_benchmark_refuses_to_start_unless_it_is_the_registered_one(tmp_path):
    settings = Settings(
        results_dir=tmp_path / "results",
        runs_dir=tmp_path / "runs",
        gemini_api_key="",
        hindsight_api_key="",
    )
    with pytest.raises(ValueError, match="GEMINI_API_KEY and HINDSIGHT_API_KEY"):
        run_benchmark(registered_request(V3), settings, provenance=CLEAN)
    elsewhere = BenchmarkRequest(provider="gemini", repetitions=5, seed=1, protocol="v3")
    with pytest.raises(ValueError, match="pre-registered and runs only with"):
        run_benchmark(elsewhere, settings, provenance=CLEAN)
    wrong = BenchmarkRequest(provider="gemini", repetitions=5, seed=142, protocol="v2")
    with pytest.raises(ValueError, match="Protocol v2 runs on Groq"):
        run_benchmark(wrong, settings, provenance=CLEAN)
    dirty = {"git_revision": "a" * 40, "git_clean": False, "dirty_paths": ["tailgate/x.py"]}
    live = Backends("real-model", "hindsight", lambda seed: None, lambda bank: None)  # type: ignore[arg-type,return-value]
    with pytest.raises(ValueError, match="clean, committed checkout"):
        run_benchmark(registered_request(V3), settings, "v3-dirty", live, provenance=dirty)
    assert not (tmp_path / "results" / "v3-dirty" / "manifest.json").exists()


def arm(*values):
    return arm_of(list(values))


def test_the_registered_rule_compares_how_many_finished_then_the_median():
    never = arm(None, None, None, None, None)
    some = arm(3, None, 3, 3, None)
    assert finished_first(never, some) == "better"
    assert finished_first(some, never) == "worse"
    assert finished_first(never, arm(None, None, None, None, None)) == "equal"
    # With the same number finished, the lower median among them is better, even if all finished.
    assert finished_first(arm(3, 3, 3, None, None), arm(2, 3, 2, None, None)) == "better"
    assert finished_first(arm(2, 2, 2, 2, 2), arm(3, 3, 3, 3, 3)) == "worse"
    assert finished_first(arm(2, 3, 4, None, None), arm(4, 2, 3, None, None)) == "equal"
    assert finished_first(arm(4, 5), arm(None, 3)) == "worse"


def test_v2_keeps_calling_a_censored_metric_not_measurable_and_v3_applies_its_rule():
    evidence = ROOT / "results" / V2_ID
    records = validate_evidence(evidence)
    under_v2 = analyse(records, 5, "v2")
    under_v3 = analyse(records, 5, "v3")
    rounds = lambda analysis: next(row for row in analysis.metrics if row.key == "rounds_required")  # noqa: E731
    assert rounds(under_v2).outcome == "unmeasurable"
    assert (under_v2.verdict.better, under_v2.verdict.unmeasurable) == (3, 1)
    # The same records under v3's registered rule: OFF finished 0 of 5 and ON 3 of 5: ON is better.
    assert rounds(under_v3).outcome == "better" and under_v3.verdict.unmeasurable == 0
    others = [r for r in under_v2.metrics if r.key != "rounds_required"]
    assert others == [r for r in under_v3.metrics if r.key != "rounds_required"]
    assert [row.outcome for row in under_v2.metrics] == [
        row.outcome for row in analyse(records, 5).metrics
    ]
    committed = Arm.model_validate(rounds(under_v2).on.model_dump())
    assert committed.values == [3, None, 3, 3, None] and committed.mean is None
