from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

EMBEDDING_DIMENSIONS_REVISION_20260404_0007 = 64


class Settings(BaseSettings):
    app_name: str = Field(default="khomeLib API", alias="KHOMELIB_APP_NAME")
    env: str = Field(default="development", alias="KHOMELIB_ENV")
    debug: bool = Field(default=False, alias="KHOMELIB_DEBUG")
    api_prefix: str = Field(default="/api/v1", alias="KHOMELIB_API_PREFIX")
    database_url: str = Field(
        default="postgresql+psycopg://khomelib:change-me@localhost:5432/khomelib",
        alias="KHOMELIB_DATABASE_URL",
    )
    redis_url: str = Field(default="redis://localhost:6379/0", alias="KHOMELIB_REDIS_URL")
    scan_queue_name: str = Field(
        default="khomelib:scan-jobs",
        alias="KHOMELIB_SCAN_QUEUE_NAME",
    )
    embedding_queue_name: str = Field(
        default="khomelib:embedding-jobs",
        alias="KHOMELIB_EMBEDDING_QUEUE_NAME",
    )
    worker_poll_timeout_seconds: int = Field(
        default=5,
        alias="KHOMELIB_WORKER_POLL_TIMEOUT_SECONDS",
        ge=1,
    )
    # "local-hash": lexical CRC32-based hashing (fast, no GPU required, not true semantic).
    # "ollama": true semantic embeddings via Ollama (requires running Ollama service).
    semantic_embedding_provider: Literal["local-hash", "ollama"] = Field(
        default="local-hash",
        alias="KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER",
    )
    semantic_embedding_model: str = Field(
        default="local-hash-v2",
        alias="KHOMELIB_SEMANTIC_EMBEDDING_MODEL",
    )
    semantic_embedding_dimensions: int = Field(
        default=EMBEDDING_DIMENSIONS_REVISION_20260404_0007,
        alias="KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS",
        ge=8,
    )
    semantic_embedding_timeout_seconds: int = Field(
        default=15,
        alias="KHOMELIB_SEMANTIC_EMBEDDING_TIMEOUT_SECONDS",
        ge=1,
    )
    vector_backend: Literal["pgvector", "python", "json"] = Field(
        default="pgvector",
        alias="KHOMELIB_VECTOR_BACKEND",
    )
    ollama_base_url: str = Field(
        default="http://localhost:11434", alias="KHOMELIB_OLLAMA_BASE_URL"
    )
    # Admin HTTP Basic Auth. Set KHOMELIB_ADMIN_PASSWORD to enable; empty string disables auth.
    admin_username: str = Field(default="admin", alias="KHOMELIB_ADMIN_USERNAME")
    admin_password: str = Field(default="", alias="KHOMELIB_ADMIN_PASSWORD")

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[3] / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_semantic_runtime(self) -> "Settings":
        if self.semantic_embedding_dimensions != EMBEDDING_DIMENSIONS_REVISION_20260404_0007:
            raise ValueError(
                "KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS must remain 64 for revision "
                "20260404_0007. Update the pgvector migration and ORM model before "
                "changing embedding dimensions."
            )
        return self

    @property
    def resolved_vector_backend(self) -> Literal["pgvector", "python"]:
        if self.vector_backend == "json":
            return "python"
        return self.vector_backend


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
