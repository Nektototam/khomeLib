from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = Field(default="khomeLib API", alias="KHOMELIB_APP_NAME")
    env: str = Field(default="development", alias="KHOMELIB_ENV")
    debug: bool = Field(default=True, alias="KHOMELIB_DEBUG")
    api_prefix: str = Field(default="/api/v1", alias="KHOMELIB_API_PREFIX")
    database_url: str = Field(
        default="postgresql+psycopg://khomelib:change-me@localhost:5432/khomelib",
        alias="KHOMELIB_DATABASE_URL",
    )
    redis_url: str = Field(default="redis://localhost:6379/0", alias="KHOMELIB_REDIS_URL")
    vector_backend: str = Field(default="pgvector", alias="KHOMELIB_VECTOR_BACKEND")
    ollama_base_url: str = Field(
        default="http://localhost:11434", alias="KHOMELIB_OLLAMA_BASE_URL"
    )

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[3] / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
