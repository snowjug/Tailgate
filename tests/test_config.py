from pathlib import Path

import pytest
from pydantic import ValidationError

from tailgate.config import DEFAULT_GEMINI_MODELS, Settings


def test_settings_load_dotenv_without_revealing_secrets(tmp_path):
    env = tmp_path / ".env"
    env.write_text("GROQ_API_KEY=test-placeholder\nHINDSIGHT_BANK=test-bank\n")
    settings = Settings(_env_file=env)
    assert settings.hindsight_bank == "test-bank"
    assert settings.groq_api_key.get_secret_value() == "test-placeholder"
    assert "test-placeholder" not in repr(settings)


def test_offline_tests_ignore_the_real_dotenv_and_exported_credentials():
    settings = Settings()
    assert settings.groq_api_key.get_secret_value() == ""
    assert settings.gemini_api_key.get_secret_value() == ""
    assert settings.hindsight_api_key.get_secret_value() == ""
    assert settings.hindsight_bank == "tailgate"
    assert settings.real_provider is None


def test_gemini_settings_load_without_revealing_the_key(tmp_path):
    env = tmp_path / ".env"
    env.write_text(
        "GEMINI_API_KEY=test-placeholder\nGEMINI_MODELS=a, b ,a\n"
        "GEMINI_RPM=7\nGEMINI_DAILY_CAP=90\n"
    )
    settings = Settings(_env_file=env)
    assert settings.gemini_api_key.get_secret_value() == "test-placeholder"
    assert "test-placeholder" not in repr(settings) and "test-placeholder" not in str(settings)
    assert settings.gemini_chain == ["a", "b"]
    assert (settings.gemini_rpm, settings.gemini_daily_cap) == (7, 90)


def test_the_gemini_defaults_are_the_documented_chain_and_conservative_caps():
    settings = Settings()
    assert settings.gemini_chain == [
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-flash-lite-latest",
    ]
    assert settings.gemini_models == DEFAULT_GEMINI_MODELS
    assert (settings.gemini_rpm, settings.gemini_daily_cap) == (20, 400)


def test_copying_the_env_example_leaves_blank_values_that_mean_the_defaults():
    """`cp .env.example .env` is the first step of every real-provider setup."""
    example = Path(".env.example")
    settings = Settings(_env_file=example)
    assert settings.gemini_chain == Settings().gemini_chain
    assert (settings.gemini_rpm, settings.gemini_daily_cap) == (20, 400)
    for name in ("GROQ_API_KEY", "GEMINI_API_KEY", "HINDSIGHT_API_KEY"):
        assert f"\n{name}=\n" in example.read_text(), f"{name} must be empty in the example"
    names = {
        line.split("=", 1)[0].lower()
        for line in example.read_text().splitlines()
        if "=" in line and not line.startswith("#")
    }
    assert names <= set(Settings.model_fields), "every variable in the example is a real setting"
    assert {"gemini_api_key", "gemini_models", "gemini_rpm", "gemini_daily_cap"} <= names


@pytest.mark.parametrize("name", ["gemini_rpm", "gemini_daily_cap"])
def test_a_request_limit_below_one_is_refused_so_a_cap_cannot_be_switched_off_by_zero(name):
    with pytest.raises(ValidationError, match="at least 1"):
        Settings(**{name: 0})
    with pytest.raises(ValidationError):
        Settings(**{name: "many"})


@pytest.mark.parametrize(
    "keys,real",
    [
        ({}, None),
        ({"groq_api_key": "k"}, "groq"),
        ({"gemini_api_key": "k"}, "gemini"),
        ({"groq_api_key": "k", "gemini_api_key": "k"}, "gemini"),
    ],
    ids=["none", "groq", "gemini", "both"],
)
def test_real_model_means_gemini_unless_only_groq_has_a_key(keys, real):
    settings = Settings(**keys)
    assert settings.real_provider == real
    assert settings.configured("groq") is ("groq_api_key" in keys)
    assert settings.configured("gemini") is ("gemini_api_key" in keys)
    assert settings.configured("scripted") is False
    assert bool(settings.models_for("gemini")) is ("gemini_api_key" in keys)
    assert bool(settings.models_for("groq")) is ("groq_api_key" in keys)
