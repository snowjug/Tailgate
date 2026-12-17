from pathlib import Path

from pydantic import SecretStr, ValidationInfo, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from tailgate.llm.providers import REAL_PROVIDERS, RealProvider

DEFAULT_GEMINI_MODELS = "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-flash-lite-latest"
DEFAULT_GEMINI_RPM = 20
DEFAULT_GEMINI_DAILY_CAP = 400


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    hindsight_api_url: str = "https://api.hindsight.ai"
    hindsight_api_key: SecretStr = SecretStr("")
    hindsight_bank: str = "tailgate"
    groq_api_key: SecretStr = SecretStr("")
    groq_model: str = "openai/gpt-oss-120b"
    groq_fallback_model: str = "openai/gpt-oss-20b"
    groq_fallback_models: str = ""
    gemini_api_key: SecretStr = SecretStr("")
    # The whole chain, comma-separated: the primary model first, then fallbacks in order.
    gemini_models: str = DEFAULT_GEMINI_MODELS
    # Google sends no rate-limit headers, so the client limits itself. These caps exist so that a
    # key whose billing is unknown cannot run away.
    gemini_rpm: int = DEFAULT_GEMINI_RPM
    gemini_daily_cap: int = DEFAULT_GEMINI_DAILY_CAP
    # Where the request count and ledger live. Beside the run records unless a folder is named, so a
    # test backend with its own RUNS_DIR still spends from the one budget of the key.
    gemini_state_dir: Path | None = None
    runs_dir: Path = Path("runs")
    results_dir: Path = Path("results")
    evidence_dirs: str = ""

    @field_validator("gemini_state_dir", mode="before")
    @classmethod
    def blank_state_dir_means_beside_the_runs(cls, value: object) -> object:
        return None if value is None or str(value).strip() == "" else value

    @field_validator("gemini_models", mode="before")
    @classmethod
    def blank_models_mean_the_default_chain(cls, value: object) -> object:
        return DEFAULT_GEMINI_MODELS if value is None or str(value).strip() == "" else value

    @field_validator("gemini_rpm", "gemini_daily_cap", mode="before")
    @classmethod
    def blank_limits_mean_the_default(cls, value: object, info: ValidationInfo) -> object:
        # `cp .env.example .env` leaves these empty; that must not stop the app from starting.
        if value is None or str(value).strip() == "":
            return (
                DEFAULT_GEMINI_RPM if info.field_name == "gemini_rpm" else DEFAULT_GEMINI_DAILY_CAP
            )
        return value

    @field_validator("gemini_rpm", "gemini_daily_cap")
    @classmethod
    def limits_are_positive(cls, value: int) -> int:
        if value < 1:
            raise ValueError("a request limit must be at least 1")
        return value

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

    @property
    def gemini_chain(self) -> list[str]:
        names = [name.strip() for name in self.gemini_models.split(",")]
        return list(dict.fromkeys(name for name in names if name))

    @property
    def gemini_state_path(self) -> Path:
        return (self.gemini_state_dir or self.runs_dir) / "gemini-quota.json"

    def configured(self, provider: str) -> bool:
        key = {"groq": self.groq_api_key, "gemini": self.gemini_api_key}.get(provider)
        return key is not None and bool(key.get_secret_value())

    def models_for(self, provider: str) -> list[str]:
        """The model chain of a configured real provider; empty when it has no key."""
        if not self.configured(provider):
            return []
        return self.gemini_chain if provider == "gemini" else self.groq_models

    @property
    def real_provider(self) -> RealProvider | None:
        """What "Real model" means by default: the first configured real provider (Gemini first)."""
        return next((name for name in REAL_PROVIDERS if self.configured(name)), None)
