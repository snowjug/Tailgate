"""Forgetting a visitor deletes what is theirs and nothing else, and is safe to repeat."""

import sqlite3
from pathlib import Path

import pytest
from fastapi import HTTPException

from tailgate.agents.analyst import Outcome
from tailgate.cases.intake import view_of
from tailgate.cases.keywords import keyword_analysis
from tailgate.cases.store import AnalysisStore, StoredAnalysis
from tailgate.cases.text import clean
from tailgate.forget import ForgetLimiter, forget_visitor
from tailgate.memory.visitors import VisitorBanks
from tailgate.models import Decision, Run
from tailgate.public import Client, Ledger
from tailgate.store import Store


class FakeBank:
    """A stand-in for one Hindsight bank: it records the deletes made through it."""

    deleted: list[str] = []
    failing: dict[str, int | None] = {}

    def __init__(self, bank: str) -> None:
        self.bank = bank
        self.closed = False

    def delete_bank(self) -> None:
        if self.bank in self.failing:
            error = RuntimeError("the memory service did not answer")
            error.status = self.failing[self.bank]  # type: ignore[attr-defined]
            raise error
        self.deleted.append(self.bank)

    def close(self) -> None:
        self.closed = True


@pytest.fixture(autouse=True)
def clean_fake():
    FakeBank.deleted = []
    FakeBank.failing = {}


@pytest.fixture
def world(tmp_path: Path):
    path = tmp_path / "tailgate.db"

    def connect() -> sqlite3.Connection:
        return sqlite3.connect(path, timeout=30)

    store = Store(tmp_path / "runs.db")
    ledger = Ledger(connect)
    banks = VisitorBanks(connect)
    analyses = AnalysisStore(connect)
    return store, ledger, banks, analyses


def client(visitor: str, ip: str = "10.0.0.1") -> Client:
    return Client(ip=ip, visitor=visitor, owner=False)


def start_run(world, visitor: str, status: str = "completed") -> str:
    store, ledger, *_ = world
    run = Run(
        request=Decision(decision="Protect checkout when demand spikes."),
        source="scripted",
        model="scripted",
        status=status,  # type: ignore[arg-type]
    )
    store.save(run)
    ledger.record("scripted", client(visitor), run.id, 1_000.0)
    return run.id


def give_bank(world, visitor: str) -> str:
    _, _, banks, _ = world
    name, _ = banks.claim(visitor, 10)
    assert name is not None
    return name


def forget(world, visitor: str):
    store, ledger, banks, analyses = world
    return forget_visitor(
        visitor,
        banks=banks,
        open_bank=lambda bank: FakeBank(bank),  # type: ignore[arg-type,return-value]
        store=store,
        ledger=ledger,
        analyses=analyses,
    )


def keep_analysis(world, visitor: str, analysis_id: str) -> None:
    _, _, _, analyses = world
    text = clean("A sudden surge of 20,000 customers at peak causes timeouts at checkout.")
    outcome = Outcome(keyword_analysis(text), "scripted", "scripted")
    view = view_of(
        outcome,
        analysis_id=analysis_id,
        expires_at=analyses.expiry(),
        provider="scripted",
        requests=0,
    )
    analyses.save(visitor, StoredAnalysis(view=view, text=text), analyses.expiry())


def test_deletes_the_notebook_the_runs_and_the_readings_of_that_visitor(world):
    store, _, banks, analyses = world
    mine = give_bank(world, "mine")
    run_ids = [start_run(world, "mine"), start_run(world, "mine")]
    keep_analysis(world, "mine", "a" * 32)
    result = forget(world, "mine")
    assert result.body() == {"notebook": "deleted", "runs": 2, "analyses": 1}
    assert FakeBank.deleted == [mine]
    assert banks.get("mine") is None
    assert all(store.get(run_id) is None for run_id in run_ids)
    assert analyses.get("a" * 32, "mine") is None


def test_never_touches_another_visitor_or_the_curated_bank(world):
    store, ledger, banks, analyses = world
    give_bank(world, "mine")
    theirs = give_bank(world, "theirs")
    their_run = start_run(world, "theirs")
    keep_analysis(world, "theirs", "b" * 32)
    start_run(world, "mine")
    forget(world, "mine")
    # Only the one bank was deleted; the other visitor's bank, run and reading are all still there.
    assert FakeBank.deleted != [theirs]
    assert theirs not in FakeBank.deleted
    assert banks.get("theirs") is not None
    assert store.get(their_run) is not None
    assert analyses.get("b" * 32, "theirs") is not None
    assert ledger.owner_of(their_run) == "theirs"
    # The curated bank is not a visitor's bank: it is never named to the memory service.
    assert all(name.startswith("tg-visit-") for name in FakeBank.deleted)


def test_repeating_it_finds_nothing_and_says_so(world):
    give_bank(world, "mine")
    start_run(world, "mine")
    first = forget(world, "mine")
    again = forget(world, "mine")
    assert first.notebook == "deleted" and first.runs == 1
    assert again.body() == {"notebook": "none", "runs": 0, "analyses": 0}
    assert len(FakeBank.deleted) == 1


def test_an_unknown_or_expired_cookie_has_nothing_to_forget_and_costs_others_nothing(world):
    give_bank(world, "someone-else")
    other_run = start_run(world, "someone-else")
    result = forget(world, "a-cookie-this-server-never-saw")
    assert result.body() == {"notebook": "none", "runs": 0, "analyses": 0}
    assert FakeBank.deleted == []
    store, *_ = world
    assert store.get(other_run) is not None


def test_a_notebook_that_cannot_be_deleted_stays_registered_to_try_again(world):
    _, _, banks, _ = world
    name = give_bank(world, "mine")
    FakeBank.failing[name] = 503
    result = forget(world, "mine")
    assert result.notebook == "failed"
    assert banks.get("mine") is not None
    FakeBank.failing.clear()
    assert forget(world, "mine").notebook == "deleted"
    assert banks.get("mine") is None


def test_a_notebook_that_is_already_gone_counts_as_deleted(world):
    _, _, banks, _ = world
    name = give_bank(world, "mine")
    FakeBank.failing[name] = 404
    assert forget(world, "mine").notebook == "deleted"
    assert banks.get("mine") is None


def test_waits_for_a_run_that_is_still_going_and_deletes_nothing_until_then(world):
    store, *_ = world
    give_bank(world, "mine")
    done = start_run(world, "mine")
    going = start_run(world, "mine", status="running")
    with pytest.raises(HTTPException) as refused:
        forget(world, "mine")
    assert refused.value.status_code == 409
    assert refused.value.detail.startswith("One of your runs is still going")
    assert store.get(done) is not None and store.get(going) is not None
    assert FakeBank.deleted == []


def test_keeps_the_counters_that_hold_the_limits_but_cuts_their_link_to_the_runs(world):
    _, ledger, *_ = world
    run_id = start_run(world, "mine")
    forget(world, "mine")
    assert ledger.owner_of(run_id) is None
    # The visitor still has started one run in that hour: the limit counts it.
    assert len(ledger.times("scripted", "visitor", "mine", 0.0)) == 1


def test_a_newer_notebook_claimed_during_the_slow_delete_stays_registered(world):
    _, _, banks, _ = world
    first = give_bank(world, "mine")
    claimed: list[str | None] = []

    class Racing(FakeBank):
        def delete_bank(self) -> None:
            # Another forget finished while this one waited, and a run then claimed a new bank.
            banks.forget("mine")
            claimed.append(banks.claim("mine", 10)[0])
            super().delete_bank()

    store, ledger, _, analyses = world
    result = forget_visitor(
        "mine",
        banks=banks,
        open_bank=lambda bank: Racing(bank),  # type: ignore[arg-type,return-value]
        store=store,
        ledger=ledger,
        analyses=analyses,
    )
    assert result.notebook == "deleted" and FakeBank.deleted == [first]
    assert claimed and claimed[0] != first
    assert banks.get("mine") is not None and banks.get("mine").bank == claimed[0]  # type: ignore[union-attr]
    assert banks.count() == 1, "the new bank is registered, so it is counted and swept"


def test_a_run_that_started_meanwhile_keeps_its_record_and_its_link_so_asking_again_deletes_it(
    world,
):
    store, ledger, *_ = world
    done = start_run(world, "mine")
    late = start_run(world, "mine", status="running")
    deleted = store.delete_runs([done, late])
    ledger.unlink_runs("mine", deleted)
    assert deleted == [done] and store.get(done) is None
    assert store.get(late) is not None, "a run that is going is never deleted under its feet"
    assert ledger.runs_of("mine") == [late] and ledger.owner_of(late) == "mine"
    assert store.transition(late, "running", "completed")
    again = forget(world, "mine")
    assert again.runs == 1 and store.get(late) is None


def test_a_notebook_that_cannot_even_be_opened_is_failed_and_the_rest_is_still_deleted(world):
    store, ledger, banks, analyses = world
    give_bank(world, "mine")
    run_id = start_run(world, "mine")
    keep_analysis(world, "mine", "c" * 32)

    def no_key(bank: str) -> FakeBank:
        raise ValueError("HINDSIGHT_API_KEY is required for Memory ON")

    result = forget_visitor(
        "mine",
        banks=banks,
        open_bank=no_key,  # type: ignore[arg-type]
        store=store,
        ledger=ledger,
        analyses=analyses,
    )
    assert result.body() == {"notebook": "failed", "runs": 1, "analyses": 1}
    assert store.get(run_id) is None and banks.get("mine") is not None


def test_asks_for_a_turn_only_when_there_is_a_notebook_and_before_anything_is_deleted(world):
    store, ledger, banks, analyses = world
    asked: list[str] = []

    def admit() -> None:
        asked.append("asked")
        raise HTTPException(429, "no more today")

    def attempt(visitor: str):
        return forget_visitor(
            visitor,
            banks=banks,
            open_bank=lambda bank: FakeBank(bank),  # type: ignore[arg-type,return-value]
            store=store,
            ledger=ledger,
            analyses=analyses,
            admit=admit,
        )

    no_notebook = start_run(world, "nobody")
    assert attempt("nobody").runs == 1 and asked == [], "nothing to delete at the service: free"
    assert store.get(no_notebook) is None

    give_bank(world, "mine")
    run_id = start_run(world, "mine")
    with pytest.raises(HTTPException) as refused:
        attempt("mine")
    assert refused.value.status_code == 429 and asked == ["asked"]
    assert store.get(run_id) is not None and banks.get("mine") is not None
    assert FakeBank.deleted == [], "a refusal comes before anything is deleted"


def test_a_visitor_with_many_runs_is_searched_by_index_and_checked_in_every_chunk(world):
    store, ledger, *_ = world
    with ledger.connect() as db:
        plan = " ".join(
            row[3]
            for row in db.execute(
                "EXPLAIN QUERY PLAN SELECT DISTINCT run_id FROM admissions "
                "WHERE visitor = ? AND run_id IS NOT NULL",
                ("mine",),
            )
        )
    assert "admissions_visitor" in plan, plan
    ids = [f"{number:032x}" for number in range(1_002)]
    last = ids.pop()
    with store.connect() as db:
        db.executemany(
            "INSERT INTO runs(id, record) VALUES (?, ?)",
            [(run_id, '{"status": "completed"}') for run_id in ids]
            + [(last, '{"status": "running"}')],
        )
    assert store.any_active([*ids, last]), "the running run is in the last of three chunks"
    assert not store.any_active(ids)
    deleted = store.delete_runs([*ids, last])
    assert sorted(deleted) == sorted(ids), "all but the one that is going, in every chunk"


class TestLimiter:
    def test_allows_a_few_an_hour_and_says_when_to_come_back(self):
        now = [0.0]
        limiter = ForgetLimiter(per_visitor=3, per_address=10, clock=lambda: now[0])
        me = client("mine")
        assert [limiter.spend(me) for _ in range(3)] == [0.0, 0.0, 0.0]
        wait = limiter.spend(me)
        assert 3_000 < wait <= 3_600
        now[0] = 3_601.0
        assert limiter.spend(me) == 0.0

    def test_another_visitor_is_not_held_back_by_this_one(self):
        limiter = ForgetLimiter(per_visitor=1, per_address=10, clock=lambda: 0.0)
        assert limiter.spend(client("a", "10.0.0.1")) == 0.0
        assert limiter.spend(client("a", "10.0.0.1")) > 0
        assert limiter.spend(client("b", "10.0.0.2")) == 0.0

    def test_an_address_is_limited_however_many_cookies_it_makes(self):
        limiter = ForgetLimiter(per_visitor=3, per_address=2, clock=lambda: 0.0)
        assert limiter.spend(client("a", "10.0.0.9")) == 0.0
        assert limiter.spend(client("b", "10.0.0.9")) == 0.0
        assert limiter.spend(client("c", "10.0.0.9")) > 0
