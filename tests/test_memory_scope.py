"""`GET /api/memory/bank?scope=own`: the Memory Vault can draw a visitor's own bank beside the
shared one. Each test guards one rule of that read and fails without it. Every Hindsight is the
in-memory stand-in (one per bank id), so nothing here reaches the network.

The plain-language lessons of the Vault (frontend/src/copy/lessons.json) are held to the catalog
here as well: a failure class the Verifier can prove needs its plain words."""

import json
from pathlib import Path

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
from tailgate.memory.hindsight import HindsightMemory
from tailgate.models import Decision, Run
from tailgate.verifier.catalog import catalog

BANK = "/api/memory/bank"
OWN = {"scope": "own"}
OWNER = {"X-Tailgate-Access": CODE}
READS = {"get_bank_config", "list_directives", "list_documents", "list_memories"}
LESSONS = Path("frontend/src/copy/lessons.json")


def own_banks(banks):
    return [name for name in banks if name.startswith("tg-visit-")]


def bank_of(client):
    return client.app.state.visitor_banks.get(visitor_of(client)).bank


def ids(answer):
    return {lesson["document_id"] for lesson in answer["lessons"]}


def keep(banks, bank, document_id):
    """A verified lesson that only this bank holds, so whose answer it is can be told."""
    metadata = {
        "domain": "ecommerce",
        "failure_class": "capacity-overload",
        "test_id": "EC-LOAD-TIMEOUT",
        "run_id": "r",
        "seed": "42",
        "lesson": "x",
    }
    tags = ["verified", "ecommerce", "capacity-overload"]
    banks[bank].add_document(document_id, tags, metadata, facts=["a fact"])


def calls_of(banks):
    return {name: list(fake.calls) for name, fake in banks.items()}


def new_calls(banks, before):
    return [
        call for name, fake in banks.items() for call in fake.calls[len(before.get(name, [])) :]
    ]


# -- the curated read does not change ----------------------------------------------------------


def test_the_curated_read_is_the_same_with_or_without_the_scope_and_never_shows_the_own_bank(
    tmp_path, monkeypatch
):
    banks = Banks()
    curated = seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        record = finished(client, MEMORY)
        bare = client.get(BANK).json()
        named = client.get(BANK, params={"scope": "curated"}).json()
    assert named == bare
    assert bare["scope"] == "curated" and bare["bank"] == CURATED
    assert ids(bare) == {curated.id}, "a visitor's own lessons are not in the shared bank"
    assert record["retained"] and not set(record["retained"]) & ids(bare)
    assert bare["visitor"] == {
        "mode": "per-visitor",
        "has_bank": True,
        "lessons": len(record["retained"]),
        "idle_hours": 24,
    }


def test_a_local_server_reads_its_one_bank_as_before_and_has_no_own_bank(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    monkeypatch.setattr(
        "tailgate.api.HindsightMemory",
        lambda bank, settings: HindsightMemory(bank, settings, client=banks[bank]),
    )
    settings = Settings(
        runs_dir=tmp_path / "runs",
        results_dir=tmp_path / "results",
        hindsight_api_key="k",
        hindsight_bank=CURATED,
    )
    with TestClient(create_app(settings)) as local:
        shown = local.get(BANK)
        refused = local.get(BANK, params=OWN)
    assert shown.status_code == 200 and shown.json()["bank"] == CURATED
    assert "scope" not in shown.json() and "visitor" not in shown.json()
    assert refused.status_code == 422
    assert set(refused.json()) == {"detail", "code", "retry_after"}
    assert refused.json()["code"] == "invalid_request" and "scope=own" in refused.json()["detail"]


def test_the_owner_is_told_there_is_no_own_bank_and_nothing_is_read_for_it(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        before = calls_of(banks)
        refused = client.get(BANK, params=OWN, headers=OWNER)
        assert new_calls(banks, before) == []
        shown = client.get(BANK, headers=OWNER)
    assert refused.status_code == 422
    assert set(refused.json()) == {"detail", "code", "retry_after"}
    assert refused.json()["code"] == "invalid_request" and "scope=own" in refused.json()["detail"]
    assert shown.status_code == 200 and shown.json()["scope"] == "owner"


# -- own is the requester's bank, and only that ------------------------------------------------


def test_own_is_the_requesters_bank_in_the_same_shape_and_never_the_curated_one(
    tmp_path, monkeypatch
):
    banks = Banks()
    curated = seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        record = finished(client, MEMORY)
        response = client.get(BANK, params=OWN)
        shared = client.get(BANK).json()
    [bank] = own_banks(banks)
    answer = response.json()
    assert response.status_code == 200
    assert (answer["available"], answer["scope"], answer["bank"]) == (True, "own", bank)
    assert answer["bank_exists"] is True and answer["source"] == "hindsight"
    assert ids(answer) == set(record["retained"]) and record["retained"]
    assert curated.id not in ids(answer), "the shared bank's lessons are not the visitor's own"
    assert shared["bank"] == CURATED and ids(shared) == {curated.id}
    assert set(answer) == set(shared), "the same shape as the curated read"
    assert answer["visitor"] == {
        "mode": "per-visitor",
        "has_bank": True,
        "lessons": len(record["retained"]),
        "idle_hours": 24,
    }


def test_two_visitors_never_see_each_others_bank_whatever_the_request_names(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as one:
        two = another_visitor(one)
        finished(one, MEMORY)
        finished(two, MEMORY)
        first, second = bank_of(one), bank_of(two)
        assert first != second
        keep(banks, first, "only-in-the-first")
        keep(banks, second, "only-in-the-second")
        mine = one.get(BANK, params=OWN).json()
        theirs = two.get(BANK, params=OWN).json()
        # Nothing the request says chooses the bank: only the cookie it carries does.
        naming = one.get(
            BANK,
            params={"scope": "own", "bank": second, "bank_id": second, "visitor": visitor_of(two)},
            headers={"X-Tailgate-Visitor": visitor_of(two), "X-Tailgate-Bank": second},
        ).json()
    assert (mine["bank"], theirs["bank"]) == (first, second)
    assert "only-in-the-first" in ids(mine) and "only-in-the-second" not in ids(mine)
    assert "only-in-the-second" in ids(theirs) and "only-in-the-first" not in ids(theirs)
    assert naming["bank"] == first and "only-in-the-second" not in ids(naming)


def test_a_visitor_with_no_bank_gets_the_empty_answer_not_an_error_and_not_a_bank(
    tmp_path, monkeypatch
):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        other = another_visitor(client)
        finished(other, MEMORY)
        registry = client.app.state.visitor_banks
        before = calls_of(banks)
        response = client.get(BANK, params=OWN)
        unchanged = calls_of(banks) == before
        count = registry.count()
        theirs = bank_of(other)
    answer = response.json()
    assert response.status_code == 200
    assert (answer["available"], answer["scope"], answer["bank_exists"]) == (True, "own", False)
    for empty in ("lessons", "observations", "directives", "operations"):
        assert answer[empty] == [], empty
    assert all(value == 0 for value in answer["counts"].values())
    assert answer["reuse"] == {"runs_examined": 0, "by_document": {}}
    assert answer["bank"] not in {theirs, CURATED}
    assert answer["visitor"]["has_bank"] is False and answer["visitor"]["lessons"] == 0
    assert unchanged, "a visitor without a bank costs Hindsight nothing"
    assert count == 1, "asking for one's own bank does not make one"


def test_an_own_bank_that_will_not_answer_is_an_error_and_never_the_shared_bank(
    tmp_path, monkeypatch
):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        banks[bank_of(client)].failures["list_documents"] = Unavailable("provider-secret-body")
        response = client.get(BANK, params=OWN)
    assert response.status_code == 503 and response.json()["code"] == "unavailable"
    assert "lessons" not in response.json() and "provider-secret-body" not in response.text


# -- the scope is one of two words -------------------------------------------------------------


def test_any_other_scope_is_refused_in_the_stable_shape_before_anything_is_read(
    tmp_path, monkeypatch
):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        before = calls_of(banks)
        for scope in ("everyone", "", "OWN", " own", "own,curated", "owner", "all"):
            refused = client.get(BANK, params={"scope": scope})
            body = refused.json()
            assert refused.status_code == 422, repr(scope)
            assert set(body) == {"detail", "code", "retry_after"}, repr(scope)
            assert body["code"] == "invalid_request" and body["retry_after"] is None
        assert calls_of(banks) == before


def test_without_a_memory_key_the_own_read_says_unavailable_like_the_curated_one(
    tmp_path, monkeypatch
):
    with app_for(tmp_path, monkeypatch, hindsight_api_key="") as client:
        own = client.get(BANK, params=OWN)
        curated = client.get(BANK)
        refused = client.get(BANK, params={"scope": "nope"})
    assert own.status_code == 200 and own.json() == curated.json()
    assert own.json()["available"] is False
    assert refused.status_code == 422, "a wrong scope is wrong whatever the server holds"


# -- reading writes nothing, and is cached for the visitor alone -------------------------------


def test_reading_the_vault_writes_nothing_to_hindsight_or_to_the_registry(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        registry = client.app.state.visitor_banks
        row, count = registry.get(visitor_of(client)), registry.count()
        before = calls_of(banks)
        stranger = another_visitor(client)
        for _ in range(2):
            for reader in (client, stranger):
                assert reader.get(BANK, params=OWN).status_code == 200
                assert reader.get(BANK).status_code == 200
        added = new_calls(banks, before)
        assert registry.get(visitor_of(client)) == row, "a read is not a use: the clock holds"
        assert registry.count() == count, "a visitor who has none is not given one"
    assert added, "the reads reached the stand-in"
    assert set(added) <= READS, f"only reads reached Hindsight: {sorted(set(added))}"


def test_an_own_read_is_cached_for_that_visitor_and_cannot_push_out_the_shared_bank(
    tmp_path, monkeypatch
):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as one:
        finished(one, MEMORY)
        mine, registry = bank_of(one), one.app.state.visitor_banks
        assert one.get(BANK).status_code == 200
        for _ in range(3):
            assert one.get(BANK, params=OWN).status_code == 200
        assert banks[mine].calls.count("get_bank_config") == 1, "three reads, one Hindsight read"
        # More visitors with a bank each than the shared answers have room for.
        for visitor in [another_visitor(one) for _ in range(6)]:
            visitor.get("/api/health")
            registry.claim(visitor_of(visitor), cap=200)
            answer = visitor.get(BANK, params=OWN).json()
            assert answer["bank"] == bank_of(visitor) != mine
        assert one.get(BANK).status_code == 200
        shared_reads = banks[CURATED].calls.count("get_bank_config")
        later = one.get(BANK, params=OWN).json()
    assert shared_reads == 1, "a crowd of own reads did not push the shared answer out"
    assert later["bank"] == mine and banks[mine].calls.count("get_bank_config") == 1


def test_a_lesson_just_stored_is_not_hidden_behind_an_older_answer(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as client:
        finished(client, MEMORY)
        before = ids(client.get(BANK, params=OWN).json())
        finished(client, MEMORY)
        keep(banks, bank_of(client), "stored-by-the-second-run")
        after = ids(client.get(BANK, params=OWN).json())
    assert "stored-by-the-second-run" in after and "stored-by-the-second-run" not in before


# -- how often a lesson was used counts the visitor's own runs only ----------------------------


def test_the_own_reuse_counts_only_runs_that_used_the_visitors_bank(tmp_path, monkeypatch):
    banks = Banks()
    seed_curated(banks)
    with app_for(tmp_path, monkeypatch, banks=banks) as one:
        first = finished(one, MEMORY)
        second = finished(one, MEMORY)
        theirs = finished(another_visitor(one), MEMORY)
        stored = first["retained"][0]
        # A record from before the memory calls were logged, whose lesson list names a document
        # that this visitor's bank also holds: it names no bank, so it is not theirs.
        legacy = Run(
            request=Decision(decision=DECISION, memory=True),
            source="scripted",
            model="scripted",
            status="completed",
            lessons=[{"id": stored}],
        )
        one.app.state.store.save(legacy)
        reuse = one.get(BANK, params=OWN).json()["reuse"]
    listed = {entry["run_id"] for entry in reuse["by_document"][stored]}
    assert second["id"] in listed, "the run that read their lesson is counted"
    assert not listed & {theirs["id"], legacy.id}, "nobody else's run is shown"
    assert reuse["runs_examined"] == 2


# -- the plain words of the Vault ---------------------------------------------------------------


def test_every_failure_class_the_referee_can_prove_has_its_plain_lesson():
    words = json.loads(LESSONS.read_text())
    classes = {spec.failure_class for spec in catalog()}
    assert set(words) == classes, (
        "frontend/src/copy/lessons.json must name exactly the catalog's failure classes; "
        f"missing {sorted(classes - set(words))}, left over {sorted(set(words) - classes)}"
    )
    for failure_class, entry in words.items():
        for field in ("title", "lesson", "life"):
            assert str(entry.get(field, "")).strip(), f"{failure_class} has no plain {field}"
