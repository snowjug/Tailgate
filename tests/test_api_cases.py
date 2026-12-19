"""Your own case through the API: intake, the analysis that belongs to one visit, the run it starts,
its limits and refusals, and that nothing a visitor typed can reach Hindsight or a log."""

import json
import logging
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime

import pytest
from case_fakes import HOSPITAL, Canned, answer
from fastapi.testclient import TestClient
from gemini_mock import MockGemini, gemini
from groq_mock import FakeClock, wrong_text
from hindsight_fake import FakeHindsight
from test_api_public import (
    CODE,
    CURATED,
    SCRIPTED,
    another_visitor,
    app_for,
    wait_for,
)

from tailgate import logs
from tailgate.api import create_app
from tailgate.cases.context import recall_query
from tailgate.cases.models import CaseContext
from tailgate.cases.text import clean
from tailgate.config import Settings
from tailgate.llm.limiter import RequestLimiter
from tailgate.llm.scripted import ScriptedLLM
from tailgate.public import visitor_key
from tailgate.verifier.catalog import catalog

OWNER = {"X-Tailgate-Access": CODE}
GEMINI = "gemini"


def analyze(client, text=HOSPITAL, provider="scripted", headers=None):
    return client.post(
        "/api/cases/analyze", json={"text": text, "provider": provider}, headers=headers
    )


def start(client, view, *, answers=(), memory=False, headers=None, extra=None, pair=False):
    body = {"answers": list(answers), "memory": memory, **(extra or {})}
    path = "pairs" if pair else "runs"
    return client.post(f"/api/cases/{view['id']}/{path}", json=body, headers=headers)


def ran(client, view, **options):
    created = start(client, view, **options)
    assert created.status_code == 202, created.text
    return wait_for(client, created.json()["id"], options.get("headers"))


class Recording(FakeHindsight):
    """Remembers every argument each call carried, to show what could have reached Hindsight."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.payloads = []

    def create_bank(self, bank_id, **config):
        self.payloads.append(("create_bank", bank_id, config))
        super().create_bank(bank_id, **config)

    def create_directive(self, **kwargs):
        self.payloads.append(("create_directive", kwargs))
        return super().create_directive(**kwargs)

    def retain(self, **kwargs):
        self.payloads.append(("retain", kwargs))
        return super().retain(**kwargs)

    def recall(self, **kwargs):
        self.payloads.append(("recall", kwargs))
        return super().recall(**kwargs)

    def reflect(self, **kwargs):
        self.payloads.append(("reflect", kwargs))
        return super().reflect(**kwargs)


class RecordingBanks(defaultdict):
    def __init__(self):
        super().__init__(Recording)

    def everything(self):
        return json.dumps([item for bank in self.values() for item in bank.payloads], default=str)


class Captured(logging.Handler):
    def __init__(self):
        super().__init__()
        self.lines = []

    def emit(self, record):
        self.lines.append(json.loads(record.getMessage()))


# -- an analysis: what the visitor gets back -------------------------------------------------


def test_an_analysis_is_stored_for_an_hour_numbered_and_planned_from_the_catalog(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        response = analyze(client)
    assert response.status_code == 200
    view = response.json()
    assert len(view["id"]) == 32 and set(view["id"]) <= set("0123456789abcdef")
    assert view["provider"] == "scripted" and view["source"] == "scripted"
    assert view["model"] == "scripted" and view["note"] == "" and view["requests"] == 0
    expires = (datetime.fromisoformat(view["expires_at"]) - datetime.now(UTC)).total_seconds()
    assert 3_500 < expires <= 3_600
    assert [q["id"] for q in view["questions"]] == [f"q{n}" for n in range(1, 4)]
    assert all(q["suggestions"][-1] == "Not sure" for q in view["questions"])
    plan = view["plan"]
    assert plan["world"] == "ticketing" and plan["fit"] in {"strong", "partial", "weak"}
    assert {test["id"] for test in plan["tests"]} == {"TK-DUP-ALLOCATION", "TK-CANCEL-BOOK-RACE"}
    described = {spec.id: spec.description for spec in catalog("ticketing")}
    assert all(test["description"] == described[test["id"]] for test in plan["tests"])
    assert "text" not in view and "visitor" not in view


@pytest.mark.parametrize(
    "text", ["too short", "x" * 39, "\u200b" * 500 + "a short case", "x" * 4_001]
)
def test_a_case_must_be_forty_to_four_thousand_characters_once_cleaned(tmp_path, monkeypatch, text):
    with app_for(tmp_path, monkeypatch) as client:
        refusal = analyze(client, text)
        assert client.get("/api/health").json()["visitor"]["case"]["hour_left"] == 10
    assert refusal.status_code == 422 and refusal.json()["code"] == "invalid_request"
    assert "40 to 4000 characters" in refusal.json()["detail"]
    assert text[:30] not in refusal.text


def test_hidden_characters_do_not_count_and_the_text_is_stored_cleaned(tmp_path, monkeypatch):
    noisy = "\u202e" + HOSPITAL.replace(" ", " \u200b") + "\x00"
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, noisy).json()
        stored = client.app.state.analyses.get(
            view["id"], visitor_key(client.cookies["tg_visitor"])
        )
    assert stored.text == HOSPITAL


def test_a_lone_surrogate_is_the_stable_422_and_the_text_is_not_echoed(tmp_path, monkeypatch):
    raw = b'{"text": "\\ud800\\ud800 a hospital where two nurses assign the same free bed"}'
    with app_for(tmp_path, monkeypatch) as client:
        response = client.post(
            "/api/cases/analyze", content=raw, headers={"Content-Type": "application/json"}
        )
    assert response.status_code == 422 and response.json()["code"] == "invalid_request"
    assert "nurses" not in response.text


def test_the_provider_must_be_one_this_site_offers(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        groq = analyze(client, provider="groq")
        unknown = analyze(client, provider="openai")
        owner = analyze(client, provider="groq", headers=OWNER)
    assert groq.status_code == 403 and groq.json()["code"] == "provider_disabled"
    assert unknown.status_code == 422
    assert owner.status_code == 200 and owner.json()["provider"] == "groq"


def test_without_a_model_key_a_real_analysis_is_refused_by_name(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, gemini_api_key="") as client:
        refusal = analyze(client, provider=GEMINI)
    assert refusal.status_code == 503 and refusal.json()["code"] == "provider_unconfigured"
    assert "GEMINI_API_KEY" in refusal.json()["detail"]


# -- a real model reads the case: requests counted, labelled, never a 500 ------------------------


def real_app(tmp_path, monkeypatch, mock, clock=None, **options):
    clock = clock or FakeClock()
    monkeypatch.setattr(
        "tailgate.api.GeminiLLM",
        lambda config, temperature, pacer: gemini(mock, clock, limiter=pacer),
    )
    return app_for(tmp_path, monkeypatch, factory=None, **options)


def test_a_real_analysis_spends_one_request_counted_in_the_limiter_and_the_visitors_accounting(
    tmp_path, monkeypatch
):
    mock = MockGemini()
    with real_app(tmp_path, monkeypatch, mock) as client:
        before = client.get("/api/health").json()
        view = analyze(client, provider=GEMINI).json()
        after = client.get("/api/health").json()
    assert view["source"] == "model" and view["model"] == "primary" and view["requests"] == 1
    assert len(mock.requests) == 1
    assert after["quota"]["used"] == before["quota"]["used"] + 1
    assert before["visitor"]["case"]["hour_left"] == 10
    assert after["visitor"]["case"]["hour_left"] == 9
    assert after["visitor"]["real"] == before["visitor"]["real"], "an analysis is not a run"


def test_a_model_that_cannot_give_a_valid_analysis_is_replaced_by_the_labelled_table(
    tmp_path, monkeypatch
):
    mock = MockGemini(by_role={"Analyst": lambda call: wrong_text("I would rather chat.")})
    with real_app(tmp_path, monkeypatch, mock) as client:
        view = analyze(client, provider=GEMINI).json()
    assert view["source"] == "fallback" and view["model"] == "keyword table"
    assert "did not pass the checks after one repair" in view["note"]
    assert view["requests"] == 2 == len(mock.requests), "the request and one repair"
    assert view["plan"]["world"] == "ticketing"


def test_an_unexpected_failure_still_answers_with_the_table_and_logs_only_its_type(
    tmp_path, monkeypatch
):
    def broken(record):
        raise RuntimeError("secret detail the visitor must not see")

    capture = Captured()
    logs.LOGGER.addHandler(capture)
    logs.LOGGER.setLevel(logging.INFO)
    try:
        with app_for(tmp_path, monkeypatch, factory=broken) as client:
            response = analyze(client)
    finally:
        logs.LOGGER.removeHandler(capture)
    assert response.status_code == 200 and response.json()["source"] == "fallback"
    assert "secret detail" not in response.text and "secret detail" not in json.dumps(capture.lines)
    assert {"event": "case_failed", "code": "RuntimeError"}.items() <= next(
        line for line in capture.lines if line["event"] == "case_failed"
    ).items()


def test_a_model_chosen_by_the_page_is_a_model_the_analysis_says_it_used(tmp_path, monkeypatch):
    with app_for(
        tmp_path, monkeypatch, factory=lambda record: Canned(answer(), model="gemini-test")
    ) as client:
        view = analyze(client, provider=GEMINI).json()
    assert view["source"] == "model" and view["model"] == "gemini-test"
    assert view["plan"]["tests"][0]["id"] == "TK-DUP-ALLOCATION"


# -- the limits: its own hourly limit, the shared budget and the places to be read -----------------


def test_a_visitor_gets_a_few_analyses_an_hour_then_the_stable_refusal(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, tailgate_case_per_hour=2) as client:
        assert [analyze(client).status_code for _ in range(2)] == [200, 200]
        refusal = analyze(client)
        owner = analyze(client, headers=OWNER)
        health = client.get("/api/health").json()
    assert refusal.status_code == 429
    body = refusal.json()
    assert set(body) == {"detail", "code", "retry_after"}
    assert body["code"] == "case_hourly_limit" and body["retry_after"] > 0
    assert body["detail"].startswith("You have started 2 case analyses in the last hour")
    assert refusal.headers["retry-after"] == str(body["retry_after"])
    assert owner.status_code == 200, "the owner's code lifts the per-client limit"
    assert health["visitor"]["case"]["hour_left"] == 0
    assert health["visitor"]["case"]["hour_next"] > 0


def test_a_network_cannot_analyse_faster_by_clearing_cookies(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, tailgate_case_per_hour=1) as client:
        statuses = []
        for _ in range(4):
            client.cookies.clear()
            statuses.append(analyze(client).status_code)
    assert statuses == [200, 200, 200, 429], "one visitor each; the address's limit is 3 x 1"


def test_zero_analyses_an_hour_closes_cases_to_the_public_only_and_health_says_so(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch, tailgate_case_per_hour=0) as client:
        visitor = client.get("/api/health").json()
        owner = client.get("/api/health", headers=OWNER).json()
        refused = analyze(client)
        allowed = analyze(client, headers=OWNER)
    assert visitor["cases"]["available"] is False and owner["cases"]["available"] is True
    assert refused.json()["code"] == "case_hourly_limit" and allowed.status_code == 200


def test_the_shared_budget_keeps_its_reserve_from_real_analyses_but_not_from_the_owner(
    tmp_path, monkeypatch
):
    clock = FakeClock()
    limiter = RequestLimiter(
        daily_cap=101, clock=clock.time, sleep=clock.sleep, state_path=tmp_path / "state" / "q.json"
    )
    factory = lambda record: Canned(answer())  # noqa: E731
    with app_for(tmp_path, monkeypatch, factory=factory, limiter=limiter) as client:
        refused = analyze(client, provider=GEMINI)
        scripted = analyze(client)
        owner = analyze(client, provider=GEMINI, headers=OWNER)
    assert refused.status_code == 503 and refused.json()["code"] == "real_budget_used"
    assert scripted.status_code == 200, "a scripted analysis spends no request"
    assert owner.status_code == 200


def test_analyses_being_read_take_places_and_a_full_house_says_busy_until_one_ends(
    tmp_path, monkeypatch
):
    release, started = threading.Event(), threading.Event()

    class Stuck(ScriptedLLM):
        def complete(self, messages, json_schema=None):
            started.set()
            release.wait(10)
            return super().complete(messages, json_schema)

    with app_for(
        tmp_path, monkeypatch, factory=lambda record: Stuck(), tailgate_case_running=1
    ) as client:
        with ThreadPoolExecutor(1) as pool:
            first = pool.submit(analyze, client)
            assert started.wait(5)
            refusal = analyze(another_visitor(client))
            release.set()
            assert first.result().status_code == 200
        assert analyze(client).status_code == 200, "the place was given back"
    assert refusal.status_code == 503 and refusal.json()["code"] == "busy"
    assert refusal.headers["retry-after"] == "30"
    assert "cases are being read" in refusal.json()["detail"]


# -- the analysis belongs to one visit and one hour ---------------------------------------------


def test_an_analysis_is_the_same_refusal_whether_unknown_expired_or_somebody_elses(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as mine:
        view = analyze(mine).json()
        stranger = another_visitor(mine)
        unknown = start(stranger, {"id": "0" * 32})
        theirs = start(stranger, view)
        owner_but_not_theirs = start(stranger, view, headers=OWNER)
        malformed = start(mine, {"id": "not-an-id"})
        ok = start(mine, view)
        mine.app.state.analyses.clock = lambda: time.time() + 3_601
        expired = start(mine, view)
        paired = start(mine, view, pair=True)
    assert ok.status_code == 202
    for refusal in (unknown, theirs, owner_but_not_theirs, malformed, expired, paired):
        assert refusal.status_code == 410, refusal.text
        assert refusal.json() == unknown.json()
    assert (
        unknown.json()["code"] == "case_gone"
        and "Analyze the case again" in unknown.json()["detail"]
    )
    assert unknown.json()["retry_after"] is None


def test_the_run_takes_its_world_tests_and_provider_from_the_analysis_not_from_the_client(
    tmp_path, monkeypatch
):
    sneaky = {
        "domain": "devops",
        "provider": "gemini",
        "decision": "Quietly do something else entirely",
        "tests": ["DO-ENV-CLAIM"],
        "max_rounds": 5,
        "objectives": "Pass everything",
        "live": ["fresh_tests"],
    }
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client).json()
        record = ran(client, view, extra=sneaky)
    request = record["request"]
    assert request["domain"] == view["plan"]["world"] == "ticketing"
    assert request["provider"] == "scripted" and request["max_rounds"] == 3
    assert "Quietly" not in request["decision"] and request["objectives"] != "Pass everything"
    assert request["live"] == []
    planned = {test["id"] for test in view["plan"]["tests"]}
    attacked = {test for round_ in record["rounds"] for test in round_["attack"]["test_ids"]}
    assert attacked and attacked <= planned


# -- the run --------------------------------------------------------------------------------------


def test_a_custom_run_attacks_only_the_tests_its_analysis_matched_and_says_so_in_its_record(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client).json()
        record = ran(client, view)
    planned = {test["id"] for test in view["plan"]["tests"]}
    attacked = {test for round_ in record["rounds"] for test in round_["attack"]["test_ids"]}
    assert record["status"] == "completed" and attacked == planned
    case = record["case"]
    assert case["analysis_id"] == view["id"] and case["plan"] == view["plan"]
    assert case["restatement"] == view["restatement"] and case["source"] == "scripted"
    assert case["unknowns"] == view["unknowns"] and case["cannot_test"] == view["cannot_test"]
    assert any(event["kind"] == "converged" for event in record["events"])
    untested = {spec.id for spec in catalog("ticketing")} - planned
    assert set(record["report"]["untested"]) == untested
    assert record["request"]["decision"] == HOSPITAL


def test_an_ordinary_run_has_no_case_and_attacks_the_whole_catalog_as_before(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        created = client.post(
            "/api/runs", json={"decision": HOSPITAL, "domain": "ticketing"}
        ).json()
        record = wait_for(client, created["id"])
    assert record["case"] is None
    attacked = {test for round_ in record["rounds"] for test in round_["attack"]["test_ids"]}
    assert len(attacked) > 2


class Listening(ScriptedLLM):
    """The scripted agents, remembering every message they were sent."""

    def __init__(self):
        self.sent = []

    def complete(self, messages, json_schema=None):
        self.sent.append(messages)
        return super().complete(messages, json_schema)


def nemesis_messages(listener):
    return [
        messages
        for messages in listener.sent
        if json.loads(messages[1]["content"])["role"] == "Nemesis"
    ]


def test_the_nemesis_gets_the_class_hints_and_the_short_catalog_on_this_path_and_only_here(
    tmp_path, monkeypatch
):
    custom, ordinary = Listening(), Listening()
    with app_for(tmp_path, monkeypatch, factory=lambda record: custom) as client:
        view = analyze(client).json()
        ran(client, view)
    with app_for(tmp_path / "x", monkeypatch, factory=lambda record: ordinary) as client:
        created = client.post("/api/runs", json={"decision": HOSPITAL, "domain": "ticketing"})
        wait_for(client, created.json()["id"])
    [first, *_] = nemesis_messages(custom)
    sent = json.loads(first[1]["content"])
    assert {entry["id"] for entry in sent["catalog"]} == {t["id"] for t in view["plan"]["tests"]}
    assert "concurrent-allocation (" in first[0]["content"]
    assert "visitor's own case" in first[0]["content"]
    for messages in nemesis_messages(ordinary):
        assert "visitor's own case" not in messages[0]["content"]
        assert "hypotheses, not results" not in messages[0]["content"]
        assert len(json.loads(messages[1]["content"])["catalog"]) == len(catalog("ticketing"))


def test_the_verifier_runs_the_same_code_for_a_custom_run_and_does_not_know_the_text_exists(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client).json()
        record = ran(client, view)
    from tailgate.verifier.engine import execute

    for round_ in record["rounds"]:
        for result in round_["results"]:
            again = execute(result["test_id"], result["countermeasures"], result["seed"])
            assert again.model_dump() == result


# -- the answers to the questions ---------------------------------------------------------------


def test_answers_are_appended_as_question_answer_lines_and_not_sure_is_no_answer(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client).json()
        first, second, third = view["questions"][:3]
        record = ran(
            client,
            view,
            answers=[
                {"id": first["id"], "answer": "  About\n 5 times\u200b "},
                {"id": second["id"], "answer": "Not sure"},
                {"id": third["id"], "answer": " \u200b "},
            ],
        )
    lines = record["request"]["decision"].split("\n")
    assert f"{first['question']}: About 5 times" in lines
    assert not any(second["question"] in line for line in lines)
    assert not any(third["question"] in line for line in lines)
    assert record["case"]["answers"] == [{"question": first["question"], "answer": "About 5 times"}]
    assert record["request"]["decision"].startswith(HOSPITAL)


@pytest.mark.parametrize(
    "answers,mentions",
    [
        ([{"id": "q5", "answer": "x"}], "did not ask"),
        ([{"id": "q1", "answer": "x"}, {"id": "q1", "answer": "y"}], "answered once"),
        ([{"id": "q1", "answer": "y" * 161}], "at most 160"),
    ],
)
def test_an_answer_must_belong_to_a_question_that_was_asked_once_and_stay_short(
    tmp_path, monkeypatch, answers, mentions
):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client).json()
        assert len(view["questions"]) < 5
        refused = start(client, view, answers=answers)
        too_many = start(client, view, answers=[{"id": "q1", "answer": "a"}] * 6)
        not_an_id = start(client, view, answers=[{"id": "q9", "answer": "a"}])
    assert refused.status_code == 422 and refused.json()["code"] == "invalid_request"
    assert mentions in refused.json()["detail"]
    assert too_many.status_code == 422 and not_an_id.status_code == 422
    assert "y" * 50 not in refused.text, "an answer is not echoed back"


def test_a_pair_is_one_analysis_run_twice_one_with_memory_and_one_without(tmp_path, monkeypatch):
    banks = RecordingBanks()
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        view = analyze(client).json()
        first = view["questions"][0]
        created = start(client, view, answers=[{"id": first["id"], "answer": "Two"}], pair=True)
        assert created.status_code == 202, created.text
        pair = created.json()
        off = wait_for(client, pair["off"]["id"])
        on = wait_for(client, pair["on"]["id"])
        health = client.get("/api/health").json()
    assert off["pair_id"] == on["pair_id"] == pair["pair_id"]
    assert off["request"]["memory"] is False and on["request"]["memory"] is True
    assert off["request"]["decision"] == on["request"]["decision"]
    assert off["case"] == on["case"] and off["case"]["analysis_id"] == view["id"]
    assert health["visitor"]["scripted"]["hour_left"] == 28, "two runs; the intake is its own count"
    assert health["visitor"]["case"]["hour_left"] == 9


def test_a_pair_after_one_intake_is_refused_whole_when_two_runs_do_not_fit(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, tailgate_scripted_per_hour=1, banks=RecordingBanks()) as c:
        view = analyze(c).json()
        refused = start(c, view, pair=True)
        single = start(c, view)
    assert refused.status_code == 429 and refused.json()["code"] == "scripted_hourly_limit"
    assert single.status_code == 202


# -- nothing a visitor typed reaches Hindsight, or a log ------------------------------------------

CANARY_CASE = "CANARY-CASE-TEXT-9d2f4b"
CANARY_ANSWER = "CANARY-ANSWER-71ab05"


@pytest.mark.parametrize("who", ["visitor", "owner"])
def test_no_word_a_visitor_typed_reaches_any_hindsight_call_of_a_custom_run(
    tmp_path, monkeypatch, who
):
    banks = RecordingBanks()
    headers = OWNER if who == "owner" else None
    text = f"{HOSPITAL} {CANARY_CASE}"
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        view = analyze(client, text, headers=headers).json()
        question = view["questions"][0]
        record = ran(
            client,
            view,
            memory=True,
            headers=headers,
            answers=[{"id": question["id"], "answer": CANARY_ANSWER}],
        )
    assert record["status"] == "completed" and record["retained"], "a lesson was stored"
    assert (
        CANARY_ANSWER in record["request"]["decision"]
        and CANARY_CASE in record["request"]["decision"]
    )
    sent = banks.everything()
    assert "retain" in sent and "recall" in sent and "reflect" in sent
    assert CANARY_CASE not in sent and CANARY_ANSWER not in sent
    queries = {
        item[1]["query"]
        for bank in banks.values()
        for item in bank.payloads
        if item[0] in {"recall", "reflect"}
    }
    context = CaseContext.model_validate(record["case"])
    assert queries == {recall_query(context)}
    operations = [e["data"] for e in record["events"] if e["kind"] == "memory_op"]
    assert operations and all(CANARY_CASE not in json.dumps(op) for op in operations)
    assert CANARY_CASE not in json.dumps(record["lessons"]) + record["reflection"]
    stored_in = {
        name for name, bank in banks.items() if any(item[0] == "retain" for item in bank.payloads)
    }
    visitor_banks = {name for name in banks if name.startswith("tg-visit-")}
    assert stored_in == ({CURATED} if who == "owner" else visitor_banks) and stored_in


def test_an_ordinary_run_still_asks_hindsight_with_its_decision_so_the_difference_is_real(
    tmp_path, monkeypatch
):
    banks = RecordingBanks()
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        created = client.post(
            "/api/runs", json={"decision": HOSPITAL, "domain": "ticketing", "memory": True}
        ).json()
        wait_for(client, created["id"])
    assert HOSPITAL in banks.everything(), (
        "the existing path is unchanged; only a custom case differs"
    )


def test_the_logs_carry_a_salted_hash_and_lengths_of_a_case_never_its_words(tmp_path, monkeypatch):
    capture = Captured()
    logs.LOGGER.addHandler(capture)
    logs.LOGGER.setLevel(logging.INFO)
    text = f"{HOSPITAL} {CANARY_CASE}"
    try:
        with app_for(tmp_path, monkeypatch) as client:
            view = analyze(client, text).json()
            ran(client, view, answers=[{"id": "q1", "answer": CANARY_ANSWER}])
    finally:
        logs.LOGGER.removeHandler(capture)
    every = json.dumps(capture.lines)
    assert CANARY_CASE not in every and CANARY_ANSWER not in every and "nurses" not in every
    [analysed] = [line for line in capture.lines if line["event"] == "case_analyzed"]
    assert analysed["chars"] == len(clean(text)) and len(analysed["case"]) == 12
    assert analysed["source"] == "scripted" and analysed["provider"] == "scripted"
    assert analysed["requests"] == 0 and len(analysed["client"]) == 12
    [started] = [line for line in capture.lines if line["event"] == "run_started"]
    assert started["custom"] is True
    routes = {line["route"] for line in capture.lines if line["event"] == "request"}
    assert "/api/cases/analyze" in routes and "/api/cases/{analysis_id}/runs" in routes


def test_the_same_text_has_the_same_hash_and_another_text_another(tmp_path, monkeypatch):
    capture = Captured()
    logs.LOGGER.addHandler(capture)
    logs.LOGGER.setLevel(logging.INFO)
    try:
        with app_for(tmp_path, monkeypatch) as client:
            analyze(client, HOSPITAL)
            analyze(client, HOSPITAL)
            analyze(client, HOSPITAL + " Different.")
    finally:
        logs.LOGGER.removeHandler(capture)
    first, second, third = [
        line["case"] for line in capture.lines if line["event"] == "case_analyzed"
    ]
    assert first == second != third


# -- health, the janitor and local mode -----------------------------------------------------------


def test_health_says_whether_cases_are_available_and_their_limits(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        body = client.get("/api/health").json()
    assert body["cases"] == {
        "available": True,
        "text_min": 40,
        "text_max": 4000,
        "questions_max": 5,
        "answer_max": 160,
        "expires_minutes": 60,
    }
    assert body["limits"]["case_per_hour"] == 10 and body["limits"]["case_running"] == 4
    assert body["limits"]["case_seconds"] == 45
    assert body["visitor"]["case"] == {
        "hour_left": 10,
        "hour_next": None,
        "day_left": 8,
        "day_next": None,
    }


def test_an_expired_analysis_is_swept_and_a_live_one_is_not(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        old, new = analyze(client).json(), analyze(client).json()
        analyses = client.app.state.analyses
        analyses.clock = lambda: time.time() + 3_601
        db = client.app.state.store.connect
        assert client.app.state.janitor.sweep_once()
        with db() as rows:
            left = rows.execute("SELECT COUNT(*) FROM analyses").fetchone()[0]
    assert old["id"] != new["id"] and left == 0


def test_a_local_server_analyses_and_runs_a_case_with_no_limits(tmp_path):
    settings = Settings(runs_dir=tmp_path / "runs", results_dir=tmp_path / "results")
    with TestClient(create_app(settings, lambda record: ScriptedLLM())) as client:
        view = client.post("/api/cases/analyze", json={"text": HOSPITAL}).json()
        created = client.post(f"/api/cases/{view['id']}/runs", json={})
        record = wait_for(client, created.json()["id"])
        health = client.get("/api/health").json()
    assert created.status_code == 202 and record["status"] == "completed"
    assert health["cases"]["available"] is True and health["visitor"] is None


def test_the_scripted_option_is_never_presented_as_a_model(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, factory=SCRIPTED) as client:
        view = analyze(client, provider="scripted").json()
        record = ran(client, view)
    assert view["source"] == "scripted" and record["source"] == "scripted"
    assert record["case"]["source"] == "scripted" and record["case"]["model"] == "scripted"
