from pathlib import Path

import pytest
from pydantic import ValidationError

from tailgate.config import DEFAULT_GEMINI_MODELS, PUBLIC_DEFAULTS, Settings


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


def test_public_mode_is_off_by_default_and_its_limits_are_the_documented_numbers():
    settings = Settings()
    assert settings.tailgate_public is False
    assert settings.tailgate_access_code.get_secret_value() == ""
    assert {name: getattr(settings, name) for name in PUBLIC_DEFAULTS} == PUBLIC_DEFAULTS
    assert (settings.tailgate_real_per_hour, settings.tailgate_real_per_day) == (3, 8)
    assert (settings.tailgate_scripted_per_hour, settings.tailgate_real_running) == (30, 2)
    assert (settings.tailgate_real_waiting, settings.tailgate_body_bytes) == (4, 65_536)
    assert settings.tailgate_prune_days == 14 and settings.tailgate_visitor_bank_hours == 24


def test_public_settings_come_from_the_environment_and_never_show_the_access_code(tmp_path):
    code = "open-sesame-and-then-some-more"
    env = tmp_path / ".env"
    env.write_text(
        f"TAILGATE_PUBLIC=1\nTAILGATE_ACCESS_CODE={code}\nTAILGATE_REAL_PER_HOUR=5\n"
        "TAILGATE_RUN_SECONDS=120\nTAILGATE_LOG_SALT=pepper\nTAILGATE_VERSION=abc\n"
    )
    settings = Settings(_env_file=env)
    assert settings.tailgate_public is True and settings.tailgate_real_per_hour == 5
    assert settings.tailgate_run_seconds == 120 and settings.tailgate_version == "abc"
    assert settings.tailgate_access_code.get_secret_value() == code
    for secret in (code, "pepper"):
        assert secret not in repr(settings) and secret not in str(settings)


@pytest.mark.parametrize(
    "code,public,starts",
    [
        ("", True, True),
        ("x" * 23, True, False),
        ("x" * 24, True, True),
        ("   ", True, False),
        ("short", False, True),
    ],
    ids=["none", "23 characters", "24 characters", "blanks", "local server"],
)
def test_a_public_server_starts_only_with_a_long_access_code_or_none(code, public, starts):
    if starts:
        assert Settings(tailgate_public=public, tailgate_access_code=code)
        return
    with pytest.raises(ValidationError, match="at least 24 characters"):
        Settings(tailgate_public=public, tailgate_access_code=code)


def test_a_refused_startup_does_not_print_the_secrets_it_was_given():
    secrets = ("too-short-code", "hindsight-value-for-the-test", "gemini-value-for-the-test")
    with pytest.raises(ValidationError) as refused:
        Settings(
            tailgate_public=True,
            tailgate_access_code=secrets[0],
            hindsight_api_key=secrets[1],
            gemini_api_key=secrets[2],
        )
    shown = str(refused.value)
    assert "at least 24 characters" in shown
    for secret in secrets:
        assert secret not in shown


@pytest.mark.parametrize("blank", ["", "   "])
def test_a_blank_public_switch_in_the_environment_is_refused_not_read_as_off(monkeypatch, blank):
    monkeypatch.setenv("TAILGATE_PUBLIC", blank)
    with pytest.raises(ValidationError, match="TAILGATE_PUBLIC is set but empty"):
        Settings()
    monkeypatch.setenv("TAILGATE_PUBLIC", "1")
    assert Settings().tailgate_public is True
    monkeypatch.delenv("TAILGATE_PUBLIC")
    assert Settings().tailgate_public is False


def test_blank_public_settings_mean_their_defaults_so_the_example_file_just_works():
    settings = Settings(_env_file=Path(".env.example"))
    assert settings.tailgate_public is False
    assert {name: getattr(settings, name) for name in PUBLIC_DEFAULTS} == PUBLIC_DEFAULTS


@pytest.mark.parametrize(
    "name,value",
    [
        ("tailgate_real_per_hour", -1),
        ("tailgate_body_bytes", 0),
        ("tailgate_run_seconds", 0),
        ("tailgate_ip_factor", 0),
        ("tailgate_memory_queries_per_hour", 0),
        ("tailgate_visitor_bank_hours", 0),
        ("tailgate_public_reserve", -5),
        ("tailgate_real_per_day", "lots"),
    ],
)
def test_a_limit_out_of_range_is_refused_at_startup(name, value):
    with pytest.raises(ValidationError):
        Settings(**{name: value})


@pytest.mark.parametrize(
    "name",
    ["tailgate_real_per_hour", "tailgate_memory_cache_seconds", "tailgate_prune_days"],
)
def test_zero_is_a_meaningful_limit_for_a_count_and_for_the_cache_and_retention(name):
    assert getattr(Settings(**{name: 0}), name) == 0
