"""Protocol v1 stays byte-identical to what was published; v2 differs only by what it declares."""

import hashlib
import json
import subprocess
from pathlib import Path

import pytest
from groq_mock import MockGroq, groq
from pydantic import ValidationError

from tailgate.memory.null import NullMemory
from tailgate.models import Decision
from tailgate.orchestrator import Orchestrator
from tailgate.protocol import NEMESIS_V2, PROTOCOLS, REGISTERED_END, Protocol
from tailgate.provenance import code_provenance

REGISTERED_V2_SHA256 = "4176a2cb4f1e72bc601043c86042f6a3c8471b8c7e82edf8926a426165f31174"
REGISTERED_V2_FULL_SHA256 = "7894d6c361f7d174f7328198db10dc0bc0602b8de4b05595e6c04e3d7ed5178f"
PREREGISTRATION_COMMIT = "56d2aac"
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
    page.write_text(f"Registered text.\n{REGISTERED_END}\nResults: TBD\n")
    registered = protocol.registration_digest(tmp_path)
    page.write_text(f"Registered text.\n{REGISTERED_END}\nResults: 3 of 5 repetitions\n")
    assert protocol.registration_digest(tmp_path) == registered
    page.write_text(f"Registered text, edited.\n{REGISTERED_END}\nResults: TBD\n")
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
    with pytest.raises(ValidationError):
        Decision(decision="Launch a flash sale", protocol="v3")  # type: ignore[arg-type]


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
