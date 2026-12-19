"""The rules of public mode, one at a time. Each test is built to fail when its rule is removed."""

import re
import sqlite3
import threading
from pathlib import Path

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from groq_mock import FakeClock

from tailgate.edge import install_error_shape
from tailgate.public import (
    CODE_GUESSES_PER_HOUR,
    DAY,
    HOUR,
    MEMORY_QUERY_LENGTH,
    REAL_RUN_REQUESTS,
    REFUSAL_CODES,
    BodyLimit,
    Client,
    Gate,
    GuessLimiter,
    Ledger,
    QueryBudget,
    Recent,
    Refusal,
    TTLCache,
    access_valid,
    client_ip,
    fingerprint,
    identify,
    normalise_ip,
    normalise_query,
    refusal_body,
    visitor_key,
    waiting,
)

RESERVE = 100


def make_gate(tmp_path, clock, *, remaining=1000, wait=0.0, name="gate", **overrides):
    """A gate with the stated defaults; `remaining` is what the shared request cap has left."""
    options = {
        "real_per_hour": 3,
        "real_per_day": 8,
        "scripted_per_hour": 30,
        "ip_factor": 3,
        "real_running": 2,
        "real_waiting": 4,
        "scripted_queue": 8,
        "reserve": RESERVE,
    }
    options.update(overrides)
    asked: list[int] = []

    def budget(need):
        asked.append(need)
        return remaining, wait

    path = tmp_path / f"{name}.sqlite3"
    ledger = Ledger(lambda: sqlite3.connect(path, timeout=30))
    gate = Gate(ledger=ledger, budget=budget, clock=clock.time, **options)
    gate.asked = asked
    return gate


def visitor(name, ip="203.0.113.7", owner=False):
    return Client(ip=ip, visitor=visitor_key(name), owner=owner)


def refused(gate, client, kind="real", run_ids=("a",)):
    with pytest.raises(Refusal) as raised:
        gate.admit(client, kind, list(run_ids))
    return raised.value


def test_a_visitor_gets_three_real_runs_an_hour_and_is_told_when_the_next_opens(tmp_path):
    clock = FakeClock()
    gate = make_gate(tmp_path, clock)
    me = visitor("me")
    for index in range(3):
        gate.admit(me, "real", [f"run{index}"])
        gate.release("real")
        clock.sleep(600)
    refusal = refused(gate, me)
    assert (refusal.status_code, refusal.code) == (429, "real_hourly_limit")
    # The first run is 1800 s old, so its slot opens in 1800 s: the header and the words say so.
    assert refusal.retry_after == 1800 and refusal.headers == {"Retry-After": "1800"}
    assert "3 real-model runs in the last hour" in refusal.detail
    assert "about 30 minutes" in refusal.detail
    clock.sleep(1801)
    gate.admit(me, "real", ["later"])


def test_eight_real_runs_a_day_is_the_most_even_when_every_hour_is_within_its_limit(tmp_path):
    clock = FakeClock()
    gate = make_gate(tmp_path, clock)
    me = visitor("me")
    for index in range(8):
        gate.admit(me, "real", [f"run{index}"])
        gate.release("real")
        clock.sleep(1500)  # two runs per 3000 s: never more than three in an hour
    refusal = refused(gate, me)
    assert (refusal.status_code, refusal.code) == (429, "real_daily_limit")
    assert "24 hours" in refusal.detail and refusal.retry_after == DAY - 8 * 1500


def test_clearing_cookies_does_not_beat_the_limit_of_the_address(tmp_path):
    gate = make_gate(tmp_path, FakeClock())
    for index in range(9):  # three times the per-visitor limit, every run a brand-new visitor
        gate.admit(visitor(f"fresh{index}", ip="198.51.100.1"), "real", [f"r{index}"])
        gate.release("real")
    refusal = refused(gate, visitor("one-more", ip="198.51.100.1"))
    assert refusal.code == "real_hourly_limit" and "This network has" in refusal.detail
    # Another address is unaffected: the limit is per address, not global.
    gate.admit(visitor("other", ip="198.51.100.2"), "real", ["elsewhere"])


def test_visitors_behind_one_address_each_keep_their_own_three_an_hour(tmp_path):
    gate = make_gate(tmp_path, FakeClock())
    first, second = visitor("a", ip="198.51.100.1"), visitor("b", ip="198.51.100.1")
    for index in range(3):
        gate.admit(first, "real", [f"a{index}"])
        gate.release("real")
    assert refused(gate, first).code == "real_hourly_limit"
    gate.admit(second, "real", ["b0"])


def test_scripted_runs_have_their_own_hourly_limit(tmp_path):
    gate = make_gate(tmp_path, FakeClock(), ip_factor=100)
    me = visitor("me")
    for index in range(30):
        gate.admit(me, "scripted", [f"s{index}"])
        gate.release("scripted")
    refusal = refused(gate, me, "scripted")
    assert (refusal.status_code, refusal.code) == (429, "scripted_hourly_limit")
    assert "scripted runs in the last hour" in refusal.detail
    # Scripted runs never counted against the real-model allowance.
    gate.admit(me, "real", ["real"])


def test_the_owners_code_lifts_the_per_client_limits(tmp_path):
    gate = make_gate(tmp_path, FakeClock())
    owner = visitor("owner", owner=True)
    for index in range(20):
        gate.admit(owner, "real", [f"r{index}"])
        gate.release("real")


def test_the_shared_request_cap_refuses_a_visitor_who_would_dip_into_the_reserve(tmp_path):
    need = REAL_RUN_REQUESTS + RESERVE
    gate = make_gate(tmp_path, FakeClock(), remaining=need - 1, wait=5400)
    refusal = refused(gate, visitor("me"))
    assert (refusal.status_code, refusal.code) == (503, "real_budget_used")
    assert refusal.retry_after == 5400 and "about 2 hours" in refusal.detail
    assert "recording of a real run" in refusal.detail
    assert gate.asked == [need], "a visitor needs a run's requests and the owner's reserve left"
    make_gate(tmp_path, FakeClock(), remaining=need, name="enough").admit(
        visitor("me"), "real", ["a"]
    )


def test_the_owner_may_spend_the_reserve_but_never_a_cap_that_is_used_up(tmp_path):
    make_gate(tmp_path, FakeClock(), remaining=1, name="reserve").admit(
        visitor("owner", owner=True), "real", ["a"]
    )
    empty = make_gate(tmp_path, FakeClock(), remaining=0, name="empty")
    assert refused(empty, visitor("owner", owner=True)).code == "real_budget_used"


def test_the_queue_holds_two_running_and_four_waiting_then_says_busy(tmp_path):
    gate = make_gate(tmp_path, FakeClock(), real_per_hour=100, real_per_day=100)
    for index in range(6):
        gate.admit(visitor(f"v{index}"), "real", [f"r{index}"])
    refusal = refused(gate, visitor("late"))
    assert (refusal.status_code, refusal.code, refusal.retry_after) == (503, "busy", 30)
    assert "scripted agents" in refusal.detail
    gate.release("real")
    gate.admit(visitor("late"), "real", ["r7"])


def test_the_scripted_queue_has_its_own_bound(tmp_path):
    gate = make_gate(tmp_path, FakeClock(), scripted_queue=2, ip_factor=100)
    for index in range(2):
        gate.admit(visitor(f"v{index}"), "scripted", [f"s{index}"])
    refusal = refused(gate, visitor("late"), "scripted")
    assert (refusal.status_code, refusal.code) == (503, "busy")
    gate.admit(visitor("real"), "real", ["r"])


def test_a_refused_request_costs_nothing(tmp_path):
    gate = make_gate(tmp_path, FakeClock(), remaining=0)
    me = visitor("me")
    for _ in range(5):
        assert refused(gate, me).code == "real_budget_used"
    assert gate.in_flight == {"real": 0, "scripted": 0}
    assert gate.ledger.times("real", "visitor", me.visitor, 0) == []


def test_a_pair_of_runs_is_admitted_together_or_not_at_all(tmp_path):
    gate = make_gate(tmp_path, FakeClock())
    me = visitor("me")
    gate.admit(me, "real", ["one", "two"])
    assert gate.in_flight["real"] == 2
    assert refused(gate, me, run_ids=("three", "four")).code == "real_hourly_limit"
    # Neither of the second pair was recorded, and the one run that still fits is allowed.
    assert gate.in_flight["real"] == 2
    assert len(gate.ledger.times("real", "visitor", me.visitor, 0)) == 2
    gate.admit(me, "real", ["three"])


def test_a_resumed_run_queues_but_is_not_counted_again(tmp_path):
    gate = make_gate(tmp_path, FakeClock(), real_per_hour=1, real_per_day=1)
    me = visitor("me")
    gate.admit(me, "real", ["a"])
    gate.release("real")
    gate.take_slot(me, "real")
    assert gate.in_flight["real"] == 1
    assert len(gate.ledger.times("real", "visitor", me.visitor, 0)) == 1


def test_a_resumed_real_run_needs_the_shared_budget_like_a_new_one_except_for_the_owner(tmp_path):
    gate = make_gate(tmp_path, FakeClock(), remaining=RESERVE + REAL_RUN_REQUESTS - 1)
    with pytest.raises(Refusal) as raised:
        gate.take_slot(visitor("me"), "real")
    assert (raised.value.status_code, raised.value.code) == (503, "real_budget_used")
    assert gate.in_flight["real"] == 0, "a refused resume holds no place in the queue"
    gate.take_slot(visitor("boss", owner=True), "real")
    gate.take_slot(visitor("me"), "scripted")
    assert gate.in_flight == {"real": 1, "scripted": 1}


def guesser(clock, **options):
    return GuessLimiter(clock=clock.time, **options)


def test_ten_wrong_access_codes_an_hour_then_even_the_right_one_is_refused_unread():
    clock = FakeClock()
    guesses = guesser(clock)
    compared: list[str] = []

    def check(code):
        def valid():
            compared.append(code)
            return code == "right"

        return valid

    for index in range(CODE_GUESSES_PER_HOUR):
        assert guesses.present("203.0.113.9", check(f"wrong{index}")) == (False, 0.0)
    assert guesses.present("203.0.113.9", check("right")) == (False, 3600.0)
    assert guesses.present("203.0.113.9", check("wrong")) == (False, 3600.0)
    assert len(compared) == CODE_GUESSES_PER_HOUR, "an address out of guesses is never compared"
    clock.sleep(1200)
    assert guesses.present("203.0.113.9", check("right")) == (False, 2400.0)
    assert guesses.present("203.0.113.10", check("right")) == (True, 0.0), "per address"
    clock.sleep(2401)
    assert guesses.present("203.0.113.9", check("right")) == (True, 0.0)


def test_a_right_code_is_accepted_within_the_budget_and_is_not_a_guess():
    guesses = guesser(FakeClock())
    for _ in range(3 * CODE_GUESSES_PER_HOUR):
        assert guesses.present("203.0.113.9", lambda: True) == (True, 0.0)
    assert guesses.recent.table == {}, "only wrong codes are remembered"


def test_a_flood_of_guesses_cannot_grow_the_table_past_its_bound():
    clock = FakeClock()
    guesses = guesser(clock, max_addresses=50)
    for number in range(5000):
        guesses.present(f"10.{number // 250}.{number % 250}.1", lambda: False)
    assert len(guesses.recent.table) <= 50
    assert all(len(live) <= CODE_GUESSES_PER_HOUR for live in guesses.recent.table.values())
    clock.sleep(HOUR + 1)
    guesses.present("192.0.2.1", lambda: False)
    assert list(guesses.recent.table) == ["192.0.2.1"], "expired guesses are dropped"


def test_the_oldest_keys_leave_a_full_table_first_and_expired_entries_leave_as_they_are_met():
    recent = Recent(60, 3)
    for second, key in enumerate("abcd"):
        recent.add(key, "x", float(second))
    assert list(recent.table) == ["b", "c", "d"]
    assert recent.live("b", 61.5) == {} and "b" not in recent.table
    assert recent.live("c", 61.5) == {"x": 2.0}
    assert recent.live("never-seen", 0.0) == {} and "never-seen" not in recent.table


def test_the_default_search_is_free_and_other_searches_are_counted_per_visitor_and_network():
    clock = FakeClock()
    budget = QueryBudget(2, 3, clock=clock.time)
    me = visitor("me", ip="198.51.100.1")
    assert budget.spend(me, "one") is None and budget.spend(me, "two") is None
    assert budget.spend(me, "one") is None, "a search already made this hour is free"
    refusal = budget.spend(me, "three")
    assert (refusal.status_code, refusal.code) == (429, "memory_query_limit")
    assert refusal.retry_after == HOUR and refusal.headers == {"Retry-After": "3600"}
    assert "tried 2 different memory searches" in refusal.detail
    assert "about 60 minutes" in refusal.detail
    clock.sleep(HOUR + 1)
    assert budget.spend(me, "three") is None, "an hour later the slots are free again"
    # Clearing cookies does not help: the network has three times the visitor's number.
    for index in range(6):
        fresh = visitor(f"fresh{index}", ip="198.51.100.2")
        assert budget.spend(fresh, f"q{index}") is None
    refusal = budget.spend(visitor("one-more", ip="198.51.100.2"), "q6")
    assert refusal.code == "memory_query_limit" and refusal.detail.startswith("This network has")
    assert budget.spend(visitor("elsewhere", ip="198.51.100.3"), "q6") is None


def test_the_search_budget_remembers_a_bounded_number_of_clients():
    budget = QueryBudget(1, 1, max_clients=20, clock=FakeClock().time)
    for number in range(2000):
        budget.spend(visitor(f"v{number}", ip=f"10.0.{number // 250}.{number % 250}"), "q")
    assert len(budget.recent.table) <= 20


@pytest.mark.parametrize(
    "text,expected",
    [
        ("  Verified   FAILURES,\tand lessons \n", "verified failures, and lessons"),
        ("ＦＵＬＬ width", "full width"),
        ("x" * MEMORY_QUERY_LENGTH, "x" * MEMORY_QUERY_LENGTH),
        ("x" * (MEMORY_QUERY_LENGTH + 1), None),
        ("", None),
        (" \t\n ", None),
        ("bell\x07", None),
        ("zero\u200bwidth", None),
        ("lone \ud800 surrogate", None),
        ("private \ue000 use", None),
    ],
)
def test_a_memory_search_is_one_plain_printable_key(text, expected):
    assert normalise_query(text) == expected


def test_the_cache_is_bounded_and_forgets_what_nobody_asks_for_again():
    clock = FakeClock()
    cache = TTLCache(60, max_entries=5, clock=clock.time)
    for number in range(500):
        assert cache.get(("q", number), lambda number=number: number) == number
    assert len(cache.entries) == 5 and cache.flights == {}, "no entry and no lock is left over"
    assert list(cache.entries) == [("q", number) for number in range(495, 500)]
    cache.get(("q", 495), lambda: "recomputed")
    cache.get(("new", 0), lambda: "new")
    assert ("q", 495) in cache.entries and ("q", 496) not in cache.entries, "least recently used"
    clock.sleep(61)
    cache.get(("late", 0), lambda: "late")
    assert list(cache.entries) == [("late", 0)], "expired answers are purged when the cache is used"


def test_a_failing_computation_leaves_no_lock_behind():
    cache = TTLCache(60)

    def fails():
        raise RuntimeError("down")

    with pytest.raises(RuntimeError):
        cache.get("k", fails)
    assert cache.flights == {} and cache.entries == {}


def test_the_usage_report_says_what_is_left_and_when_the_next_slot_opens(tmp_path):
    clock = FakeClock()
    gate = make_gate(tmp_path, clock)
    me = visitor("me")
    gate.admit(me, "real", ["a"])
    clock.sleep(600)
    assert gate.usage(me)["real"] == {
        "hour_left": 2,
        "hour_next": None,
        "day_left": 7,
        "day_next": None,
    }
    for name in ("b", "c"):
        gate.admit(me, "real", [name])
    assert gate.usage(me)["real"]["hour_left"] == 0
    assert gate.usage(me)["real"]["hour_next"] == HOUR - 600


def test_waiting_is_worded_for_a_person():
    assert [waiting(seconds) for seconds in (5, 600, 3700, 7200)] == [
        "about 5 seconds",
        "about 10 minutes",
        "about 62 minutes",
        "about 2 hours",
    ]


def test_every_refusal_is_the_same_json_with_its_retry_header():
    refusal = Refusal(429, "real_hourly_limit", "Slow down.", 12.2)
    assert refusal_body(429, refusal.detail, refusal.code, refusal.retry_after) == {
        "detail": "Slow down.",
        "code": "real_hourly_limit",
        "retry_after": 13,
    }
    assert refusal.headers == {"Retry-After": "13"}
    assert refusal_body(404, "Run not found") == {
        "detail": "Run not found",
        "code": "not_found",
        "retry_after": None,
    }


def test_a_refusal_can_only_carry_a_registered_code_with_its_status():
    with pytest.raises(ValueError, match="not a registered refusal code"):
        Refusal(429, "made_up_code", "x")
    with pytest.raises(ValueError, match="not a registered refusal code"):
        Refusal(503, "real_hourly_limit", "a registered code, but another status")


def test_every_code_the_source_raises_is_registered_so_the_interface_has_words_for_it(tmp_path):
    source = "\n".join(
        (Path("tailgate") / name).read_text() for name in ("api.py", "public.py", "edge.py")
    )
    raised = re.findall(r"Refusal\(\s*(\d+),\s*\"([a-z_]+)\"", source)
    assert len(raised) >= 10, "the scan found the refusals"
    for status, code in raised:
        assert REFUSAL_CODES.get(code) == int(status), code
    gate = make_gate(tmp_path, FakeClock())
    assert {rule.code for rule in gate.rules} <= set(REFUSAL_CODES)


def request_from(peer, headers=None, cookies=None):
    raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    if cookies:
        raw.append((b"cookie", "; ".join(f"{k}={v}" for k, v in cookies.items()).encode()))
    scope = {"type": "http", "headers": raw, "client": (peer, 5000), "method": "GET", "path": "/"}
    return Request(scope)


def test_the_forwarded_address_is_believed_only_from_the_local_proxy():
    behind_nginx = request_from("127.0.0.1", {"X-Forwarded-For": "198.51.100.4"})
    assert client_ip(behind_nginx) == "198.51.100.4"
    # A spoofed header from anyone else is ignored, whatever it says.
    spoofed = request_from("203.0.113.50", {"X-Forwarded-For": "198.51.100.4"})
    assert client_ip(spoofed) == "203.0.113.50"
    # nginx overwrites the header; if a client's own value survived, only the last one counts.
    chained = request_from("127.0.0.1", {"X-Forwarded-For": "6.6.6.6, 198.51.100.4"})
    assert client_ip(chained) == "198.51.100.4"
    junk = request_from("127.0.0.1", {"X-Forwarded-For": "not-an-address"})
    assert client_ip(junk) == "127.0.0.1"
    nobody = Request({"type": "http", "headers": [], "client": None, "method": "GET", "path": "/"})
    assert client_ip(nobody) == "unknown"


def test_an_ipv6_user_is_one_client_for_the_whole_64():
    assert normalise_ip("2001:db8:1:2:aaaa:bbbb:cccc:dddd") == normalise_ip("2001:db8:1:2::1")
    assert normalise_ip("2001:db8:1:2::1") != normalise_ip("2001:db8:1:3::1")
    assert normalise_ip("::ffff:198.51.100.4") == "198.51.100.4" and normalise_ip("x") is None


def test_a_visitor_cookie_is_kept_or_replaced_and_never_stored_raw():
    guesses = GuessLimiter()
    cookie = "A" * 32
    known = identify(request_from("203.0.113.5", cookies={"tg_visitor": cookie}), "", guesses)
    assert known.new_cookie == "" and known.visitor == visitor_key(cookie) and not known.locked_for
    assert cookie not in known.visitor
    for bad in ("short", "has spaces in it......................", "<script>" * 5):
        fresh = identify(request_from("203.0.113.5", cookies={"tg_visitor": bad}), "", guesses)
        assert fresh.new_cookie and fresh.new_cookie != bad
    created = identify(request_from("203.0.113.5"), "", guesses)
    assert len(created.new_cookie) >= 22 and created.visitor == visitor_key(created.new_cookie)


def test_the_access_code_is_compared_exactly_and_nothing_matches_when_none_is_set():
    assert access_valid("s3cret", "s3cret")
    assert not access_valid("s3cret", "s3cre") and not access_valid("s3cret", "")
    assert not access_valid("", "") and not access_valid("", "anything")
    guesses = GuessLimiter()
    owner = identify(request_from("1.1.1.1", {"X-Tailgate-Access": "s3cret"}), "s3cret", guesses)
    assert owner.owner and not owner.locked_for
    guess = identify(request_from("1.1.1.1", {"X-Tailgate-Access": "nope"}), "s3cret", guesses)
    assert not guess.owner and not guess.locked_for and len(guesses.recent.table["1.1.1.1"]) == 1
    # Presenting no code is not guessing.
    identify(request_from("1.1.1.1"), "s3cret", guesses)
    assert len(guesses.recent.table["1.1.1.1"]) == 1


def test_an_address_out_of_guesses_is_locked_out_before_its_code_is_compared():
    guesses = GuessLimiter()
    for _ in range(CODE_GUESSES_PER_HOUR):
        identify(request_from("1.1.1.1", {"X-Tailgate-Access": "nope"}), "s3cret", guesses)
    right = identify(request_from("1.1.1.1", {"X-Tailgate-Access": "s3cret"}), "s3cret", guesses)
    assert not right.owner and right.locked_for > 0, "the right code is refused once out of budget"
    other = identify(request_from("1.1.1.2", {"X-Tailgate-Access": "s3cret"}), "s3cret", guesses)
    assert other.owner and not other.locked_for
    plain = identify(request_from("1.1.1.1"), "s3cret", guesses)
    assert not plain.owner and not plain.locked_for, "a visitor with no code header is unaffected"


def test_a_client_is_logged_only_as_a_salted_hash():
    one = fingerprint("salt-a", "203.0.113.5")
    assert one == fingerprint("salt-a", "203.0.113.5") and "203.0.113.5" not in one
    assert one != fingerprint("salt-b", "203.0.113.5") and len(one) == 12


def test_the_cache_reuses_an_answer_for_its_lifetime_and_never_keeps_a_failure():
    clock = FakeClock()
    cache = TTLCache(60, clock=clock.time)
    calls: list[int] = []

    def compute():
        calls.append(1)
        return {"n": len(calls)}

    assert cache.get("k", compute) == cache.get("k", compute) == {"n": 1}
    clock.sleep(61)
    assert cache.get("k", compute) == {"n": 2}

    def fails():
        raise RuntimeError("down")

    for _ in range(2):
        with pytest.raises(RuntimeError):
            cache.get("bad", fails)
    assert cache.get("bad", compute) == {"n": 3}
    assert TTLCache(0).get("k", compute) == {"n": 4}, "no lifetime, no cache"


def test_a_crowd_asking_for_the_same_slow_thing_costs_one_call():
    cache = TTLCache(60)
    started, release = threading.Event(), threading.Event()
    calls: list[int] = []

    def slow():
        calls.append(1)
        started.set()
        release.wait(5)
        return "answer"

    results: list[str] = []
    threads = [
        threading.Thread(target=lambda: results.append(cache.get("k", slow))) for _ in range(8)
    ]
    for thread in threads:
        thread.start()
    assert started.wait(5)
    release.set()
    for thread in threads:
        thread.join(5)
    assert results == ["answer"] * 8 and len(calls) == 1


def body_app(limit):
    app = FastAPI()
    install_error_shape(app)

    @app.post("/echo")
    async def echo(request: Request):
        return {"bytes": len(await request.body())}

    @app.get("/ping")
    async def ping():
        return {"ok": True}

    app.add_middleware(BodyLimit, limit=limit)
    return TestClient(app)


def test_a_body_over_the_limit_is_refused_with_the_stable_json_before_it_is_read():
    client = body_app(1024)
    refused_big = client.post("/echo", content=b"x" * 2048)
    assert refused_big.status_code == 413
    assert refused_big.json() == {
        "detail": "That request is larger than 1 KB. Shorten the text.",
        "code": "body_too_large",
        "retry_after": None,
    }
    assert client.post("/echo", content=b"x" * 1024).json() == {"bytes": 1024}


def test_a_body_streamed_without_a_length_is_cut_off_at_the_limit():
    client = body_app(1024)

    def chunks():
        for _ in range(8):
            yield b"x" * 512

    cut = client.post("/echo", content=chunks())
    assert cut.status_code == 413 and cut.json()["code"] == "body_too_large"
    assert client.post("/echo", content=iter([b"x" * 512, b"y" * 512])).json() == {"bytes": 1024}


def test_a_read_is_never_refused_for_its_body():
    assert body_app(10).get("/ping", headers={"content-length": "0"}).json() == {"ok": True}


def test_a_declared_length_over_the_limit_is_refused_even_if_the_app_never_reads_the_body():
    app = FastAPI()
    install_error_shape(app)

    @app.post("/ignores-its-body")
    async def ignores():
        return {"ok": True}

    app.add_middleware(BodyLimit, limit=1024)
    client = TestClient(app)
    assert client.post("/ignores-its-body", content=b"x" * 2048).status_code == 413
    assert client.post("/ignores-its-body", content=b"x" * 100).json() == {"ok": True}
