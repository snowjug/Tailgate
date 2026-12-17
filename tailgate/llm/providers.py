"""The real model providers Tailgate can use, and how the app names each of them."""

from typing import Literal

RealProvider = Literal["groq", "gemini"]
Provider = Literal["scripted", "groq", "gemini"]

# Gemini first: when both keys are configured it is what "Real model" means by default.
REAL_PROVIDERS: tuple[RealProvider, ...] = ("gemini", "groq")
NAMES: dict[str, str] = {"groq": "Groq", "gemini": "Gemini"}
KEY_VARIABLES: dict[str, str] = {"groq": "GROQ_API_KEY", "gemini": "GEMINI_API_KEY"}
# The `reason` of a "waiting" event: what the run is waiting for, in the provider's own words.
WAIT_REASONS: dict[str, str] = {
    "groq": "Groq free-tier limits",
    "gemini": "Gemini request limits",
}


def name_of(source: str) -> str:
    return NAMES.get(source, "The real model")
