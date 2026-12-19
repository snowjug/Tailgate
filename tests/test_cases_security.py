"""What the security review of your own case found, each held by a test that fails without its fix:
cleaning the text is a fixed point and the keyword table (the last resort) cannot raise, a real
analysis has a daily cap of its own and a ceiling on what it may spend, a run is not admitted into
the reserve while analyses are being read, a place among the readers is always given back, and one
failing housekeeping step does not stop the rest."""

import json
import logging
import random
import time

import pytest
from case_fakes import HOSPITAL, Canned, answer
from gemini_mock import HIGH_DEMAND_503, MockGemini
from groq_mock import FakeClock, status, wrong_text
from pydantic import ValidationError
from test_api_cases import GEMINI, OWNER, Captured, analyze, real_app
from test_api_public import app_for
from test_public import RESERVE, make_gate, refused, visitor

from tailgate import logs
from tailgate.api import Counted
from tailgate.cases.keywords import keyword_analysis
from tailgate.cases.models import CaseAnalysis
from tailgate.cases.text import MARKUP, clean, plain
from tailgate.llm.base import ProviderError
from tailgate.public import INTAKE_REQUESTS, REAL_RUN_REQUESTS, Gate, Refusal

# -- the text rules are a fixed point, and the last resort cannot raise ----------------------------

# What a careless paste or a hostile one can hold: a hidden character between a letter and its
# accent, controls, separators, spaces of every width, markup, a lone surrogate, private use.
ALPHABET = [
    *"aex 1",
    "\u00e9",
    "\u0301",
    "\u0308",
    "\u200d",
    "\u200b",
    "\u00ad",
    "\ufeff",
    "\u202e",
    "\x00",
    "\x07",
    "\x85",
    "\u2028",
    "\r",
    "\n",
    "\t",
    "\u00a0",
    "\u2003",
    "<",
    ">",
    "`",
    "&",
    "#",
    ";",
    "\ud800",
    "\ue000",
    "\U0001f600",
    "\u0378",
]


def pasted(rng: random.Random, longest: int = 30) -> str:
    return "".join(rng.choice(ALPHABET) for _ in range(rng.randrange(1, longest)))


def test_a_hidden_character_between_a_letter_and_its_accent_is_cleaned_to_a_fixed_point():
    once = clean("A hospital wing, cafe\u200d\u0301, where two nurses assign the last bed")
    assert "\u200d" not in once and clean(once) == once


def test_cleaning_twice_is_cleaning_once_whatever_was_pasted():
    rng = random.Random(20261219)
    for _ in range(20_000):
        text = pasted(rng)
        once = clean(text)
        assert clean(once) == once, repr(text)


def test_the_keyword_table_answers_any_cleaned_text_and_never_raises():
    rng = random.Random(7)
    for _ in range(5_000):
        text = clean(pasted(rng, 120))
        if text:
            assert isinstance(keyword_analysis(text), CaseAnalysis), repr(text)


@pytest.mark.parametrize("text", ["<" * 60, "`" * 60, "&#65; " * 12, "](" * 30])
def test_a_text_that_is_nothing_but_markup_is_still_given_a_plain_restatement(text):
    analysis = keyword_analysis(clean(text))
    assert analysis.restatement and plain(analysis.restatement, 240) == analysis.restatement


@pytest.mark.parametrize(
    "words",
    ["see _https://evil.test/x_ now", "go to _www.evil.test_", "a:_javascript:alert(1)"],
)
def test_a_link_hidden_behind_an_underscore_is_still_markup(words):
    assert MARKUP.search(words), words
    with pytest.raises(ValueError):
        plain(words, 240)


def test_an_ordinary_sentence_with_a_colon_is_not_markup():
    assert plain("Handles patient data: names and beds, and the metadata: tags", 240)


def test_a_hidden_character_before_an_accent_is_a_normal_analysis_and_not_a_500(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        accent = analyze(client, HOSPITAL + " The cafe\u200d\u0301 wing has beds too.")
        markup = analyze(client, "<" * 60)
    assert accent.status_code == 200 and accent.json()["source"] == "scripted"
    assert markup.status_code == 200 and markup.json()["restatement"]


def test_when_the_model_fails_the_table_answers_for_the_same_hostile_text(tmp_path, monkeypatch):
    mock = MockGemini(by_role={"Analyst": lambda call: wrong_text("I would rather chat.")})
    with real_app(tmp_path, monkeypatch, mock) as client:
        response = analyze(
            client, HOSPITAL + " The cafe\u200d\u0301 wing has beds too.", provider=GEMINI
        )
    assert response.status_code == 200 and response.json()["source"] == "fallback"


def test_a_rejected_analysis_does_not_print_what_it_was_given():
    given = json.dumps(
        {
            "restatement": "SECRET words about my ward",
            "classes": [{"failure_class": "SECRET-CLASS", "reason": "x", "confidence": "low"}],
        }
    )
    with pytest.raises(ValidationError) as caught:
        CaseAnalysis.model_validate_json(given)
    assert "SECRET" not in str(caught.value)


# -- a real analysis has a daily cap of its own ---------------------------------------------------


def test_real_analyses_have_a_daily_cap_and_scripted_ones_and_the_owner_do_not(
    tmp_path, monkeypatch
):
    factory = lambda record: Canned(answer())  # noqa: E731
    with app_for(
        tmp_path, monkeypatch, factory=factory, tailgate_real_per_day=2, tailgate_case_per_hour=50
    ) as client:
        real = [analyze(client, provider=GEMINI) for _ in range(3)]
        scripted = analyze(client)
        owner = analyze(client, provider=GEMINI, headers=OWNER)
        health = client.get("/api/health").json()
    assert [response.status_code for response in real] == [200, 200, 429]
    body = real[2].json()
    assert set(body) == {"detail", "code", "retry_after"}
    assert body["code"] == "case_daily_limit" and body["retry_after"] > 0
    assert body["detail"].startswith("You have started 2 real-model case analyses in the last 24")
    assert real[2].headers["retry-after"] == str(body["retry_after"])
    assert scripted.status_code == 200 and owner.status_code == 200
    assert health["visitor"]["case"]["day_left"] == 0
    assert health["visitor"]["case"]["day_next"] > 0


def test_a_network_cannot_dodge_the_daily_cap_of_real_analyses_by_clearing_cookies(
    tmp_path, monkeypatch
):
    factory = lambda record: Canned(answer())  # noqa: E731
    with app_for(
        tmp_path, monkeypatch, factory=factory, tailgate_real_per_day=1, tailgate_case_per_hour=50
    ) as client:
        statuses = []
        for _ in range(4):
            client.cookies.clear()
            statuses.append(analyze(client, provider=GEMINI).status_code)
    assert statuses == [200, 200, 200, 429], "one visitor each; the address's cap is 3 x 1"


# -- an analysis may spend two requests, and the reserve counts the analyses being read ----------


@pytest.mark.parametrize("fault", [HIGH_DEMAND_503, status(429)], ids=["busy-503", "limited-429"])
def test_a_failing_model_cannot_make_one_analysis_spend_more_than_its_allowance(
    tmp_path, monkeypatch, fault
):
    mock = MockGemini(always=fault)
    with real_app(tmp_path, monkeypatch, mock) as client:
        view = analyze(client, provider=GEMINI).json()
    assert view["source"] == "fallback" and view["plan"]["world"] == "ticketing"
    assert view["requests"] <= INTAKE_REQUESTS and len(mock.requests) <= INTAKE_REQUESTS


class Shared:
    """A stand-in for the shared limiter: it counts what reaches it and may announce a wait."""

    def __init__(self, wait: float = 0.0) -> None:
        self.wait = wait
        self.requests = 0

    def acquire(self, tokens, on_wait=None):
        if self.wait and on_wait:
            on_wait(self.wait)
        self.requests += 1


def test_a_counter_with_a_limit_refuses_the_request_after_the_last_one_it_may_spend():
    shared = Shared()
    counted = Counted(shared, limit=2)
    counted.acquire(10)
    counted.acquire(10)
    with pytest.raises(ProviderError):
        counted.acquire(10)
    assert shared.requests == 2 and counted.spent == 2


def test_a_wait_that_would_outlast_the_deadline_is_refused_before_it_is_slept():
    shared, now = Shared(wait=60), [100.0]
    counted = Counted(shared, deadline=145.0, clock=lambda: now[0])
    with pytest.raises(ProviderError):
        counted.acquire(10)
    assert shared.requests == 0 and counted.spent == 0
    shared.wait = 10
    counted.acquire(10)
    assert shared.requests == 1
    now[0] = 146.0
    with pytest.raises(ProviderError):
        counted.acquire(10)


def test_a_run_is_not_admitted_into_the_reserve_while_analyses_are_being_read(tmp_path):
    clock = FakeClock()
    gate = make_gate(tmp_path, clock, remaining=RESERVE + REAL_RUN_REQUESTS)
    me = visitor("me")
    gate.admit(me, "real", ["fits"])
    gate.release("real")
    for index in range(4):
        gate.admit_analysis(visitor(f"reader{index}", ip=f"198.51.100.{index}"), "scripted")
    refusal = refused(gate, me, run_ids=("late",))
    assert (refusal.status_code, refusal.code) == (503, "real_budget_used")
    for _ in range(4):
        gate.release_analysis()
    gate.admit(me, "real", ["fits-again"])


def test_a_resumed_run_counts_the_analyses_being_read_too(tmp_path):
    clock = FakeClock()
    gate: Gate = make_gate(tmp_path, clock, remaining=RESERVE + REAL_RUN_REQUESTS)
    me = visitor("me")
    gate.take_slot(me, "real")
    gate.release("real")
    for index in range(4):
        gate.admit_analysis(visitor(f"reader{index}", ip=f"198.51.100.{index}"), "scripted")
    with pytest.raises(Refusal) as raised:
        gate.take_slot(me, "real")
    assert raised.value.code == "real_budget_used"


# -- a place among the readers is always given back ---------------------------------------------


class FailsToClose(Canned):
    def close(self):
        raise RuntimeError("the connection would not close")


def test_a_place_is_given_back_even_when_the_model_connection_will_not_close(tmp_path, monkeypatch):
    with app_for(
        tmp_path,
        monkeypatch,
        factory=lambda record: FailsToClose(answer()),
        tailgate_case_running=1,
    ) as client:
        first = analyze(client, provider=GEMINI)
        second = analyze(client, provider=GEMINI)
    assert first.status_code == 200 and second.status_code == 200, "the one place was given back"


# -- one failing housekeeping step does not stop the others ---------------------------------------


def test_a_failing_bank_sweep_does_not_stop_the_prune_or_the_sweep_of_old_analyses(
    tmp_path, monkeypatch
):
    capture = Captured()
    logs.LOGGER.addHandler(capture)
    logs.LOGGER.setLevel(logging.INFO)
    try:
        with app_for(tmp_path, monkeypatch) as client:
            janitor = client.app.state.janitor
            janitor.stop()
            analyze(client)
            store = client.app.state.analyses

            def rows() -> int:
                with store.connect() as db:
                    return db.execute("SELECT COUNT(*) FROM analyses").fetchone()[0]

            assert rows() == 1
            store.clock = lambda: time.time() + 3_601

            def broken(now):
                raise RuntimeError("no Hindsight key")

            monkeypatch.setattr(janitor, "sweep_banks", broken)
            janitor.sweep_once()
            assert rows() == 0, "the expired analysis was swept although the bank sweep failed"
    finally:
        logs.LOGGER.removeHandler(capture)
    failed = [line for line in capture.lines if line.get("code") == "step_failed"]
    assert failed and failed[0]["step"] == "banks"
    assert "no Hindsight key" not in json.dumps(capture.lines)
