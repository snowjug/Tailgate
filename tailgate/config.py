from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    hindsight_api_url: str = "https://api.hindsight.ai"
    hindsight_api_key: SecretStr = SecretStr("")
    hindsight_bank: str = "tailgate"
    groq_api_key: SecretStr = SecretStr("")
    groq_model: str = "openai/gpt-oss-120b"
    groq_fallback_model: str = "qwen/qwen3-32b"
    runs_dir: Path = Path("runs")
    results_dir: Path = Path("results")
