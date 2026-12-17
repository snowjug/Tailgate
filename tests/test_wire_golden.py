"""Every request the Groq client sends is byte-identical to what it sent before Gemini existed.

The published benchmarks (v1 and v2) are frozen: their prompts, request bodies and retry behaviour
may not drift. These digests were taken from the commit before the OpenAI-compatible client was
shared with the Gemini client; the test fails if any request body, or the sequence of requests
after a fault, changes by one byte. A deliberate change to the Groq client must say so here."""

import hashlib
import json

import pytest
from groq_mock import FAULTS, MockGroq, groq

from tailgate.memory.null import NullMemory
from tailgate.models import Decision
from tailgate.orchestrator import Orchestrator
from tailgate.protocol import PROTOCOLS

CLEAN = {
    ("v1", "ticketing"): "97b1e4a3ce7d93dc9744908b204b7dfa770d2d3f5e8443130eeb2565e7874f36",
    ("v1", "ecommerce"): "e07b5964a1590b417881d9395d5e44b8a7c6d69a1f2969f80e1dc9bb74cf45f2",
    ("v1", "devops"): "4c2ee726ace542a9aa4d21e5314552fb5ff0bef66ebe933418b324a76707da7a",
    ("v2", "ticketing"): "ee3e262be92fb033c487d944d4973a4ded4630c2e4e1c2ff0ff4280a2ab24786",
    ("v2", "ecommerce"): "9e8bb608c657726ed7bfac45b19347b46114a71e13afbf812b6cbcffc9d30367",
    ("v2", "devops"): "4243d60366e08da2171426aae275547400c57453ae0913fb08967c243fee0f26",
}
# A fault at the second request: what follows it (a retry, a repair prompt) is part of the protocol.
AFTER_A_FAULT = {
    "rate-limit": "30a973fff00ee96d573fa1f53d142e53aa67f2e9abb47c2d3797815418470861",
    "server-error": "30a973fff00ee96d573fa1f53d142e53aa67f2e9abb47c2d3797815418470861",
    "not-json": "3a71e0f23d73d3f5a96b5950eeca3c64ce8ae12f16f8f9cfb4ca040bca0bb3bb",
    "tool-use-failed": "5dd804da198e48bb66b5a804a959e7a67b12c0e5054b6d467ec8c6b544d02664",
    "empty-content": "52cbd4b6d8587e43af98a371ab6516127d278b50eab1bbe8b04fa3e7e8f615f3",
}


def digest(protocol: str, domain: str, fault: str | None = None) -> str:
    mock = MockGroq({1: FAULTS[fault]} if fault else None)
    llm = groq(mock, temperature=PROTOCOLS[protocol].temperature, seed=7)
    decision = Decision(
        decision="Launch a ticket platform holding seats",
        domain=domain,
        provider="groq",
        seed=7,
        swarm=False,
        reflect=False,
        protocol=protocol,
    )
    Orchestrator(llm, NullMemory()).run(decision)
    return hashlib.sha256(json.dumps(mock.requests, separators=(",", ":")).encode()).hexdigest()


@pytest.mark.parametrize("protocol,domain", CLEAN, ids=[f"{p}-{d}" for p, d in CLEAN])
def test_a_clean_run_sends_the_published_requests(protocol, domain):
    assert digest(protocol, domain) == CLEAN[(protocol, domain)]


@pytest.mark.parametrize("fault", AFTER_A_FAULT)
def test_what_follows_a_fault_is_unchanged_too(fault):
    assert digest("v1", "ticketing", fault) == AFTER_A_FAULT[fault]
