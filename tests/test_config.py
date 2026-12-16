from tailgate.config import Settings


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
    assert settings.hindsight_api_key.get_secret_value() == ""
    assert settings.hindsight_bank == "tailgate"
