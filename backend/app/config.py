from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    host: str = "0.0.0.0"
    port: int = 8000
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    database_path: str = str(BASE_DIR / "data" / "twiggy_genie.db")
    dataset_dir: str = str(BASE_DIR.parent / "dataset" / "twiggy_genie_v1")

    llm_provider: str = "gemini"  # "gemini" | "openai_compatible"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"

    openai_compat_api_key: str = ""
    openai_compat_base_url: str = "https://api.groq.com/openai/v1"
    openai_compat_model: str = "llama-3.3-70b-versatile"

    order_step_seconds: int = 12
    confirmation_ttl_seconds: int = 300
    high_value_threshold: int = 2000

    @property
    def cors_origin_list(self) -> list[str]:
        raw = self.cors_origins.strip()
        if raw == "*":
            return ["*"]
        return [o.strip() for o in raw.split(",") if o.strip()]

    @property
    def resolved_db_path(self) -> Path:
        p = Path(self.database_path)
        if not p.is_absolute():
            p = (BASE_DIR / p).resolve()
        return p

    @property
    def resolved_dataset_dir(self) -> Path:
        p = Path(self.dataset_dir)
        if not p.is_absolute():
            p = (BASE_DIR / p).resolve()
        return p


settings = Settings()
