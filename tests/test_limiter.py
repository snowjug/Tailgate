"""The Gemini request limiter: rolling minute and day windows, shared state, an honest ledger."""

import json
import multiprocessing
import os
import threading
import time
from pathlib import Path

import pytest
from groq_mock import FakeClock

from tailgate.llm.base import QuotaExhausted
from tailgate.llm.limiter import DAY_SECONDS, UNUSABLE_SECONDS, RequestLimiter


def make(clock, **options):
    return RequestLimiter(clock=clock.time, sleep=clock.sleep, **options)


def test_the_per_minute_limit_waits_for_the_oldest_request_to_leave_the_window():
    clock = FakeClock()
    limiter = make(clock, rpm=3, daily_cap=100)
    for _ in range(3):
        limiter.acquire(1)
    assert clock.sleeps == []
    limiter.acquire(1)
    assert clock.sleeps == [60.0], "the 4th request waits for the 1st to be a minute old"
    assert limiter.requests == 4
    clock.now += 30
    limiter.acquire(1)
    limiter.acquire(1)
    assert sum(clock.sleeps) == pytest.approx(60.0), "the window had room again, so no wait"
    limiter.acquire(1)
    assert sum(clock.sleeps) == pytest.approx(90.0), "the 7th waits for the 4th to age out"


def test_the_daily_cap_is_a_rolling_day_not_a_calendar_day():
    clock = FakeClock()
    limiter = make(clock, rpm=100, daily_cap=3, max_wait=90)
    for _ in range(3):
        limiter.acquire(1)
        clock.now += 1000
    with pytest.raises(QuotaExhausted, match="daily cap of 3 requests") as wall:
        limiter.acquire(1)
    assert wall.value.wait_seconds == pytest.approx(DAY_SECONDS - 3000)
    assert "about 23h10m0s until the next request is possible" in str(wall.value)
    assert limiter.requests == 3, "a refused request is not counted as sent"
    clock.now += DAY_SECONDS - 3000
    limiter.acquire(1)
    assert limiter.requests == 4


def test_a_caller_that_may_wait_sleeps_through_the_day_in_bounded_chunks():
    clock, told = FakeClock(), []
    limiter = make(clock, rpm=100, daily_cap=2)
    limiter.acquire(1)
    limiter.acquire(1)
    limiter.acquire(1, told.append)
    assert max(clock.sleeps) <= 300.0 and sum(clock.sleeps) == pytest.approx(DAY_SECONDS)
    assert told[0] == pytest.approx(DAY_SECONDS) and len(told) == len(clock.sleeps)
    assert limiter.waited == pytest.approx(DAY_SECONDS)


def test_a_short_wait_is_slept_through_even_for_an_interactive_caller():
    clock, told = FakeClock(), []
    limiter = make(clock, rpm=1, daily_cap=100, max_wait=90)
    limiter.acquire(1)
    limiter.acquire(1, told.append)
    assert clock.sleeps == [60.0] and told == [60.0]


def test_an_announcement_says_which_limit_is_the_reason_and_what_was_spent():
    clock, messages = FakeClock(), []
    limiter = make(clock, rpm=1, daily_cap=100, announce=messages.append)
    limiter.acquire(1)
    limiter.acquire(1)
    assert messages == [
        "waiting 1m0s for the Gemini request limit (1 requests per minute; 1 of 100 daily "
        "requests used)"
    ]


def test_a_rate_limited_answer_blocks_the_next_request_for_its_retry_delay():
    clock = FakeClock()
    limiter = make(clock, max_wait=90)
    limiter.observe({"retry-after": "30"}, status=429)
    limiter.acquire(1)
    assert clock.sleeps == [30.0]
    limiter.observe({}, status=429, default_delay=7)
    limiter.acquire(1)
    assert sum(clock.sleeps) == pytest.approx(37.0)
    limiter.observe({"retry-after": "5"}, status=503)
    limiter.acquire(1)
    assert sum(clock.sleeps) == pytest.approx(37.0), "only a 429 pauses the whole limiter"


def test_a_pause_longer_than_the_caller_will_wait_is_a_wall_that_says_who_asked():
    clock = FakeClock()
    limiter = make(clock, max_wait=90)
    limiter.block(3 * 3600)
    with pytest.raises(QuotaExhausted, match="asked to pause by the provider") as wall:
        limiter.acquire(1)
    assert wall.value.wait_seconds == pytest.approx(3 * 3600)
    assert clock.sleeps == [] and limiter.pending_wait() == pytest.approx(3 * 3600)
    clock.now += 3 * 3600
    assert limiter.pending_wait() == 0


def test_the_snapshot_reports_what_has_been_spent_against_the_caps():
    clock = FakeClock()
    limiter = make(clock, rpm=20, daily_cap=50)
    for _ in range(4):
        limiter.acquire(1)
    snapshot = limiter.snapshot()
    assert snapshot == {
        "limit": 50,
        "used": 4,
        "remaining": 46,
        "per_minute": 20,
        "tokens_per_minute": None,
        "wait_seconds": 0,
        "as_of": clock.now,
    }
    clock.now += DAY_SECONDS + 1
    assert limiter.snapshot()["used"] == 0 and limiter.snapshot()["remaining"] == 50


def test_two_limiters_on_one_state_file_spend_from_one_budget(tmp_path):
    clock = FakeClock()
    state = tmp_path / "runs" / "gemini-quota.json"
    first = make(clock, rpm=100, daily_cap=3, max_wait=90, state_path=state)
    second = make(clock, rpm=100, daily_cap=3, max_wait=90, state_path=state)
    first.acquire(1)
    second.acquire(1)
    assert first.snapshot()["used"] == 2 == second.snapshot()["used"]
    first.acquire(1)
    with pytest.raises(QuotaExhausted):
        second.acquire(1)
    assert json.loads(state.read_text())["total"] == 3
    restarted = make(clock, rpm=100, daily_cap=3, max_wait=90, state_path=state)
    assert restarted.snapshot()["remaining"] == 0 and restarted.requests == 0


def test_a_state_file_that_cannot_be_read_does_not_stop_the_limiter(tmp_path):
    clock = FakeClock()
    state = tmp_path / "gemini-quota.json"
    state.write_text("{not json")
    limiter = make(clock, daily_cap=3, state_path=state)
    limiter.acquire(1)
    assert limiter.snapshot()["used"] == 1
    assert json.loads(state.read_text())["total"] == 1, "the next write repairs the file"
    state.write_text(json.dumps({"sent": "oops", "total": "many"}))
    limiter.acquire(1)
    assert limiter.snapshot()["used"] == 2 and limiter.requests == 2, "it keeps what it knows"


def test_a_model_the_key_cannot_use_is_skipped_for_a_day_and_then_tried_again(tmp_path):
    clock = FakeClock()
    state = tmp_path / "gemini-quota.json"
    limiter = make(clock, state_path=state)
    limiter.mark_unusable("gemini-2.5-flash")
    assert limiter.unusable == {"gemini-2.5-flash"}
    assert make(clock, state_path=state).unusable == {"gemini-2.5-flash"}
    clock.now += UNUSABLE_SECONDS + 1
    assert limiter.unusable == set()


def test_every_request_is_in_the_ledger_with_its_status_and_latency_and_nothing_else(tmp_path):
    clock = FakeClock()
    limiter = make(clock, state_path=tmp_path / "runs" / "gemini-quota.json")
    limiter.log("gemini-3.5-flash-lite", 200, 0.81234)
    limiter.log("gemini-3.5-flash-lite", "ReadTimeout", 60.0)
    lines = [json.loads(line) for line in limiter.ledger_path.read_text().splitlines()]
    assert [line["outcome"] for line in lines] == [200, "ReadTimeout"]
    assert lines[0]["seconds"] == 0.812 and lines[0]["model"] == "gemini-3.5-flash-lite"
    assert set(lines[0]) == {"at", "model", "outcome", "seconds", "pid"}
    assert lines[0]["pid"] == os.getpid()
    assert lines[0]["at"].startswith("2023-11-14T22:13:20")
    assert make(clock).ledger_path is None


def test_incidents_are_counted_by_kind():
    limiter = make(FakeClock())
    for kind in ["rate_limited", "server_error", "rate_limited"]:
        limiter.incident(kind)
    assert limiter.incidents == {"rate_limited": 2, "server_error": 1}


def test_threads_never_lose_a_count(tmp_path):
    limiter = RequestLimiter(rpm=1000, daily_cap=1000, state_path=tmp_path / "q.json")

    def spend():
        for _ in range(10):
            limiter.acquire(1)

    threads = [threading.Thread(target=spend) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert limiter.snapshot()["used"] == 80 and limiter.requests == 80


def spend_in_a_process(path: str, count: int) -> None:
    limiter = RequestLimiter(rpm=10_000, daily_cap=10_000, state_path=Path(path))
    for _ in range(count):
        limiter.acquire(1)


def test_processes_never_lose_a_count_either(tmp_path):
    """The backend, a story recording and a second backend share one budget; one lock holds it."""
    path = tmp_path / "q.json"
    context = multiprocessing.get_context("fork")
    workers = [context.Process(target=spend_in_a_process, args=(str(path), 40)) for _ in range(4)]
    started = time.monotonic()
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join(timeout=60)
        assert worker.exitcode == 0
    stored = json.loads(path.read_text())
    assert stored["total"] == 160 and len(stored["sent"]) == 160
    assert time.monotonic() - started < 60


def test_the_room_left_in_the_daily_cap_and_when_a_run_of_requests_would_fit():
    clock = FakeClock()
    limiter = make(clock, rpm=1000, daily_cap=10)
    assert limiter.room(4) == (10, 0.0)
    for _ in range(8):
        limiter.acquire(1)
        clock.now += 1000
    # 8 spent at 0, 1000, ... 7000 s; now is 8000 s. Two are left, four are wanted.
    left, wait = limiter.room(4)
    assert left == 2
    assert wait == pytest.approx(DAY_SECONDS - 8000 + 1000), "the second-oldest must age out"
    assert limiter.room(2) == (2, 0.0)
    assert limiter.room(11) == (2, DAY_SECONDS), "more than the whole cap never fits"
    assert limiter.requests == 8, "asking about the room spends nothing"
