"""The recorded story: two runs on one memory, written as the files the app replays."""

import json
from pathlib import Path

import pytest
from pydantic import SecretStr

from tailgate import story
from tailgate.config import Settings
from tailgate.llm.base import StepError
from tailgate.llm.limiter import RequestLimiter
from tailgate.llm.pacer import Pacer
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.scripted import ScriptedMemory
from tailgate.story import DEVOPS, STORY, StoryIncomplete, record_story
from tests.gemini_mock import PER_DAY, MockGemini, gemini
from tests.groq_mock import FakeClock, MockGroq, groq

SCENARIOS = Path("frontend/src/lib/scenarios.ts")


class BrokenLLM(ScriptedLLM):
    def complete(self, messages, json_schema=None):
        raise StepError("the provider is down")


def test_the_story_decisions_are_the_ones_the_studio_sends():
    text = SCENARIOS.read_text()
    for decision in (*STORY, DEVOPS):
        for field in (decision.decision, decision.objectives, decision.constraints):
            assert field in text, f"{decision.domain}: {field!r} is not in scenarios.ts"
    assert [decision.domain for decision in STORY] == ["ecommerce", "ticketing"]
    assert all(decision.memory and decision.provider == "scripted" for decision in STORY)
    assert DEVOPS.domain == "devops" and DEVOPS.memory and DEVOPS.provider == "scripted"


def test_both_runs_share_one_memory_and_the_second_recalls_what_the_first_retained(tmp_path):
    memory = ScriptedMemory()
    runs = record_story(
        Settings(_env_file=None), tmp_path, "tg-test-story-unit", lambda bank, config: memory
    )
    assert [run.request.domain for run in runs] == ["ecommerce", "ticketing"]
    assert all(run.status == "completed" for run in runs)
    retained = {
        event.data["experience_id"]
        for event in runs[0].events
        if event.kind == "retained" and "experience_id" in event.data
    }
    recalled = next(event for event in runs[1].events if event.kind == "recalled")
    recalled_ids = {lesson["id"] for lesson in recalled.data["lessons"]}
    assert retained and retained <= recalled_ids, "ticketing must recall e-commerce's lessons"
    assert any(event.kind == "memory_op" for event in runs[0].events), "memory calls are recorded"


def test_the_files_are_the_records_plus_an_honest_note(tmp_path):
    runs = record_story(
        Settings(_env_file=None),
        tmp_path,
        "tg-test-story-unit",
        lambda bank, config: ScriptedMemory(),
    )
    assert sorted(path.name for path in tmp_path.iterdir()) == [
        "NOTE.md",
        "ecommerce.json",
        "ticketing.json",
    ]
    written = json.loads((tmp_path / "ticketing.json").read_text())
    assert written["id"] == runs[1].id and written["source"] == "scripted"
    note = (tmp_path / "NOTE.md").read_text()
    assert "scripted" in note and "no model request was spent" in note
    assert "not Hindsight" in note, "a scripted memory must not be described as Hindsight"
    assert "Hindsight calls" not in note


def test_a_real_model_story_is_one_labelled_run_and_says_it_is_not_a_benchmark(tmp_path):
    clock = FakeClock()
    pacer = Pacer(clock=clock.time, sleep=clock.sleep)
    runs = record_story(
        Settings(_env_file=None),
        tmp_path,
        "tg-test-story-unit",
        lambda bank, config: ScriptedMemory(),
        provider="groq",
        llm_factory=lambda decision: groq(MockGroq(), clock, pacer=pacer),
        pacer=pacer,
    )
    assert [run.source for run in runs] == ["groq", "groq"]
    assert all(run.status == "completed" for run in runs)
    assert all(run.request.provider == "groq" and not run.request.swarm for run in runs)
    assert pacer.requests > 0
    note = (tmp_path / "NOTE.md").read_text()
    assert "--provider groq" in note and "real language model" in note
    assert f"{pacer.requests} requests" in note
    assert "one run, not a benchmark" in note and "recorded real-model run" in note
    assert "no model request was spent" not in note and "scripted ones" not in note


def test_a_gemini_story_is_one_labelled_run_and_names_gemini_not_groq(tmp_path):
    clock = FakeClock()
    limiter = RequestLimiter(clock=clock.time, sleep=clock.sleep)
    runs = record_story(
        Settings(_env_file=None),
        tmp_path,
        "tg-test-story-unit",
        lambda bank, config: ScriptedMemory(),
        provider="gemini",
        llm_factory=lambda decision: gemini(MockGemini(), clock, limiter=limiter),
        pacer=limiter,
    )
    assert [run.source for run in runs] == ["gemini", "gemini"]
    assert all(run.status == "completed" for run in runs)
    assert all(run.request.provider == "gemini" and not run.request.swarm for run in runs)
    assert limiter.requests > 0
    note = (tmp_path / "NOTE.md").read_text()
    assert "--provider gemini" in note and "real language model" in note
    assert f"{limiter.requests} requests" in note and "through Gemini" in note
    assert "waited for the request limits" in note
    assert "Groq" not in note and "free-tier" not in note
    assert "one run, not a benchmark" in note and "recorded real-model run" in note


def test_a_gemini_story_stops_at_the_daily_cap_instead_of_saving_half_a_story(tmp_path):
    clock = FakeClock()
    limiter = RequestLimiter(clock=clock.time, sleep=clock.sleep, max_wait=300)
    out = tmp_path / "out"
    with pytest.raises(StoryIncomplete, match="ecommerce interrupted"):
        record_story(
            Settings(_env_file=None),
            out,
            "tg-test-story-unit",
            lambda bank, config: ScriptedMemory(),
            provider="gemini",
            llm_factory=lambda decision: gemini(MockGemini(always=PER_DAY), clock, limiter=limiter),
            pacer=limiter,
        )
    assert not out.exists()


def test_the_committed_real_run_is_what_it_says_it_is():
    folder = Path("results/story-real")
    runs = [
        json.loads((folder / f"{name}.json").read_text()) for name in ("ecommerce", "ticketing")
    ]
    assert [run["source"] for run in runs] == ["groq", "groq"]
    assert all(run["status"] == "completed" for run in runs)
    assert all(run["request"]["provider"] == "groq" and run["request"]["memory"] for run in runs)
    models = {
        event["data"]["model"]
        for run in runs
        for event in run["events"]
        if "model" in event["data"]
    }
    assert models == {"openai/gpt-oss-120b"}, "a fallback model would make it a mixed run"
    operations = [
        event["data"] for run in runs for event in run["events"] if event["kind"] == "memory_op"
    ]
    assert operations and all(op["source"] == "hindsight" and op["ok"] for op in operations)
    kinds = [[event["kind"] for event in run["events"]] for run in runs]
    assert all("test_result" in each and "retained" in each for each in kinds)
    assert not any(lesson for lesson in runs[0]["lessons"]), "the first chapter starts from nothing"
    assert runs[1]["lessons"], "the second chapter recalls what the first one retained"
    note = (folder / "NOTE.md").read_text()
    assert "real language model" in note and "one run, not a benchmark" in note
    assert "recorded real-model run" in note and "scripted ones" not in note


def test_a_story_that_does_not_complete_is_not_saved(tmp_path):
    out = tmp_path / "out"
    with pytest.raises(StoryIncomplete, match="ecommerce failed"):
        record_story(
            Settings(_env_file=None),
            out,
            "tg-test-story-unit",
            lambda bank, config: ScriptedMemory(),
            llm_factory=lambda decision: BrokenLLM(),
        )
    assert not out.exists()


def test_the_command_refuses_without_a_key_and_on_a_bank_that_is_not_disposable(
    tmp_path, monkeypatch, capsys
):
    keyless = Settings(_env_file=None, hindsight_api_key=SecretStr(""))
    monkeypatch.setattr(story, "Settings", lambda: keyless)
    assert story.main(["--out", str(tmp_path / "a")]) == 2
    assert "HINDSIGHT_API_KEY" in capsys.readouterr().err
    keyed = Settings(_env_file=None, hindsight_api_key=SecretStr("not-a-real-key"))
    monkeypatch.setattr(story, "Settings", lambda: keyed)
    assert story.main(["--out", str(tmp_path / "b"), "--bank", "tailgate"]) == 2
    assert "disposable" in capsys.readouterr().err
    no_groq = Settings(_env_file=None, hindsight_api_key=SecretStr("k"), groq_api_key=SecretStr(""))
    monkeypatch.setattr(story, "Settings", lambda: no_groq)
    assert story.main(["--out", str(tmp_path / "c"), "--provider", "groq"]) == 2
    assert "GROQ_API_KEY" in capsys.readouterr().err
    assert story.main(["--out", str(tmp_path / "d"), "--provider", "gemini"]) == 2
    assert "GEMINI_API_KEY is not set" in capsys.readouterr().err
    assert not (tmp_path / "a").exists() and not (tmp_path / "b").exists()
    assert not (tmp_path / "c").exists() and not (tmp_path / "d").exists()
