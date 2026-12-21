"""`DELETE /api/visitor/data`: a visitor of a public site deletes what the site keeps for them, and
nothing else. Each test guards one rule of that route and fails without it. Every Hindsight is the
in-memory stand-in (one per bank id), so nothing here reaches the network."""

import time

from fastapi.testclient import TestClient
from hindsight_fake import Unavailable
from test_api_public import (
    CODE,
    CURATED,
    DECISION,
    MEMORY,
    Banks,
    another_visitor,
    app_for,
    finished,
    seed_curated,
    visitor_of,
)

from tailgate.api import create_app
from tailgate.config import Settings
from tailgate.models import Decision, Run
from tailgate.public import Client

FORGET = "/api/visitor/data"
OWNER = {"X-Tailgate-Access": CODE}


def bank_of(client):
    return client.app.state.visitor_banks.get(visitor_of(client)).bank


def deleted(banks):
    return {name for name, fake in banks.items() if "delete_bank" in fake.calls}


def going(client, status="running"):
    """A run of this visitor that has not finished, as the ledger would have it."""
    client.get("/api/health")
    run = Run(
        request=Decision(decision=DECISION), source="scripted", model="scripted", status=status
    )
    client.app.state.store.save(run)
    mine = Client(ip="203.0.113.5", visitor=visitor_of(client), owner=False)
    client.app.state.gate.ledger.record("scripted", mine, run.id, time.time())
    return run


def test_a_visitor_deletes_their_notebook_and_runs_and_no_ones_else(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as mine:
        theirs = another_visitor(mine)
        my_run = finished(mine, MEMORY)
        their_run = finished(theirs, MEMORY)
        mine_bank, their_bank = bank_of(mine), bank_of(theirs)
        assert mine_bank != their_bank
        assert mine.get(f"/api/runs/{my_run['id']}").status_code == 200

        gone = mine.delete(FORGET)

        assert gone.status_code == 200
        assert gone.json() == {"notebook": "deleted", "runs": 1, "analyses": 0}
        assert mine.get(f"/api/runs/{my_run['id']}").status_code == 404
        assert mine.app.state.visitor_banks.get(visitor_of(mine)) is None
        assert deleted(banks) == {mine_bank}, "not the other visitor's, and not the shared one"
        assert theirs.get(f"/api/runs/{their_run['id']}").status_code == 200
        assert theirs.app.state.visitor_banks.get(visitor_of(theirs)).bank == their_bank
        assert CURATED not in deleted(banks)


def test_asking_again_finds_nothing_and_says_so(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        first = client.delete(FORGET).json()
        again = client.delete(FORGET)
    assert first["notebook"] == "deleted" and first["runs"] == 1
    assert again.status_code == 200
    assert again.json() == {"notebook": "none", "runs": 0, "analyses": 0}


def test_a_browser_with_nothing_stored_deletes_nothing_of_anyone_else(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as first:
        finished(first, MEMORY)
        newcomer = another_visitor(first)
        answer = newcomer.delete(FORGET)
        assert first.app.state.visitor_banks.get(visitor_of(first)) is not None
    assert answer.status_code == 200
    assert answer.json() == {"notebook": "none", "runs": 0, "analyses": 0}
    assert deleted(banks) == set()


def test_only_the_cookie_of_the_request_says_whose_data_it_is(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as mine:
        theirs = another_visitor(mine)
        their_run = finished(theirs, MEMORY)
        their_key = visitor_of(theirs)
        their_bank = bank_of(theirs)
        named = {"visitor": their_key, "bank": their_bank, "run_id": their_run["id"]}
        answer = mine.request(
            "DELETE", FORGET, params=named, json=named, headers={"X-Tailgate-Visitor": their_key}
        )
        assert answer.status_code == 200 and answer.json()["notebook"] == "none"
        assert theirs.get(f"/api/runs/{their_run['id']}").status_code == 200
        assert theirs.app.state.visitor_banks.get(their_key).bank == their_bank
    assert deleted(banks) == set()


def test_the_owner_and_a_local_server_are_told_there_is_nothing_to_delete(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        owners = finished(client, MEMORY, OWNER)
        refused = client.delete(FORGET, headers=OWNER)
        assert client.get(f"/api/runs/{owners['id']}", headers=OWNER).status_code == 200
    assert refused.status_code == 422
    assert set(refused.json()) == {"detail", "code", "retry_after"}
    assert refused.json()["code"] == "not_a_visitor"
    local = Settings(runs_dir=tmp_path / "local", results_dir=tmp_path / "none")
    with TestClient(create_app(local)) as server:
        local_refusal = server.delete(FORGET)
    assert local_refusal.status_code == 422
    assert local_refusal.json()["code"] == "not_a_visitor"
    assert deleted(banks) == set()


def test_a_run_still_going_is_refused_for_free_and_nothing_is_deleted(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        busy = going(client)
        for _ in range(5):
            refused = client.delete(FORGET)
            assert refused.status_code == 409
            assert set(refused.json()) == {"detail", "code", "retry_after"}
            assert refused.json()["code"] == "run_in_progress"
        assert deleted(banks) == set()
        assert client.get(f"/api/runs/{busy.id}").status_code == 200
        assert client.app.state.visitor_banks.get(visitor_of(client)) is not None

        assert client.app.state.store.transition(busy.id, "running", "completed")
        gone = client.delete(FORGET)
    assert gone.status_code == 200, "five refusals used none of the three turns an hour"
    assert gone.json() == {"notebook": "deleted", "runs": 2, "analyses": 0}


def with_notebook(client):
    """A notebook of this visitor's own, as a Memory ON run registers one."""
    client.get("/api/health")
    bank, _ = client.app.state.visitor_banks.claim(visitor_of(client), 10)
    return bank


def test_a_fourth_notebook_deleted_in_an_hour_is_refused_before_anything_is_deleted(
    tmp_path, monkeypatch
):
    banks = Banks()
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        for _ in range(3):
            with_notebook(client)
            assert client.delete(FORGET).status_code == 200
        kept = with_notebook(client)
        saved = going(client, "completed")
        refusal = client.delete(FORGET)
        assert client.get(f"/api/runs/{saved.id}").status_code == 200, "the run is still there"
        assert bank_of(client) == kept and "delete_bank" not in banks[kept].calls
    assert refusal.status_code == 429
    body = refusal.json()
    assert set(body) == {"detail", "code", "retry_after"}
    assert body["code"] == "forget_rate_limited" and 0 < body["retry_after"] <= 3600
    assert refusal.headers["retry-after"] == str(body["retry_after"])


def test_a_call_with_no_notebook_to_delete_costs_no_turn_of_the_address(tmp_path, monkeypatch):
    banks = Banks()
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        strangers = [another_visitor(client).delete(FORGET) for _ in range(12)]
        with_notebook(client)
        mine = client.delete(FORGET)
    assert [answer.status_code for answer in strangers] == [200] * 12
    assert mine.status_code == 200 and mine.json()["notebook"] == "deleted"


def test_forgetting_drops_the_memory_views_kept_for_a_minute(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        client.get("/api/memory/bank")
        warm = len(banks[CURATED].calls)
        client.get("/api/memory/bank")
        assert len(banks[CURATED].calls) == warm, "the second view came from the cache"
        assert client.delete(FORGET).status_code == 200
        client.get("/api/memory/bank")
    assert len(banks[CURATED].calls) > warm, "the view was computed again after the delete"


def test_a_notebook_that_cannot_be_deleted_is_reported_and_stays_for_another_try(
    tmp_path, monkeypatch
):
    banks = Banks()
    seed_curated(banks)

    def unreachable(bank_id):
        raise Unavailable("the memory service did not answer")

    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        mine = bank_of(client)
        banks[mine].delete_bank = unreachable
        failed = client.delete(FORGET)
        assert failed.status_code == 200
        assert failed.json() == {"notebook": "failed", "runs": 1, "analyses": 0}
        assert bank_of(client) == mine, "still registered, so that it can be tried again"
        del banks[mine].delete_bank
        retried = client.delete(FORGET)
    assert retried.json() == {"notebook": "deleted", "runs": 0, "analyses": 0}
    assert deleted(banks) == {mine}


def test_no_other_site_can_ask_for_it_for_a_visitor(tmp_path, monkeypatch):
    with app_for(tmp_path, monkeypatch) as client:
        cookie = client.get("/api/health").headers["set-cookie"]
        preflight = client.options(
            FORGET,
            headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "DELETE"},
        )
    assert "SameSite=Lax" in cookie and "HttpOnly" in cookie
    assert "access-control-allow-origin" not in preflight.headers
    assert preflight.status_code != 200
