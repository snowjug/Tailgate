"""The registry of per-visitor banks and the memory a visitor gets: read the curated bank, write
only to a bank of their own."""

import sqlite3
import time

import pytest
from hindsight_fake import FakeHindsight, Unavailable

from tailgate.config import Settings
from tailgate.memory.hindsight import DISPOSABLE_PREFIXES, HindsightMemory
from tailgate.memory.models import VerifiedExperience
from tailgate.memory.visitors import (
    VISIT_PREFIX,
    CuratedBankReadOnly,
    ReadOnlyMemory,
    VisitorBanks,
    VisitorMemory,
)
from tailgate.verifier.engine import execute


def registry(tmp_path, clock=time.time):
    path = tmp_path / "banks.sqlite3"
    return VisitorBanks(lambda: sqlite3.connect(path, timeout=30), clock=clock)


def lesson(test_id="EC-LOAD-TIMEOUT", fixes=("capacity_increase", "waiting_queue")):
    failure = execute(test_id, [], 42)
    return VerifiedExperience.of("run", failure, execute(test_id, list(fixes), 42))


def memory_over(bank, fake):
    return HindsightMemory(bank, Settings(), client=fake)


def seeded(bank, fake, experience):
    memory = memory_over(bank, fake)
    memory.create_bank()
    memory.retain(experience)
    fake.calls.clear()
    memory.drain_operations()
    return memory


def test_a_visitor_gets_one_disposable_bank_and_the_same_one_every_time(tmp_path):
    banks = registry(tmp_path)
    first, created = banks.claim("visitor-a", cap=5)
    again, created_again = banks.claim("visitor-a", cap=5)
    other, _ = banks.claim("visitor-b", cap=5)
    assert (created, created_again) == (True, False) and first == again != other
    assert first.startswith(VISIT_PREFIX) and first.startswith(DISPOSABLE_PREFIXES)
    assert registry(tmp_path).get("visitor-a").bank == first, "a restart forgets nothing"


def test_the_number_of_banks_is_capped_and_the_cap_leaves_known_visitors_alone(tmp_path):
    banks = registry(tmp_path)
    assert banks.claim("a", cap=2)[0] and banks.claim("b", cap=2)[0]
    assert banks.claim("c", cap=2) == (None, False), "no third bank"
    assert banks.count() == 2 and banks.get("c") is None
    assert banks.claim("a", cap=2)[1] is False, "a visitor who has a bank keeps it"
    assert banks.claim("anyone", cap=0) == (None, False)


def test_the_lessons_a_visitor_stored_are_remembered_once_each(tmp_path):
    banks = registry(tmp_path)
    banks.claim("a", cap=5)
    assert banks.add_lessons("a", ["x", "y"]) == 2
    assert banks.add_lessons("a", ["y", "z"]) == 3
    assert banks.get("a").lessons == ["x", "y", "z"]
    assert banks.add_lessons("nobody", ["x"]) == 0


def test_idle_banks_are_the_ones_not_used_since_the_cutoff(tmp_path):
    now = [1000.0]
    banks = registry(tmp_path, clock=lambda: now[0])
    banks.claim("old", cap=5)
    now[0] = 5000.0
    banks.claim("fresh", cap=5)
    assert [entry.visitor for entry in banks.idle_before(3000.0)] == ["old"]
    banks.touch("old")
    assert banks.idle_before(3000.0) == []
    banks.forget("fresh")
    assert banks.count() == 1


def test_the_adapter_deletes_a_visitor_bank_and_still_refuses_the_curated_one():
    fake = FakeHindsight(exists=True)
    memory_over("tg-visit-abc", fake).delete_bank()
    assert fake.calls == ["delete_bank"]
    for protected in ("tailgate", "tg", "visit-abc", "tg-visitor", "my-tg-visit-abc"):
        with pytest.raises(ValueError, match="disposable"):
            memory_over(protected, FakeHindsight()).delete_bank()


def test_the_curated_bank_cannot_be_written_through_the_read_only_wrapper():
    fake = FakeHindsight()
    wrapper = ReadOnlyMemory(memory_over("tailgate", fake))
    with pytest.raises(CuratedBankReadOnly):
        wrapper.retain(lesson())
    with pytest.raises(CuratedBankReadOnly):
        wrapper.create_bank()
    assert fake.calls == [] and wrapper.writable is False


def test_a_visitors_memory_stores_only_in_their_own_bank_and_recalls_from_both():
    curated_fake, own_fake = FakeHindsight(), FakeHindsight()
    curated_lesson = lesson("TK-DUP-ALLOCATION", ("atomic_seat_updates",))
    curated = seeded("tailgate", curated_fake, curated_lesson)
    own = memory_over("tg-visit-abc", own_fake)
    own.create_bank()
    memory = VisitorMemory(curated, own)
    mine = lesson()
    memory.retain(mine)
    assert "retain" in own_fake.calls and "retain" not in curated_fake.calls
    found = [item.id for item in memory.recall("a flash sale")]
    assert set(found) == {mine.id, curated_lesson.id}
    assert len(found) == len(set(found)), "a lesson found twice is returned once"
    assert found[0] == mine.id, "the visitor's own lessons come first"
    assert memory.writable is True
    banks = {operation.bank for operation in memory.drain_operations()}
    assert banks == {"tailgate", "tg-visit-abc"}


def test_reflection_always_reads_the_curated_bank():
    curated_fake, own_fake = FakeHindsight(exists=True), FakeHindsight(exists=True)
    memory = VisitorMemory(
        memory_over("tailgate", curated_fake), memory_over("tg-visit-x", own_fake)
    )
    memory.reflect("anything")
    assert "reflect" in curated_fake.calls and "reflect" not in own_fake.calls


def test_without_a_bank_of_their_own_a_visitor_recalls_but_cannot_store():
    curated_fake = FakeHindsight()
    curated = seeded("tailgate", curated_fake, lesson())
    memory = VisitorMemory(curated, None)
    assert memory.writable is False and memory.recall("a flash sale")
    with pytest.raises(CuratedBankReadOnly):
        memory.retain(lesson())
    assert "retain" not in curated_fake.calls


def test_one_failing_bank_does_not_hide_the_other_but_two_failures_are_reported():
    good_fake = FakeHindsight()
    good = seeded("tailgate", good_fake, lesson())
    down = FakeHindsight(exists=True)
    down.failures["recall"] = Unavailable("503")
    broken = memory_over("tg-visit-x", down)
    assert VisitorMemory(good, broken).recall("a flash sale"), "the curated lessons still come"
    both_down = FakeHindsight(exists=True)
    both_down.failures["recall"] = Unavailable("503")
    with pytest.raises(Unavailable):
        VisitorMemory(memory_over("tailgate", both_down), memory_over("tg-visit-y", down)).recall(
            "q"
        )
    failed = [op for op in broken.drain_operations() if not op.ok]
    assert failed and failed[0].error == "Unavailable (HTTP 503)"


def test_the_operations_of_both_banks_are_one_list_oldest_first():
    one, two = FakeHindsight(), FakeHindsight()
    memory = VisitorMemory(
        seeded("tailgate", one, lesson()),
        seeded("tg-visit-x", two, lesson("TK-DUP-ALLOCATION", ("atomic_seat_updates",))),
    )
    memory.recall("q")
    stamps = [operation.at for operation in memory.drain_operations()]
    assert len(stamps) == 2 and stamps == sorted(stamps)
    assert memory.drain_operations() == [], "draining empties both banks' lists"


def test_the_bank_probe_makes_uses_and_deletes_one_disposable_bank():
    from tailgate import bankprobe

    fake = FakeHindsight()
    result = bankprobe.cycle(Settings(), "tg-visit-probe-unit", client=fake)
    assert [step["step"] for step in result["steps"]] == [
        "create_bank",
        "recall_empty",
        "retain_EC-LOAD-TIMEOUT",
        "retain_EC-RESERVATION-EXPIRY",
        "recall_after_retain",
        "reflect",
        "delete_bank",
        "overview_after_delete",
    ]
    assert all(step["ok"] for step in result["steps"])
    assert result["every_retained_lesson_recalled"] and result["bank_gone_after_delete"]
    assert "delete_bank" in fake.calls and fake.exists is False
    untouched = FakeHindsight()
    with pytest.raises(ValueError, match="disposable banks only"):
        bankprobe.cycle(Settings(), "tailgate", client=untouched)
    assert untouched.calls == [], "the curated bank is never even created"
