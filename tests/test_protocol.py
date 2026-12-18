"""Protocol v1 stays byte-identical to what was published; v2 differs only by what it declares."""

import hashlib
import json
import subprocess
from pathlib import Path

import httpx
import pytest
from gemini_mock import FAKE_GEMINI_KEY, HIGH_DEMAND_503, MockGemini
from groq_mock import FakeClock, MockGroq, groq
from pydantic import ValidationError

from tailgate.benchmark import (
    decision_for,
    default_backends,
    gemini_limiter,
    registered_request,
)
from tailgate.config import Settings
from tailgate.llm.base import ProviderError
from tailgate.llm.gemini import BASE_URL, GeminiLLM
from tailgate.llm.limiter import RequestLimiter
from tailgate.memory.null import NullMemory
from tailgate.models import Decision
from tailgate.orchestrator import Orchestrator
from tailgate.protocol import NEMESIS_V2, PROTOCOLS, REGISTERED_END, Protocol
from tailgate.provenance import code_provenance

REGISTERED_V2_SHA256 = "4176a2cb4f1e72bc601043c86042f6a3c8471b8c7e82edf8926a426165f31174"
REGISTERED_V2_FULL_SHA256 = "7894d6c361f7d174f7328198db10dc0bc0602b8de4b05595e6c04e3d7ed5178f"
PREREGISTRATION_COMMIT = "56d2aac"
REGISTERED_V3_SHA256 = "badaa6a9cd55af2df27ab7c2f5342e7bb67cb94c53ed2e78f8e66a7d77645bc8"
REGISTERED_V3_FULL_SHA256 = "cf860d823656123f91f1a0655912e1fdf5f15d87d7af99be9395b16d3c04ba53"
PREREGISTRATION_COMMIT_V3 = "a548558"
V3 = PROTOCOLS["v3"]
BODY_KEYS = {"model", "messages", "temperature", "seed", "max_completion_tokens", "response_format"}
V1_NEMESIS_INSTRUCTIONS = (
    "You are Tailgate's Nemesis. Return only JSON matching the supplied schema. "
    "Propose hypotheses, not fabricated measurements. "
    "Catalog descriptions do not promise outcomes. "
    "Preserve useful existing countermeasures when revising a plan."
)


def wire_requests(protocol: str) -> list[dict[str, object]]:
    """Every request body a ticketing run sends to the (mock) provider under one protocol."""
    mock = MockGroq()
    llm = groq(mock, temperature=PROTOCOLS[protocol].temperature, seed=7)
    decision = Decision(
        decision="Launch a ticket platform holding seats",
        domain="ticketing",
        provider="groq",
        seed=7,
        swarm=False,
        reflect=False,
        protocol=protocol,
    )
    run = Orchestrator(llm, NullMemory()).run(decision)
    assert run.status == "completed" and not run.errors
    return mock.requests


def system_texts(body: dict[str, object]) -> list[str]:
    return [m["content"] for m in body["messages"] if m["role"] == "system"]  # type: ignore[index]


def nemesis_instructions(body: dict[str, object]) -> str | None:
    return next((t for t in system_texts(body) if t.startswith("You are Tailgate's Nemesis")), None)


def registered_section(text: str) -> str:
    """The whole registration: everything up to the marker on its own line, not the inline quote."""
    head, marker, _ = text.rpartition(f"\n{REGISTERED_END}\n")
    return head + marker


def test_the_registered_text_of_the_v2_preregistration_never_changes():
    assert PROTOCOLS["v2"].registration_digest() == REGISTERED_V2_SHA256


def test_the_whole_v2_registration_is_unchanged_and_larger_than_the_manifest_hash_covers():
    text = Path("docs/BENCHMARK_V2.md").read_text()
    section = registered_section(text)
    assert hashlib.sha256(section.encode()).hexdigest() == REGISTERED_V2_FULL_SHA256
    assert len(section) > 9000 > len(text.partition(REGISTERED_END)[0]), "deviation D1"
    assert "Every executed test is re-run automatically" in section


def test_the_registration_equals_its_text_in_the_commit_that_pre_registered_it():
    shown = subprocess.run(
        ["git", "show", f"{PREREGISTRATION_COMMIT}:docs/BENCHMARK_V2.md"],
        capture_output=True,
        text=True,
    )
    if shown.returncode:
        pytest.skip("the pre-registration commit is not in this checkout (shallow clone)")
    assert registered_section(Path("docs/BENCHMARK_V2.md").read_text()) == registered_section(
        shown.stdout
    )


def test_only_the_text_above_the_marker_is_registered(tmp_path):
    protocol = Protocol("v2", 0.6, 142, 5, NEMESIS_V2, "registration.md")
    page = tmp_path / "registration.md"
    page.write_text(f"Registered text.\n{REGISTERED_END}\nResults: none yet\n")
    registered = protocol.registration_digest(tmp_path)
    page.write_text(f"Registered text.\n{REGISTERED_END}\nResults: 3 of 5 repetitions\n")
    assert protocol.registration_digest(tmp_path) == registered
    page.write_text(f"Registered text, edited.\n{REGISTERED_END}\nResults: none yet\n")
    assert protocol.registration_digest(tmp_path) != registered
    page.write_text("No marker at all.\n")
    with pytest.raises(ValueError, match="marker"):
        protocol.registration_digest(tmp_path)
    page.unlink()
    with pytest.raises(ValueError, match="pre-registration"):
        protocol.registration_digest(tmp_path)


def test_v1_requests_are_byte_identical_to_the_published_protocol():
    requests = wire_requests("v1")
    assert requests and all(body["temperature"] == 0 for body in requests)
    assert all(json.dumps(body["temperature"]) == "0" for body in requests)
    assert all(set(body) == BODY_KEYS for body in requests)
    instructions = [nemesis_instructions(body) for body in requests]
    assert instructions.count(V1_NEMESIS_INSTRUCTIONS) == sum(i is not None for i in instructions)
    assert NEMESIS_V2 not in json.dumps(requests)


def test_v2_requests_differ_from_v1_only_by_the_declared_changes():
    v1, v2 = wire_requests("v1"), wire_requests("v2")
    assert len(v1) == len(v2) > 3
    nemesis_calls = 0
    for before, after in zip(v1, v2, strict=True):
        assert after["temperature"] == 0.6
        declared = nemesis_instructions(after)
        if declared is not None:
            nemesis_calls += 1
            assert declared == f"{V1_NEMESIS_INSTRUCTIONS} {NEMESIS_V2}"
        else:
            assert NEMESIS_V2 not in json.dumps(after)
        undone = json.loads(json.dumps(after).replace(f" {NEMESIS_V2}", ""))
        undone["temperature"] = before["temperature"]
        assert undone == before
    assert nemesis_calls == sum(nemesis_instructions(body) is not None for body in v1) > 0


def test_a_decision_names_its_protocol_and_unknown_ones_are_rejected():
    assert Decision(decision="Launch a flash sale").protocol == "v1"
    assert Decision(decision="Launch a flash sale", protocol="v3").protocol == "v3"
    with pytest.raises(ValidationError):
        Decision(decision="Launch a flash sale", protocol="v9")  # type: ignore[arg-type]


def test_the_registered_text_of_the_v3_preregistration_never_changes():
    assert PROTOCOLS["v3"].registration_digest() == REGISTERED_V3_SHA256
    text = Path("docs/BENCHMARK_V3.md").read_text()
    section = registered_section(text)
    assert hashlib.sha256(section.encode()).hexdigest() == REGISTERED_V3_FULL_SHA256
    # The marker string appears once, so the manifest's hash covers the whole registration
    # (v2's covered only its first 265 characters: deviation D1 of BENCHMARK_V2.md).
    assert text.count(REGISTERED_END) == 1
    assert text.partition(REGISTERED_END)[0] + REGISTERED_END == section.rstrip("\n")


def test_the_v3_registration_equals_its_text_in_the_commit_that_pre_registered_it():
    shown = subprocess.run(
        ["git", "show", f"{PREREGISTRATION_COMMIT_V3}:docs/BENCHMARK_V3.md"],
        capture_output=True,
        text=True,
    )
    if shown.returncode:
        pytest.skip("the pre-registration commit is not in this checkout (shallow clone)")
    assert registered_section(Path("docs/BENCHMARK_V3.md").read_text()) == registered_section(
        shown.stdout
    )


def test_protocol_v3_declares_exactly_what_its_registration_declares():
    v3 = PROTOCOLS["v3"]
    assert (v3.provider, v3.model, v3.temperature, v3.max_rounds) == (
        "gemini",
        "gemini-3.5-flash-lite",
        0.6,
        5,
    )
    assert v3.levers == ("fresh_tests", "revision_repair", "carry_failures")
    assert (v3.seed, v3.repetitions, v3.request_attempts) == (242, 5, 6)
    assert registered_request(v3).model_dump() == {
        "provider": "gemini",
        "repetitions": 5,
        "seed": 242,
        "attempts": 3,
        "protocol": "v3",
    }
    for older in ("v1", "v2"):
        standard = PROTOCOLS[older]
        assert (standard.provider, standard.model, standard.max_rounds, standard.levers) == (
            "groq",
            None,
            3,
            (),
        )
        assert standard.rounds_rule == "unmeasurable"
        decision = decision_for("ticketing", registered_request(standard), 7, True)
        assert decision.max_rounds == 3 and decision.live == []
        assert (
            "max_rounds" not in decision.model_fields_set
            and "live" not in decision.model_fields_set
        )


def v3_client(mock: MockGemini, clock: FakeClock):
    """The benchmark's own factory for the Gemini client, with only the network swapped for the
    stand-in, so what the benchmark sends is exactly what the factory configured."""
    limiter = RequestLimiter(rpm=1000, daily_cap=100_000, clock=clock.time, sleep=clock.sleep)
    backends = default_backends("gemini", Settings(gemini_api_key=FAKE_GEMINI_KEY), limiter, V3)

    def make(seed: int):
        llm = backends.make_llm(seed)
        llm.client.close()
        llm.client = httpx.Client(
            base_url=BASE_URL,
            headers={"Authorization": f"Bearer {FAKE_GEMINI_KEY}"},
            transport=httpx.MockTransport(mock),
        )
        llm.sleep, llm.clock = clock.sleep, clock.time
        return llm

    return make, limiter


def test_v3_requests_carry_the_registered_model_temperature_levers_and_no_seed():
    mock = MockGemini()
    make, limiter = v3_client(mock, FakeClock())
    decision = decision_for("ticketing", registered_request(V3), 242, memory=False)
    assert decision.max_rounds == 5 and decision.live == list(V3.levers)
    llm = make(242)
    run = Orchestrator(llm, NullMemory()).run(decision)
    llm.close()
    assert run.status == "completed" and not run.errors and run.source == "gemini"
    assert run.model == "gemini-3.5-flash-lite" and llm.fallback is None
    assert len(mock.requests) == limiter.requests > 3
    for body in mock.requests:
        assert body["model"] == "gemini-3.5-flash-lite"
        assert json.dumps(body["temperature"]) == "0.6"
        assert "seed" not in body and body["response_format"] == {"type": "json_object"}
        assert sum(m["role"] == "system" for m in body["messages"]) == 1
    nemesis = [
        text
        for body in mock.requests
        for text in system_texts(body)
        if "You are Tailgate's Nemesis" in text
    ]
    assert nemesis and all(text.count(NEMESIS_V2) == 1 for text in nemesis)
    assert all(V1_NEMESIS_INSTRUCTIONS in text for text in nemesis)


def test_v3_asks_six_times_before_a_run_fails_and_the_apps_own_runs_still_ask_twice():
    clock = FakeClock()
    mock = MockGemini(always=HIGH_DEMAND_503)
    make, limiter = v3_client(mock, clock)
    llm = make(242)
    messages = [{"role": "system", "content": "s"}, {"role": "user", "content": "{}"}]
    with pytest.raises(ProviderError, match="retries exhausted after 6 attempts"):
        llm.complete(messages)
    assert len(mock.requests) == limiter.requests == 6
    assert clock.sleeps == [1.0, 2.0, 4.0, 8.0, 16.0]
    llm.close()
    assert GeminiLLM(Settings(gemini_api_key=FAKE_GEMINI_KEY)).max_attempts == 2


def test_the_benchmark_never_takes_the_window_above_the_cap_less_the_reserve(tmp_path):
    settings = Settings(
        gemini_api_key=FAKE_GEMINI_KEY, gemini_daily_cap=400, gemini_state_dir=tmp_path
    )
    clock = FakeClock()
    live = RequestLimiter(
        rpm=1000,
        daily_cap=settings.gemini_daily_cap,
        state_path=settings.gemini_state_path,
        clock=clock.time,
        sleep=clock.sleep,
    )
    bench = gemini_limiter(settings)
    bench.clock, bench.sleep = clock.time, clock.sleep
    assert (bench.daily_cap, bench.state_path) == (300, settings.gemini_state_path)
    for _ in range(300):
        live.acquire(0)
    # The 300 requests another process spent fill the benchmark's window, not the API's.
    assert bench.pending_wait() > 0 and live.pending_wait() == 0
    for _ in range(99):
        live.acquire(0)
    assert live.snapshot()["remaining"] == 1


def git(root: Path, *args: str) -> None:
    identity = ["-c", "user.name=test", "-c", "user.email=test@example.invalid"]
    subprocess.run(["git", "-C", str(root), *identity, *args], check=True, capture_output=True)


def test_provenance_records_the_revision_and_whether_the_code_has_local_edits(tmp_path):
    git(tmp_path, "init", "-q")
    (tmp_path / "module.py").write_text("VALUE = 1\n")
    git(tmp_path, "add", ".")
    git(tmp_path, "commit", "-q", "-m", "initial")
    head = subprocess.run(
        ["git", "-C", str(tmp_path), "rev-parse", "HEAD"], capture_output=True, text=True
    ).stdout.strip()
    assert code_provenance(tmp_path) == {"git_revision": head, "git_clean": True, "dirty_paths": []}
    for folder in ("results", "runs"):
        (tmp_path / folder).mkdir()
        (tmp_path / folder / "record.json").write_text("{}")
    assert code_provenance(tmp_path)["git_clean"] is True, "output folders are data, not code"
    (tmp_path / "module.py").write_text("VALUE = 2\n")
    edited = code_provenance(tmp_path)
    assert edited["git_clean"] is False and edited["dirty_paths"] == ["module.py"]
    assert edited["git_revision"] == head


def test_provenance_without_git_says_it_does_not_know(tmp_path):
    assert code_provenance(tmp_path) == {"git_revision": None, "git_clean": None, "dirty_paths": []}
