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
    REAL_RUN_REQUESTS,
    REFUSAL_CODES,
    BodyLimit,
    Client,
    Gate,
    Ledger,
    Refusal,
    TTLCache,
    access_valid,
    client_ip,
    fingerprint,
    identify,
    normalise_ip,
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
    gate.take_slot("real")
    assert gate.in_flight["real"] == 1
    assert len(gate.ledger.times("real", "visitor", me.visitor, 0)) == 1


def test_wrong_access_codes_are_counted_and_the_guesser_is_stopped(tmp_path):
    gate = make_gate(tmp_path, FakeClock())
    for _ in range(CODE_GUESSES_PER_HOUR):
        gate.guess("203.0.113.9")
    with pytest.raises(Refusal) as raised:
        gate.guess("203.0.113.9")
    assert (raised.value.status_code, raised.value.code) == (429, "too_many_attempts")
    gate.guess("203.0.113.10")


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
    cookie = "A" * 32
    known, wrong_code = identify(request_from("203.0.113.5", cookies={"tg_visitor": cookie}), "")
    assert known.new_cookie == "" and known.visitor == visitor_key(cookie) and not wrong_code
    assert cookie not in known.visitor
    for bad in ("short", "has spaces in it......................", "<script>" * 5):
        fresh, _ = identify(request_from("203.0.113.5", cookies={"tg_visitor": bad}), "")
        assert fresh.new_cookie and fresh.new_cookie != bad
    created, _ = identify(request_from("203.0.113.5"), "")
    assert len(created.new_cookie) >= 22 and created.visitor == visitor_key(created.new_cookie)


def test_the_access_code_is_compared_exactly_and_nothing_matches_when_none_is_set():
    assert access_valid("s3cret", "s3cret")
    assert not access_valid("s3cret", "s3cre") and not access_valid("s3cret", "")
    assert not access_valid("", "") and not access_valid("", "anything")
    owner, wrong = identify(request_from("1.1.1.1", {"X-Tailgate-Access": "s3cret"}), "s3cret")
    assert owner.owner and not wrong
    guess, wrong = identify(request_from("1.1.1.1", {"X-Tailgate-Access": "nope"}), "s3cret")
    assert not guess.owner and wrong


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
