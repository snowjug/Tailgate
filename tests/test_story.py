"""The recorded story: two runs on one memory, written as the files the app replays."""

import json
from pathlib import Path

from pydantic import SecretStr

from tailgate import story
from tailgate.config import Settings
from tailgate.memory.scripted import ScriptedMemory
from tailgate.story import STORY, record_story

SCENARIOS = Path("frontend/src/lib/scenarios.ts")


def test_the_story_decisions_are_the_ones_the_studio_sends():
    text = SCENARIOS.read_text()
    for decision in STORY:
        for field in (decision.decision, decision.objectives, decision.constraints):
            assert field in text, f"{decision.domain}: {field!r} is not in scenarios.ts"
    assert [decision.domain for decision in STORY] == ["ecommerce", "ticketing"]
    assert all(decision.memory and decision.provider == "scripted" for decision in STORY)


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
    assert not (tmp_path / "a").exists() and not (tmp_path / "b").exists()
