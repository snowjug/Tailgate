import os
from pathlib import Path

from pydantic import SecretStr, ValidationInfo, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from tailgate.llm.providers import REAL_PROVIDERS, RealProvider

DEFAULT_GEMINI_MODELS = "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-flash-lite-latest"
DEFAULT_GEMINI_RPM = 20
DEFAULT_GEMINI_DAILY_CAP = 400
# A public server starts only with an owner's access code this long (or none at all, which turns the
# owner's features off): a code of 24 random characters cannot be guessed at ten tries an hour.
MIN_ACCESS_CODE_LENGTH = 24
# Public mode (tailgate/public.py). Every number can be overridden by the environment.
PUBLIC_DEFAULTS: dict[str, int | bool] = {
    "tailgate_public": False,
    "tailgate_real_per_hour": 3,
    "tailgate_real_per_day": 8,
    "tailgate_scripted_per_hour": 30,
    "tailgate_ip_factor": 3,
    "tailgate_real_running": 2,
    "tailgate_real_waiting": 4,
    "tailgate_scripted_queue": 8,
    "tailgate_run_seconds": 900,
    "tailgate_body_bytes": 65_536,
    "tailgate_memory_cache_seconds": 60,
    # Different memory searches (not the default one) a visitor may make an hour.
    "tailgate_memory_queries_per_hour": 5,
    # Gemini requests of the shared daily cap that only the owner's access code may spend.
    "tailgate_public_reserve": 100,
    "tailgate_visitor_banks_max": 200,
    "tailgate_visitor_bank_hours": 24,
    "tailgate_prune_days": 14,
    # Your own case: analyses a visitor may ask for an hour, how many are read at once, and how long
    # one may take before the keyword table answers instead.
    "tailgate_case_per_hour": 10,
    "tailgate_case_running": 4,
    "tailgate_case_seconds": 45,
}
AT_LEAST_ONE = {
    "tailgate_ip_factor",
    "tailgate_run_seconds",
    "tailgate_body_bytes",
    "tailgate_memory_queries_per_hour",
    "tailgate_visitor_bank_hours",
    "tailgate_case_running",
    "tailgate_case_seconds",
}


class Settings(BaseSettings):
    # A refused startup must not print what it was given: the values are keys and the owner's code.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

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

    # Public mode: safe to expose to strangers. Off by default, so local use is unchanged.
    tailgate_public: bool = False
    # The owner's access code: lifts the per-client limits, allows Groq and benchmarks and writes to
    # the curated bank. It is never the global request cap. Empty means nobody has one.
    tailgate_access_code: SecretStr = SecretStr("")
    tailgate_real_per_hour: int = 3
    tailgate_real_per_day: int = 8
    tailgate_scripted_per_hour: int = 30
    tailgate_ip_factor: int = 3
    tailgate_real_running: int = 2
    tailgate_real_waiting: int = 4
    tailgate_scripted_queue: int = 8
    tailgate_run_seconds: int = 900
    tailgate_body_bytes: int = 65_536
    # Public mode only: how long `GET /api/memory*` answers are reused (0 caches nothing).
    tailgate_memory_cache_seconds: int = 60
    tailgate_memory_queries_per_hour: int = 5
    tailgate_public_reserve: int = 100
    tailgate_visitor_banks_max: int = 200
    tailgate_visitor_bank_hours: int = 24
    # Public mode only: saved runs older than this are deleted (0 keeps them for ever).
    tailgate_prune_days: int = 14
    # Your own case (tailgate/cases): a visitor's analyses an hour (0 closes it to visitors), the
    # analyses read at once, and the seconds one may take before the keyword table answers.
    tailgate_case_per_hour: int = 10
    tailgate_case_running: int = 4
    tailgate_case_seconds: int = 45
    # Hashes client addresses in logs. Empty: a random salt kept in the state folder.
    tailgate_log_salt: SecretStr = SecretStr("")
    # The deployed commit, for /api/health. Empty: read it from git.
    tailgate_version: str = ""

    @model_validator(mode="before")
    @classmethod
    def a_blank_public_switch_in_the_environment_is_refused(cls, data: object) -> object:
        # The unit's own line cannot be blanked (ExecStart sets it), but a blank `TAILGATE_PUBLIC=`
        # in an environment file would read as "off" and quietly turn the public API into the
        # owner's. In a `.env` file a blank value stays the documented "use the default".
        if "TAILGATE_PUBLIC" in os.environ and not os.environ["TAILGATE_PUBLIC"].strip():
            raise ValueError(
                "TAILGATE_PUBLIC is set but empty: set it to 1 (public) or 0 (local), or remove "
                "the line. An empty value would switch public mode off without saying so."
            )
        return data

    @model_validator(mode="after")
    def a_public_server_needs_a_long_access_code_or_none(self) -> "Settings":
        code = self.tailgate_access_code.get_secret_value()
        if self.tailgate_public and code and len(code) < MIN_ACCESS_CODE_LENGTH:
            raise ValueError(
                f"TAILGATE_ACCESS_CODE must be at least {MIN_ACCESS_CODE_LENGTH} characters when "
                "TAILGATE_PUBLIC is on (leave it empty to turn the owner's features off)"
            )
        return self

    @field_validator("gemini_state_dir", mode="before")
    @classmethod
    def blank_state_dir_means_beside_the_runs(cls, value: object) -> object:
        return None if value is None or str(value).strip() == "" else value

    @field_validator(*PUBLIC_DEFAULTS, mode="before")
    @classmethod
    def blank_public_settings_mean_the_default(cls, value: object, info: ValidationInfo) -> object:
        if value is None or str(value).strip() == "":
            return PUBLIC_DEFAULTS[str(info.field_name)]
        return value

    @field_validator(
        *(name for name, default in PUBLIC_DEFAULTS.items() if not isinstance(default, bool))
    )
    @classmethod
    def public_limits_are_in_range(cls, value: int, info: ValidationInfo) -> int:
        # 0 is meaningful for a count (0 real runs closes the real model to the public, 0 cache
        # seconds caches nothing, 0 prune days keeps runs); a size, a time or a factor needs 1.
        minimum = 1 if info.field_name in AT_LEAST_ONE else 0
        if value < minimum:
            raise ValueError(f"{str(info.field_name).upper()} must be at least {minimum}")
        return value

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
