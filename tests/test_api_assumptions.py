"""What-if assumptions through the API: what the card offers, what a run may be started with, what
is refused in words, and that a run with a visitor's numbers executes them and stores no lesson."""

import json

import pytest
from case_fakes import HOSPITAL
from pydantic import ValidationError
from test_api_cases import (
    RecordingBanks,
    analyze,
    ran,
    start,
)
from test_api_public import CURATED, app_for

from tailgate.agents.analyst import Outcome
from tailgate.cases.intake import view_of
from tailgate.cases.keywords import keyword_analysis
from tailgate.cases.models import (
    CaseAnalysis,
    CaseAssumption,
    ClassHint,
    SuggestedAssumption,
    WorldChoice,
)
from tailgate.cases.store import StoredAnalysis
from tailgate.cases.text import clean
from tailgate.public import visitor_key

# The keyword table reads this as the e-commerce world's load test, and nothing else.
SURGE = "A sudden surge of 20,000 customers at peak causes timeouts at checkout during the sale."
JSON = {"Content-Type": "application/json"}


def offered(view):
    return {item["knob"]: item for item in view["assumptions"]}


# -- the card: what a visitor may change ---------------------------------------------------------


def test_the_card_offers_the_assumptions_of_the_tests_that_will_run_with_their_range(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, SURGE).json()
    assert [test["id"] for test in view["plan"]["tests"]] == ["EC-LOAD-TIMEOUT"]
    assert list(offered(view)) == ["load_multiplier", "workers"]
    load, workers = offered(view).values()
    assert (load["default"], load["minimum"], load["maximum"]) == (1, 0.5, 5)
    assert (workers["default"], workers["minimum"], workers["maximum"]) == (1_000, 250, 4_000)
    assert load["integer"] is False and workers["integer"] is True
    assert load["applies_to"] == workers["applies_to"] == ["EC-LOAD-TIMEOUT"]
    assert load["suggested"] is None and load["reason"] == "" and load["default_words"] == "1"
    assert "10,000" in load["meaning"]


def test_a_case_whose_tests_have_no_number_to_change_offers_nothing(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, HOSPITAL).json()
    # The hospital case maps to a double allocation and a race: only the first has a count.
    assert [test["id"] for test in view["plan"]["tests"]] == [
        "TK-DUP-ALLOCATION",
        "TK-CANCEL-BOOK-RACE",
    ]
    assert list(offered(view)) == ["concurrency"]
    assert offered(view)["concurrency"]["applies_to"] == ["TK-DUP-ALLOCATION"]
    assert offered(view)["concurrency"]["default"] is None
    assert "drawn from the seed" in offered(view)["concurrency"]["default_words"]


def test_a_case_no_world_fits_offers_the_assumptions_of_every_test_of_the_closest_world(
    tmp_path, monkeypatch
):
    text = clean("We want to move our office to a new city and decide when to tell the staff.")
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, text).json()
    assert view["plan"]["closest_only"] is True
    world = view["plan"]["world"]
    assert world in {"ecommerce", "ticketing", "devops"}
    every_test = {test["id"] for test in view["plan"]["tests"]}
    for item in view["assumptions"]:
        assert item["applies_to"] and set(item["applies_to"]) <= every_test


# -- a run started with the visitor's numbers -----------------------------------------------------


def test_a_run_started_with_assumptions_is_executed_with_them_and_records_them(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, SURGE).json()
        record = ran(client, view, extra={"assumptions": {"load_multiplier": 2, "workers": 800}})
    assert record["status"] == "completed"
    assert record["case"]["assumptions"] == [
        {
            "knob": "load_multiplier",
            "label": "Load",
            "value": 2,
            "phrase": "2x load",
            "source": "visitor",
        },
        {
            "knob": "workers",
            "label": "Payment workers",
            "value": 800,
            "phrase": "800 workers",
            "source": "visitor",
        },
    ]
    results = [
        r for round_ in record["rounds"] for r in [*round_["results"], *round_["regression"]]
    ]
    results += record["final_regression"]
    assert results
    for result in results:
        assert result["assumptions"] == {"load_multiplier": 2, "workers": 800}
        assert result["evidence"]["orders"] == 20_000
        assert result["evidence"]["capacity"] in {800, 3_200}
    # Twice the load is more than the largest plan can serve in time: the failure stands, and the
    # run says so instead of finding a plan that does not exist.
    assert record["report"]["unresolved"] == ["EC-LOAD-TIMEOUT"]


def test_a_run_without_assumptions_records_none_and_its_results_are_written_as_before(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, SURGE).json()
        record = ran(client, view)
    assert record["case"]["assumptions"] == []
    results = [
        r for round_ in record["rounds"] for r in [*round_["results"], *round_["regression"]]
    ]
    assert results and all("assumptions" not in r for r in results)
    assert record["report"]["unresolved"] == []


def test_both_runs_of_a_pair_are_executed_with_the_same_assumptions(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch, banks=RecordingBanks()) as client:
        view = analyze(client, SURGE).json()
        created = start(client, view, pair=True, extra={"assumptions": {"workers": 900}})
        assert created.status_code == 202, created.text
        pair = created.json()
        records = [client.get(f"/api/runs/{run['id']}").json() for run in (pair["off"], pair["on"])]
    assert {tuple(r["case"]["assumptions"][0].items()) for r in records} == {
        tuple(
            {
                "knob": "workers",
                "label": "Payment workers",
                "value": 900,
                "phrase": "900 workers",
                "source": "visitor",
            }.items()
        )
    }


# -- what is refused, and in whose words ----------------------------------------------------------


@pytest.mark.parametrize(
    "assumptions,words",
    [
        ({"load_multiplier": 9}, "Load is 0.5 to 5."),
        ({"load_multiplier": 0.4}, "Load is 0.5 to 5."),
        ({"workers": 100}, "Payment workers is 250 to 4,000."),
        ({"workers": 4_001}, "Payment workers is 250 to 4,000."),
        ({"workers": 800.5}, "Payment workers must be a whole number."),
        ({"workers": True}, "Payment workers must be a number."),
        ({"workers": "800"}, "Payment workers must be a number."),
        ({"workers": None}, "Payment workers must be a number."),
        ({"workers": [800]}, "Payment workers must be a number."),
        ({"workers": 10**400}, "Payment workers is 250 to 4,000."),
        ({"concurrency": 5}, "names something this case's tests do not use"),
        ({"redeliveries": 3}, "names something this case's tests do not use"),
        ({"nonsense": 1}, "names something this case's tests do not use"),
    ],
)
def test_an_assumption_that_is_not_one_the_case_offers_or_not_in_range_is_refused_in_words(
    tmp_path, monkeypatch, assumptions, words
):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, SURGE).json()
        before = client.get("/api/health").json()["visitor"]["scripted"]
        refusal = start(client, view, extra={"assumptions": assumptions})
        pair = start(client, view, pair=True, extra={"assumptions": assumptions})
        after = client.get("/api/health").json()["visitor"]["scripted"]
    for response in (refusal, pair):
        assert response.status_code == 422, response.text
        assert response.json()["code"] == "invalid_request" and words in response.json()["detail"]
    assert after == before, "a refusal costs the visitor no run"


def test_a_refusal_never_repeats_what_was_sent(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, SURGE).json()
        for assumptions in ({"workers": 123456789}, {"a-secret-name": 3}):
            response = start(client, view, extra={"assumptions": assumptions})
            assert response.status_code == 422
            assert "123456789" not in response.text and "a-secret-name" not in response.text


def test_nor_when_building_the_record_of_a_valid_value_fails(tmp_path, monkeypatch):
    # Not reachable today: a value that passed the range always builds. The words are fixed anyway,
    # so a validator added later cannot start to echo what a visitor sent.
    def broken(**fields):
        raise ValueError(f"cannot build {fields['value']}")

    monkeypatch.setattr("tailgate.cases.intake.CaseAssumption", broken)
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, SURGE).json()
        response = start(client, view, extra={"assumptions": {"workers": 800}})
    assert response.status_code == 422 and response.json()["code"] == "invalid_request"
    assert "An assumption could not be read." in response.json()["detail"]
    assert "800" not in response.text


def test_a_record_that_fails_to_validate_names_where_and_never_what():
    with pytest.raises(ValidationError) as failed:
        CaseAssumption(
            knob="workers", label="Workers", value="secret-4242", phrase="x", source="visitor"
        )
    assert "secret-4242" not in str(failed.value) and "value" in str(failed.value)


@pytest.mark.parametrize("literal", ["NaN", "Infinity", "-Infinity"])
def test_a_number_that_is_not_finite_is_refused(tmp_path, monkeypatch, literal):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, SURGE).json()
        response = client.post(
            f"/api/cases/{view['id']}/runs",
            content=f'{{"assumptions": {{"workers": {literal}}}}}'.encode(),
            headers=JSON,
        )
    assert response.status_code == 422 and "must be a number" in response.json()["detail"]


def test_more_assumptions_than_there_are_is_refused_without_reading_them(tmp_path, monkeypatch):
    many = {f"x{n}": n for n in range(6)}
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, SURGE).json()
        response = start(client, view, extra={"assumptions": many})
    assert response.status_code == 422 and response.json()["code"] == "invalid_request"
    assert "x5" not in response.text


def test_the_bounds_themselves_are_allowed(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        view = analyze(client, SURGE).json()
        low = start(client, view, extra={"assumptions": {"load_multiplier": 0.5, "workers": 250}})
        high = start(client, view, extra={"assumptions": {"load_multiplier": 5, "workers": 4_000}})
    assert low.status_code == high.status_code == 202


# -- where a value came from ----------------------------------------------------------------------


def with_suggestions(client, *suggestions):
    """An analysis, kept for this visit, in which the analyst proposed these values."""
    outcome_analysis = keyword_analysis(clean(SURGE)).model_copy(
        update={
            "assumptions": [
                SuggestedAssumption(knob=knob, value=value, reason=reason)
                for knob, value, reason in suggestions
            ]
        }
    )
    view = view_of(
        Outcome(outcome_analysis, "scripted", "scripted"),
        analysis_id="b" * 32,
        expires_at=client.app.state.analyses.expiry(),
        provider="scripted",
        requests=0,
    )
    visitor = visitor_key(client.cookies["tg_visitor"])
    client.app.state.analyses.save(
        visitor, StoredAnalysis(view=view, text=clean(SURGE)), client.app.state.analyses.expiry()
    )
    return view.model_dump()


def test_a_value_equal_to_the_analysts_suggestion_is_marked_suggested_any_other_the_visitors(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch) as client:
        analyze(client, SURGE)  # gives this visit its cookie
        view = with_suggestions(
            client,
            ("load_multiplier", 3, "The case expects thirty thousand payments."),
            ("workers", 800, "The case says the processor serves about eight hundred at once."),
        )
        assert offered(view)["load_multiplier"]["suggested"] == 3
        assert "thirty thousand" in offered(view)["load_multiplier"]["reason"]
        record = ran(client, view, extra={"assumptions": {"load_multiplier": 3, "workers": 900}})
    sources = {item["knob"]: item["source"] for item in record["case"]["assumptions"]}
    assert sources == {"load_multiplier": "suggested", "workers": "visitor"}


def test_a_suggestion_is_only_a_suggestion_until_the_visitor_sends_it(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        analyze(client, SURGE)
        view = with_suggestions(client, ("load_multiplier", 4, "The case says forty thousand."))
        record = ran(client, view)
    assert record["case"]["assumptions"] == []
    assert all("assumptions" not in r for r in record["final_regression"])


def test_a_suggestion_for_a_test_that_will_not_run_is_not_offered(tmp_path, monkeypatch):
    analysis = CaseAnalysis(
        restatement="A case.",
        world=WorldChoice(world="ticketing", reason="Seats.", fit="strong"),
        classes=[ClassHint(failure_class="race", reason="Why.", confidence="high")],
        assumptions=[
            SuggestedAssumption(knob="load_multiplier", value=3, reason="Thirty thousand.")
        ],
    )
    view = view_of(
        Outcome(analysis, "model", "m"),
        analysis_id="c" * 32,
        expires_at=1.0,
        provider="scripted",
        requests=1,
    )
    assert view.assumptions == []


# -- memory: a visitor's numbers are not a lesson -------------------------------------------------


def test_a_run_with_assumptions_and_memory_on_recalls_and_stores_nothing(tmp_path, monkeypatch):
    banks = RecordingBanks()
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        view = analyze(client, SURGE).json()
        record = ran(client, view, memory=True, extra={"assumptions": {"workers": 800}})
        plain = ran(client, view, memory=True)
    assert record["status"] == "completed" and record["retained"] == []
    [note] = [e for e in record["events"] if e["kind"] == "memory_readonly"]
    assert note["data"]["reason"] == "assumptions"
    assert plain["retained"], "the same case without assumptions stores its lessons"
    stored = [
        item
        for bank in banks.values()
        for item in bank.payloads
        if item[0] == "retain" and bank is not banks[CURATED]
    ]
    wrote = json.dumps(stored, default=str)
    assert "assumptions" not in wrote and "800" not in wrote
