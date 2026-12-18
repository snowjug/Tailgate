"""Offline tests must behave the same with or without a real .env or exported credentials."""

import pytest
from ci_annotations import annotation

from tailgate.config import PUBLIC_DEFAULTS, Settings


def pytest_runtest_logreport(report):
    line = annotation(report)
    if line:
        print(f"\n{line}", flush=True)


SETTINGS_ENV = (
    "HINDSIGHT_API_URL",
    "HINDSIGHT_API_KEY",
    "HINDSIGHT_BANK",
    "GROQ_API_KEY",
    "GROQ_MODEL",
    "GROQ_FALLBACK_MODEL",
    "GROQ_FALLBACK_MODELS",
    "GEMINI_API_KEY",
    "GEMINI_MODELS",
    "GEMINI_RPM",
    "GEMINI_DAILY_CAP",
    "GEMINI_STATE_DIR",
    "RUNS_DIR",
    "RESULTS_DIR",
    "EVIDENCE_DIRS",
    *(name.upper() for name in PUBLIC_DEFAULTS),
    "TAILGATE_ACCESS_CODE",
    "TAILGATE_LOG_SALT",
    "TAILGATE_VERSION",
)


@pytest.fixture(autouse=True)
def hermetic_settings(request, monkeypatch):
    if request.node.get_closest_marker("live"):
        return
    monkeypatch.setitem(Settings.model_config, "env_file", None)
    for name in SETTINGS_ENV:
        monkeypatch.delenv(name, raising=False)
