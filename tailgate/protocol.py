"""Benchmark protocol versions. Every difference between two protocols is declared here, once.

A protocol changes only what its pre-registration declares. v1 is the protocol of the first
published benchmark and its requests must stay byte-identical; v2 is registered in
docs/BENCHMARK_V2.md and v3 (Gemini, five rounds, the live profile's levers) in
docs/BENCHMARK_V3.md.
"""

import hashlib
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from tailgate.live import LiveLever

ProtocolVersion = Literal["v1", "v2", "v3"]
BenchmarkProvider = Literal["groq", "gemini"]

ROOT = Path(__file__).resolve().parents[1]
REGISTERED_END = "<!-- registered:end -->"
NEMESIS_V2 = (
    "Every executed test is re-run automatically after each plan revision, "
    "so choose tests that have not run yet."
)


@dataclass(frozen=True)
class Protocol:
    version: ProtocolVersion
    temperature: float
    seed: int
    repetitions: int
    nemesis_guidance: str
    registration: str | None = None
    provider: BenchmarkProvider = "groq"
    # The one model a protocol pins, with no fallback; None leaves the provider's own chain.
    model: str | None = None
    max_rounds: int = 3
    # The live-profile levers every run of both arms uses (tailgate/live.py); empty is standard.
    levers: tuple[LiveLever, ...] = ()
    # Attempts per model request before the run fails, when the protocol fixes it.
    request_attempts: int | None = None
    # How the verdict compares "Rounds required" when a repetition did not finish: v1 and v2 can
    # only call it not measurable; v3 registered a rule (docs/BENCHMARK_V3.md, section 5).
    rounds_rule: Literal["unmeasurable", "finished-first"] = "unmeasurable"

    def registration_digest(self, root: Path = ROOT) -> str | None:
        """SHA-256 of the text before the first occurrence of the marker string.

        The v2 pre-registration also quotes the marker in its introduction, so this covers only that
        introduction (deviation D1 in docs/BENCHMARK_V2.md). The whole registered section is pinned
        by tests/test_protocol.py, by a full-text hash and against its text in the commit that
        pre-registered it.
        """
        if self.registration is None:
            return None
        try:
            text = (root / self.registration).read_text(encoding="utf-8")
        except OSError:
            raise ValueError(
                f"Protocol {self.version} needs its pre-registration at {self.registration}"
            ) from None
        head, marker, _ = text.partition(REGISTERED_END)
        if not marker:
            raise ValueError(f"{self.registration} has no `{REGISTERED_END}` marker")
        return hashlib.sha256((head + marker).encode()).hexdigest()


PROTOCOLS: dict[ProtocolVersion, Protocol] = {
    "v1": Protocol("v1", 0, 42, 5, ""),
    "v2": Protocol("v2", 0.6, 142, 5, NEMESIS_V2, "docs/BENCHMARK_V2.md"),
    # The Nemesis sentence of v2 reaches v3 through the `fresh_tests` lever, so it is not repeated.
    "v3": Protocol(
        "v3",
        0.6,
        242,
        5,
        "",
        "docs/BENCHMARK_V3.md",
        provider="gemini",
        model="gemini-3.5-flash-lite",
        max_rounds=5,
        levers=("fresh_tests", "revision_repair", "carry_failures"),
        request_attempts=6,
        rounds_rule="finished-first",
    ),
}
