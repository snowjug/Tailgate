import pytest
from groq_mock import FakeClock

from tailgate.llm.base import ProviderError, QuotaExhausted
from tailgate.llm.pacer import Pacer, describe_wait, parse_duration


@pytest.mark.parametrize(
    "text,seconds",
    [("14m24s", 864.0), ("7.66s", 7.66), ("350ms", 0.35), ("1h2m3s", 3723.0), ("2", 2.0)],
)
def test_durations_in_groq_header_formats(text, seconds):
    assert parse_duration(text) == pytest.approx(seconds)


@pytest.mark.parametrize("text", [None, "", "soon", "5x", "m5"])
def test_unreadable_durations_are_ignored(text):
    assert parse_duration(text) is None


def make(clock, **options):
    return Pacer(clock=clock.time, sleep=clock.sleep, **options)


def observe(pacer, remaining, *, tokens=8000, reset="30s", status=200, **extra):
    pacer.observe(
        {
            "x-ratelimit-limit-requests": "100",
            "x-ratelimit-remaining-requests": str(remaining),
            "x-ratelimit-limit-tokens": "8000",
            "x-ratelimit-remaining-tokens": str(tokens),
            "x-ratelimit-reset-tokens": reset,
            **extra,
        },
        status=status,
    )


def test_an_unknown_quota_never_blocks_the_first_request():
    clock = FakeClock()
    make(clock, reserve=15).acquire(2000)
    assert clock.sleeps == []


def test_the_reserve_is_never_spent_and_a_refill_is_waited_out_exactly():
    clock = FakeClock()
    pacer = make(clock, reserve=15)
    observe(pacer, 16)
    pacer.acquire(100)
    assert clock.sleeps == []
    pacer.acquire(100)
    assert sum(clock.sleeps) == pytest.approx(864.0)
    assert pacer.requests == 2


def test_requests_refill_continuously_so_elapsed_time_counts():
    clock = FakeClock()
    pacer = make(clock, reserve=15)
    observe(pacer, 15)
    clock.now += 432
    pacer.acquire(100)
    assert sum(clock.sleeps) == pytest.approx(432.0)


def test_the_token_budget_waits_for_the_next_minute_window():
    clock = FakeClock()
    pacer = make(clock)
    observe(pacer, 80, tokens=1000, reset="20s")
    pacer.acquire(3000)
    assert sum(clock.sleeps) == pytest.approx(20.0)
    with pytest.raises(ProviderError, match="larger than the per-minute"):
        pacer.acquire(9000)


def test_a_rate_limited_response_blocks_the_next_request_until_retry_after():
    clock = FakeClock()
    pacer = make(clock)
    observe(pacer, 50, status=429, **{"retry-after": "90"})
    pacer.acquire(100)
    assert sum(clock.sleeps) == pytest.approx(90.0)


def test_long_waits_are_slept_in_bounded_chunks_with_progress_announcements():
    clock, messages = FakeClock(), []
    pacer = make(clock, reserve=15, announce=messages.append)
    observe(pacer, 15)
    pacer.acquire(100)
    assert max(clock.sleeps) <= 300.0 and sum(clock.sleeps) == pytest.approx(864.0)
    assert len(messages) == len(clock.sleeps) and "14m24s" in messages[0]
    assert "15 kept in reserve" in messages[0] and describe_wait(3725) == "1h2m5s"


def test_interactive_callers_fail_fast_instead_of_sleeping_for_hours():
    clock = FakeClock()
    pacer = make(clock, reserve=0, max_wait=30)
    observe(pacer, 0)
    with pytest.raises(QuotaExhausted, match="14m24s") as wall:
        pacer.acquire(100)
    assert clock.sleeps == []
    assert wall.value.wait_seconds == pytest.approx(864.0)


def test_a_short_wait_is_reported_to_the_caller_before_it_sleeps():
    clock = FakeClock()
    pacer = make(clock, reserve=0, max_wait=30)
    observe(pacer, 80, tokens=1000, reset="20s")
    told: list[float] = []
    pacer.acquire(3000, told.append)
    assert told == [pytest.approx(20.0)] and sum(clock.sleeps) == pytest.approx(20.0)
    told.clear()
    pacer.acquire(100, told.append)
    assert told == [], "nothing to report while there is nothing to wait for"


def test_state_is_shared_through_the_file_so_a_restart_and_the_demo_respect_each_other(tmp_path):
    clock = FakeClock()
    path = tmp_path / "quota.json"
    first = make(clock, reserve=15, state_path=path)
    observe(first, 15)
    first.mark_unusable("qwen/qwen3-32b")
    restarted = make(clock, reserve=15, state_path=path)
    assert restarted.unusable == {"qwen/qwen3-32b"}
    restarted.acquire(100)
    assert sum(clock.sleeps) == pytest.approx(864.0)
    other = make(clock, reserve=15, state_path=path)
    observe(other, 40)
    assert first.snapshot()["remaining"] == 16
    first.acquire(100)
    assert first.snapshot()["remaining"] == 39


def test_snapshot_estimates_the_budget_that_has_refilled():
    clock = FakeClock()
    pacer = make(clock)
    assert pacer.snapshot() is None
    observe(pacer, 50)
    clock.now += 864 * 3
    assert pacer.snapshot()["remaining"] == 53
