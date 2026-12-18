"""The live profile (tailgate/live.py): each lever changes what it says it changes, and no more.

The stand-ins below are scripted fixtures, not model output. They play a model that repeats its plan
until it is told what is not yet in it, or that forgets a failure, so that a lever's effect is the
only thing that can change the outcome."""

import json

import httpx
import pytest
from fastapi.testclient import TestClient
from gemini_mock import FAKE_GEMINI_KEY
from pydantic import ValidationError

from tailgate import realtest
from tailgate.agents import strategist
from tailgate.api import create_app
from tailgate.config import Settings
from tailgate.llm.base import QuotaExhausted
from tailgate.llm.scripted import SCRIPTED_FIXES, ScriptedLLM
from tailgate.memory.null import NullMemory
from tailgate.models import Decision, Strategy
from tailgate.orchestrator import Orchestrator
from tailgate.protocol import NEMESIS_V2
from tailgate.verifier.catalog import countermeasures
from tailgate.verifier.engine import execute

TICKETING = {
    "decision": "Launch a ticket platform holding seats",
    "domain": "ticketing",
    "swarm": False,
    "reflect": False,
}


def payload_of(messages):
    return json.loads(messages[1]["content"])


class Recording(ScriptedLLM):
    def __init__(self):
        self.requests = []

    def complete(self, messages, json_schema=None):
        self.requests.append(messages)
        return super().complete(messages, json_schema)

    def of(self, role):
        return [m for m in self.requests if payload_of(m)["role"] == role]


def plan_json(names):
    return json.dumps(
        {"plan_summary": "Scripted stand-in.", "countermeasures": sorted(names), "rationale": "r"}
    )


class Stubborn(Recording):
    """Repeats its plan after a failure; adds a fix only once told what is not yet chosen."""

    def complete(self, messages, json_schema=None):
        data = payload_of(messages)
        if data["role"] != "Strategist" or not data["failures"]:
            return super().complete(messages, json_schema)
        self.requests.append(messages)
        plan = set((data["current_plan"] or {}).get("countermeasures", []))
        for name in data.get("not_yet_chosen", []):
            if any(name in SCRIPTED_FIXES[f["test_id"]] for f in data["failures"]):
                plan.add(name)
        return plan_json(plan)


def test_a_decision_carries_each_lever_once_and_refuses_unknown_ones():
    assert Decision(decision="Launch a flash sale").live == []
    both = Decision(decision="Launch a flash sale", live=["fresh_tests", "fresh_tests"])
    assert both.live == ["fresh_tests"]
    with pytest.raises(ValidationError):
        Decision(decision="Launch a flash sale", live=["a_lever_that_does_not_exist"])


@pytest.mark.parametrize(
    ("protocol", "live", "sentences"),
    [("v1", [], 0), ("v1", ["fresh_tests"], 1), ("v2", [], 1), ("v2", ["fresh_tests"], 1)],
)
def test_fresh_tests_tells_only_the_nemesis_and_never_says_it_twice(protocol, live, sentences):
    llm = Recording()
    Orchestrator(llm, NullMemory()).run(Decision(**TICKETING, protocol=protocol, live=live))
    assert llm.of("Nemesis") and llm.of("Strategist")
    for messages in llm.of("Nemesis"):
        assert messages[0]["content"].count(NEMESIS_V2) == sentences
    assert all(NEMESIS_V2 not in m[0]["content"] for m in llm.of("Strategist"))


def test_an_empty_revision_is_asked_again_once_with_the_names_not_yet_chosen():
    llm = Stubborn()
    run = Orchestrator(llm, NullMemory()).run(Decision(**TICKETING, live=["revision_repair"]))
    asked = llm.of("Strategist")
    first, repair = payload_of(asked[0]), payload_of(asked[1])
    assert "not_yet_chosen" not in first
    assert repair["not_yet_chosen"] == countermeasures("ticketing")
    assert {k: v for k, v in repair.items() if k != "not_yet_chosen"} == first
    assert repair["failures"]
    # The request names no countermeasure and pairs none with a failure: only the plain list does.
    names = countermeasures("ticketing")
    assert not any(name in asked[1][0]["content"] for name in names)
    revision = next(e for e in run.events if e.kind == "revision")
    assert revision.data["repair"]["not_yet_chosen"] == names
    assert revision.data["repair"]["added"]
    assert all(r.passed for r in run.rounds[0].regression)
    assert run.errors == []


def test_without_the_lever_an_empty_revision_is_accepted_and_the_failures_stay():
    llm = Stubborn()
    run = Orchestrator(llm, NullMemory()).run(Decision(**TICKETING, max_rounds=1))
    assert len(llm.of("Strategist")) == 1
    revision = next(e for e in run.events if e.kind == "revision")
    assert "repair" not in revision.data
    assert run.rounds[0].revised_strategy.countermeasures == []
    assert not any(r.passed for r in run.rounds[0].regression)


def test_a_revision_that_adds_something_is_not_asked_again():
    class Adds(Recording):
        def complete(self, messages, json_schema=None):
            data = payload_of(messages)
            if data["role"] == "Strategist" and data["failures"]:
                self.requests.append(messages)
                return plan_json(["idempotency_keys"])
            return super().complete(messages, json_schema)

    llm = Adds()
    run = Orchestrator(llm, NullMemory()).run(
        Decision(**TICKETING, max_rounds=1, live=["revision_repair"])
    )
    assert len(llm.of("Strategist")) == 1
    assert "repair" not in next(e for e in run.events if e.kind == "revision").data


def test_nothing_is_asked_when_the_plan_already_holds_the_whole_catalog():
    llm = Stubborn()
    decision = Decision(**TICKETING, live=["revision_repair"])
    full = Strategy(plan_summary="all", countermeasures=countermeasures("ticketing"), rationale="r")
    revised, _, repair = strategist.revise(
        llm, decision, full, [execute("TK-PAID-NO-SEAT", [])], []
    )
    assert repair is None and set(revised.countermeasures) == set(full.countermeasures)
    assert len(llm.requests) == 1


def test_a_failed_repair_keeps_the_first_revision_and_does_not_fail_the_run():
    class BrokenRepair(Stubborn):
        def complete(self, messages, json_schema=None):
            if "not_yet_chosen" in payload_of(messages):
                self.requests.append(messages)
                return "not json"
            return super().complete(messages, json_schema)

    run = Orchestrator(BrokenRepair(), NullMemory()).run(
        Decision(**TICKETING, max_rounds=1, live=["revision_repair"])
    )
    revision = next(e for e in run.events if e.kind == "revision")
    assert revision.data["repair"]["added"] == []
    assert any("revision repair failed" in note for note in revision.data["adjustments"])
    assert run.rounds[0].revised_strategy.countermeasures == []
    assert run.errors == [] and run.status == "completed"


def test_a_quota_wall_during_the_repair_pauses_the_run_and_it_resumes_with_the_repair():
    class Wall(Stubborn):
        wall = True

        def complete(self, messages, json_schema=None):
            if self.wall and "not_yet_chosen" in payload_of(messages):
                raise QuotaExhausted("the provider's limits are reached", wait_seconds=864)
            return super().complete(messages, json_schema)

    decision = Decision(**TICKETING, max_rounds=1, live=["revision_repair"])
    llm = Wall()
    paused = Orchestrator(llm, NullMemory()).run(decision)
    assert paused.status == "interrupted" and paused.errors == []
    assert not [e for e in paused.events if e.kind == "revision"]
    llm.wall = False
    resumed = Orchestrator(llm, NullMemory()).run(decision, paused)
    assert resumed.status == "completed"
    assert next(e for e in resumed.events if e.kind == "revision").data["repair"]["added"]


class Forgetful(Recording):
    """Fixes every failure except one test, and attacks the tests it is told to, round by round."""

    def __init__(self, forgets, attacks):
        super().__init__()
        self.forgets, self.attacks = forgets, attacks

    def complete(self, messages, json_schema=None):
        data = payload_of(messages)
        if data["role"] == "Strategist":
            self.requests.append(messages)
            plan = set((data["current_plan"] or {}).get("countermeasures", []))
            for failure in data["failures"]:
                if failure["test_id"] != self.forgets:
                    plan.update(SCRIPTED_FIXES[failure["test_id"]])
            return plan_json(plan)
        if data["role"] == "Nemesis":
            self.requests.append(messages)
            chosen = self.attacks[len(self.of("Nemesis")) - 1]
            return json.dumps({"test_ids": chosen, "hypothesis": "h", "rationale": "r"})
        return super().complete(messages, json_schema)


def shown_to_the_strategist(live, attacks):
    llm = Forgetful("TK-PAY-AFTER-EXPIRY", attacks)
    Orchestrator(llm, NullMemory()).run(Decision(**TICKETING, max_rounds=2, live=live))
    return [[f["test_id"] for f in payload_of(m)["failures"]] for m in llm.of("Strategist")]


def test_carry_failures_keeps_an_unresolved_failure_in_front_of_the_strategist():
    attacks = [["TK-PAY-AFTER-EXPIRY", "TK-DUP-ALLOCATION"], ["TK-REPEATED-CALLBACK"]]
    standard = shown_to_the_strategist([], attacks)
    carried = shown_to_the_strategist(["carry_failures"], attacks)
    assert standard == [
        ["TK-PAY-AFTER-EXPIRY", "TK-DUP-ALLOCATION"],
        ["TK-REPEATED-CALLBACK"],
    ]
    assert carried == [
        ["TK-PAY-AFTER-EXPIRY", "TK-DUP-ALLOCATION"],
        ["TK-REPEATED-CALLBACK", "TK-PAY-AFTER-EXPIRY"],
    ]


def test_carry_failures_revises_even_when_the_rounds_own_attack_found_nothing():
    # Round 2 re-runs a test round 1 fixed, so it passes; the forgotten failure is still open.
    attacks = [["TK-PAY-AFTER-EXPIRY", "TK-DUP-ALLOCATION"], ["TK-DUP-ALLOCATION"]]
    assert len(shown_to_the_strategist([], attacks)) == 1
    assert shown_to_the_strategist(["carry_failures"], attacks)[1] == ["TK-PAY-AFTER-EXPIRY"]


def settings_for(folder):
    return Settings(
        runs_dir=folder / "runs",
        results_dir=folder / "results",
        gemini_api_key=FAKE_GEMINI_KEY,
        groq_api_key="test-placeholder-groq-key",
        hindsight_api_key="",
    )


def test_a_gemini_run_gets_the_default_levers_unless_it_says_otherwise(tmp_path, monkeypatch):
    monkeypatch.setattr("tailgate.api.LIVE_DEFAULT", ("fresh_tests", "revision_repair"))
    body = {**TICKETING, "provider": "gemini"}
    with TestClient(create_app(settings_for(tmp_path), lambda record: ScriptedLLM())) as client:
        assert client.get("/api/health").json()["live_levers"] == ["fresh_tests", "revision_repair"]
        got = client.post("/api/runs", json=body).json()["request"]["live"]
        assert got == ["fresh_tests", "revision_repair"]
        assert client.post("/api/runs", json={**body, "live": []}).json()["request"]["live"] == []
        own = client.post("/api/runs", json={**body, "live": ["carry_failures"]})
        assert own.json()["request"]["live"] == ["carry_failures"]
        # Only Gemini was measured, so Groq and the scripted provider keep the standard run.
        for provider in ("groq", "scripted"):
            other = client.post("/api/runs", json={**TICKETING, "provider": provider})
            assert other.json()["request"]["live"] == []


def saved_session(tmp_path):
    """A recorded run whose first revision added nothing, saved the way a session saves it."""
    run = Orchestrator(Stubborn(), NullMemory()).run(Decision(**TICKETING, max_rounds=1))
    session = tmp_path / "phase5" / "session"
    session.mkdir(parents=True)
    (session / "ticketing-a.json").write_text(json.dumps(run.model_dump(mode="json")))
    return session


def test_a_probe_asks_again_from_a_recorded_state_and_the_verifier_judges_the_answer(tmp_path):
    session = saved_session(tmp_path)
    settings = Settings(_env_file=None, runs_dir=tmp_path / "runs")
    quiet = {"say": lambda line: None, "make_llm": lambda models: Stubborn()}
    repaired = realtest.probe(
        settings, session, [("ticketing-a", 1)], "repair", None, tmp_path / "a.json", **quiet
    )
    assert repaired[0]["plan_before"] == [] and repaired[0]["added"]
    assert repaired[0]["failing_tests"] == ["TK-PAY-AFTER-EXPIRY", "TK-DUP-ALLOCATION"]
    assert all(repaired[0]["passing_after"].values())
    # The same state asked the ordinary way gets the stubborn model's empty plan: nothing passes.
    plain = realtest.probe(
        settings, session, [("ticketing-a", 1)], "plan", None, tmp_path / "b.json", **quiet
    )
    assert plain[0]["added"] == [] and not any(plain[0]["passing_after"].values())
    saved = json.loads((tmp_path / "a.json").read_text())
    assert saved["mode"] == "repair" and saved["probes"][0]["state"] == "ticketing-a:1"
    assert "2 of 2 failing tests now pass" in realtest.describe_probe(repaired[0])
    probes = session.parent / "probes"
    probes.mkdir()
    (probes / "a.json").write_text((tmp_path / "a.json").read_text())
    assert "| `ticketing-a:1` |" in realtest.live_report(session.parent)


def test_a_probe_that_gets_no_usable_answer_says_so_instead_of_inventing_one(tmp_path):
    class Silent(Recording):
        def complete(self, messages, json_schema=None):
            return "not json"

    session = saved_session(tmp_path)
    settings = Settings(_env_file=None, runs_dir=tmp_path / "runs")
    result = realtest.probe(
        settings,
        session,
        [("ticketing-a", 1)],
        "repair",
        None,
        tmp_path / "c.json",
        say=lambda line: None,
        make_llm=lambda models: Silent(),
    )[0]
    assert result["error"] and "passing_after" not in result and "added" not in result
    assert realtest.describe_probe(result).startswith("no usable answer")


QUOTA_BODY = [
    {
        "error": {
            "code": 429,
            "status": "RESOURCE_EXHAUSTED",
            "message": "You exceeded your current quota; provider-secret-body",
            "details": [
                {
                    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                    "violations": [
                        {
                            "quotaMetric": "generate_content_free_tier_requests",
                            "quotaId": "GenerateRequestsPerDayPerModel-FreeTier",
                            "quotaDimensions": {"location": "global", "model": "gemini-x"},
                            "description": "provider-secret-body",
                        }
                    ],
                },
                {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "9741s"},
            ],
        }
    }
]


def asked_about_quota(tmp_path, answer):
    settings = Settings(_env_file=None, runs_dir=tmp_path / "runs", gemini_api_key=FAKE_GEMINI_KEY)
    client = httpx.Client(transport=httpx.MockTransport(lambda request: answer))
    result = realtest.quota_probe(settings, "gemini-x", tmp_path / "quota.json", client=client)
    return settings, result


def test_a_quota_probe_reads_a_refusal_without_blocking_anyone_or_keeping_its_text(tmp_path):
    settings, result = asked_about_quota(tmp_path, httpx.Response(429, json=QUOTA_BODY))
    assert result["http"] == 429 and result["status"] == "RESOURCE_EXHAUSTED"
    assert result["quotas_violated"] == [
        {
            "quotaId": "GenerateRequestsPerDayPerModel-FreeTier",
            "quotaMetric": "generate_content_free_tier_requests",
            "quotaDimensions": {"location": "global", "model": "gemini-x"},
        }
    ]
    assert result["retry_delay_seconds"] == 9741.0
    assert (
        result["every_violated_quota_is_this_model_s"] and result["client_would_read_a_daily_wall"]
    )
    state = json.loads(settings.gemini_state_path.read_text())
    assert state["total"] == 1 and state["blocked_until"] == 0.0, (
        "the shared limiter is not blocked"
    )
    ledger = settings.gemini_state_path.with_suffix(".jsonl").read_text().splitlines()
    assert [json.loads(line)["outcome"] for line in ledger] == [429]
    saved = (tmp_path / "quota.json").read_text()
    assert "provider-secret-body" not in saved and FAKE_GEMINI_KEY not in saved


def test_a_quota_probe_of_a_model_that_answers_finds_nothing_violated(tmp_path):
    ok = httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})
    _, result = asked_about_quota(tmp_path, ok)
    assert result["http"] == 200 and result["quotas_violated"] == []
    assert result["status"] is None and not result["every_violated_quota_is_this_model_s"]
