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
    groq_fallback_model: str = "openai/gpt-oss-20b"
    groq_fallback_models: str = ""
    runs_dir: Path = Path("runs")
    results_dir: Path = Path("results")
    evidence_dirs: str = ""

    @property
    def extra_evidence_dirs(self) -> list[Path]:
        """Read-only results folders, such as a frozen benchmark checkout, after `results_dir`."""
        return [Path(part.strip()) for part in self.evidence_dirs.split(",") if part.strip()]

    @property
    def groq_models(self) -> list[str]:
        """The primary model, then fallbacks in order (a comma-separated list wins)."""
        fallbacks = self.groq_fallback_models or self.groq_fallback_model
        names = [self.groq_model, *(name.strip() for name in fallbacks.split(","))]
        return list(dict.fromkeys(name for name in names if name))
