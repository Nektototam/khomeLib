import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

EMBEDDING_DIMENSIONS_REVISION_20260404_0007 = 64


class Settings(BaseSettings):
    app_name: str = Field(default="Аристотель API", alias="KHOMELIB_APP_NAME")
    env: str = Field(default="development", alias="KHOMELIB_ENV")
    debug: bool = Field(default=False, alias="KHOMELIB_DEBUG")
    api_prefix: str = Field(default="/api/v1", alias="KHOMELIB_API_PREFIX")
    database_url: str = Field(
        default="postgresql+psycopg://khomelib:change-me@127.0.0.1:5432/khomelib",
        alias="KHOMELIB_DATABASE_URL",
    )
    database_connect_timeout_seconds: int = Field(
        default=2,
        alias="KHOMELIB_DATABASE_CONNECT_TIMEOUT_SECONDS",
        gt=0,
    )
    database_statement_timeout_ms: int = Field(
        default=3000,
        alias="KHOMELIB_DATABASE_STATEMENT_TIMEOUT_MS",
        gt=0,
    )
    scan_database_statement_timeout_ms: int = Field(
        default=30000,
        alias="KHOMELIB_SCAN_DATABASE_STATEMENT_TIMEOUT_MS",
        gt=0,
    )
    redis_url: str = Field(default="redis://localhost:6379/0", alias="KHOMELIB_REDIS_URL")
    redis_socket_connect_timeout_seconds: float = Field(
        default=1.0,
        alias="KHOMELIB_REDIS_SOCKET_CONNECT_TIMEOUT_SECONDS",
        gt=0,
    )
    redis_socket_timeout_seconds: float = Field(
        default=1.0,
        alias="KHOMELIB_REDIS_SOCKET_TIMEOUT_SECONDS",
        gt=0,
    )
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
    scan_job_initial_progress_grace_seconds: int = Field(
        default=120,
        alias="KHOMELIB_SCAN_JOB_INITIAL_PROGRESS_GRACE_SECONDS",
        ge=5,
    )
    scan_job_stale_after_seconds: int = Field(
        default=600,
        alias="KHOMELIB_SCAN_JOB_STALE_AFTER_SECONDS",
        ge=30,
    )
    scan_job_queue_orphan_grace_seconds: int = Field(
        default=30,
        alias="KHOMELIB_SCAN_JOB_QUEUE_ORPHAN_GRACE_SECONDS",
        ge=5,
    )
    scan_job_control_ack_grace_seconds: int = Field(
        default=60,
        alias="KHOMELIB_SCAN_JOB_CONTROL_ACK_GRACE_SECONDS",
        ge=5,
    )
    # "local-hash": lexical CRC32-based hashing (fast, no GPU required, not true semantic).
    # "ollama": true semantic embeddings via Ollama (requires running Ollama service).
    semantic_embedding_provider: Literal["local-hash", "ollama", "nekto"] = Field(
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
    conversation_cache_ttl_minutes: int = Field(
        default=45,
        alias="KHOMELIB_CONVERSATION_CACHE_TTL_MINUTES",
        ge=1,
    )
    vector_backend: Literal["pgvector", "python", "json"] = Field(
        default="pgvector",
        alias="KHOMELIB_VECTOR_BACKEND",
    )
    ollama_base_url: str = Field(
        default="http://localhost:11434", alias="KHOMELIB_OLLAMA_BASE_URL"
    )
    openrouter_base_url: str = Field(
        default="https://openrouter.ai/api/v1",
        alias="KHOMELIB_OPENROUTER_BASE_URL",
    )
    openrouter_api_key: str = Field(
        default="",
        alias="KHOMELIB_OPENROUTER_API_KEY",
    )
    openrouter_site_url: str = Field(
        default="",
        alias="KHOMELIB_OPENROUTER_SITE_URL",
    )
    openrouter_site_name: str = Field(
        default="",
        alias="KHOMELIB_OPENROUTER_SITE_NAME",
    )
    nekto_ai_base_url: str = Field(
        default="http://localhost:8100",
        alias="KHOMELIB_NEKTO_AI_BASE_URL",
    )
    nekto_ai_api_key: str = Field(
        default="dev-key",
        alias="KHOMELIB_NEKTO_AI_API_KEY",
    )
    gemini_api_key: str = Field(
        default="",
        alias="KHOMELIB_GEMINI_API_KEY",
    )
    gemini_base_url: str = Field(
        default="",
        alias="KHOMELIB_GEMINI_BASE_URL",
    )
    openai_compatible_base_url: str = Field(
        default="",
        alias="KHOMELIB_OPENAI_COMPATIBLE_BASE_URL",
    )
    openai_compatible_api_key: str = Field(
        default="",
        alias="KHOMELIB_OPENAI_COMPATIBLE_API_KEY",
    )
    pasparto_base_url: str = Field(
        default="",
        alias="KHOMELIB_PASPARTO_BASE_URL",
    )
    pasparto_api_key: str = Field(
        default="",
        alias="KHOMELIB_PASPARTO_API_KEY",
    )
    pasparto_web_url: str = Field(
        default="",
        alias="KHOMELIB_PASPARTO_WEB_URL",
    )
    pasparto_sso_timeout_seconds: float = Field(
        default=10.0,
        alias="KHOMELIB_PASPARTO_SSO_TIMEOUT_SECONDS",
        gt=0,
    )
    pasparto_sso_default_username: str = Field(
        default="",
        alias="KHOMELIB_PASPARTO_SSO_DEFAULT_USERNAME",
    )
    ai_chat_provider: Literal["template", "gemini", "openai_compatible"] = Field(
        default="template",
        alias="KHOMELIB_AI_CHAT_PROVIDER",
    )
    ai_chat_model: str = Field(
        default="gemini-3.5-flash-lite",
        alias="KHOMELIB_AI_CHAT_MODEL",
    )
    ai_chat_model_fast: str = Field(
        default="",
        alias="KHOMELIB_AI_CHAT_MODEL_FAST",
    )
    ai_chat_model_strong: str = Field(
        default="",
        alias="KHOMELIB_AI_CHAT_MODEL_STRONG",
    )
    ai_chat_temperature: float = Field(
        default=0.2,
        alias="KHOMELIB_AI_CHAT_TEMPERATURE",
        ge=0.0,
        le=2.0,
    )
    ai_chat_max_output_tokens: int = Field(
        default=2048,
        alias="KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS",
        ge=1,
    )
    ai_chat_context_budget_chars: int = Field(
        default=32000,
        alias="KHOMELIB_AI_CHAT_CONTEXT_BUDGET_CHARS",
        ge=1000,
    )
    ai_chat_reasoning_effort: Literal[
        "none",
        "minimal",
        "low",
        "medium",
        "high",
        "xhigh",
    ] = Field(
        default="low",
        alias="KHOMELIB_AI_CHAT_REASONING_EFFORT",
    )
    ai_chat_reasoning_max_tokens: int = Field(
        default=0,
        alias="KHOMELIB_AI_CHAT_REASONING_MAX_TOKENS",
        ge=0,
    )
    ai_chat_timeout_seconds: int = Field(
        default=120,
        alias="KHOMELIB_AI_CHAT_TIMEOUT_SECONDS",
        ge=1,
    )
    semantic_rerank_provider: Literal["none", "openrouter"] = Field(
        default="none",
        alias="KHOMELIB_SEMANTIC_RERANK_PROVIDER",
    )
    semantic_rerank_model: str = Field(
        default="cohere/rerank-4-fast",
        alias="KHOMELIB_SEMANTIC_RERANK_MODEL",
    )
    semantic_rerank_timeout_seconds: int = Field(
        default=15,
        alias="KHOMELIB_SEMANTIC_RERANK_TIMEOUT_SECONDS",
        ge=1,
    )
    semantic_rerank_max_documents: int = Field(
        default=20,
        alias="KHOMELIB_SEMANTIC_RERANK_MAX_DOCUMENTS",
        ge=2,
    )
    session_cookie_name: str = Field(
        default="khomelib_session",
        alias="KHOMELIB_SESSION_COOKIE_NAME",
    )
    session_ttl_hours: int = Field(
        default=24 * 30,
        alias="KHOMELIB_SESSION_TTL_HOURS",
        ge=1,
    )
    session_secure: bool = Field(
        default=False,
        alias="KHOMELIB_SESSION_SECURE",
    )
    session_samesite: Literal["lax", "strict", "none"] = Field(
        default="lax",
        alias="KHOMELIB_SESSION_SAMESITE",
    )
    # Admin HTTP Basic fallback. Set KHOMELIB_ADMIN_PASSWORD to enable Basic fallback
    # for operator bootstrap/recovery flows; empty string disables the Basic fallback,
    # but does not disable session-backed admin protection.
    admin_username: str = Field(default="admin", alias="KHOMELIB_ADMIN_USERNAME")
    admin_password: str = Field(default="", alias="KHOMELIB_ADMIN_PASSWORD")
    allow_anonymous_downloads: bool = Field(
        default=False,
        alias="KHOMELIB_ALLOW_ANONYMOUS_DOWNLOADS",
    )
    allow_anonymous_opds: bool = Field(
        default=False,
        alias="KHOMELIB_ALLOW_ANONYMOUS_OPDS",
    )
    runtime_data_dir: Path = Field(
        default=Path("data/runtime"),
        alias="KHOMELIB_RUNTIME_DATA_DIR",
    )
    database_backup_dir: Path = Field(
        default=Path("data/runtime/db-backups"),
        alias="KHOMELIB_DATABASE_BACKUP_DIR",
    )
    export_cache_dir: Path = Field(
        default=Path("data/runtime/exports"),
        alias="KHOMELIB_EXPORT_CACHE_DIR",
    )
    export_converter_command: str = Field(
        default="ebook-convert",
        alias="KHOMELIB_EXPORT_CONVERTER_COMMAND",
    )
    export_conversion_timeout_seconds: int = Field(
        default=15,
        alias="KHOMELIB_EXPORT_CONVERSION_TIMEOUT_SECONDS",
        ge=1,
    )
    tts_enabled: bool = Field(
        default=False,
        alias="KHOMELIB_TTS_ENABLED",
    )
    google_tts_api_key: str = Field(
        default="",
        validation_alias=AliasChoices("KHOMELIB_GOOGLE_TTS_API_KEY", "GOOGLE_TTS_API_KEY"),
    )
    tts_cache_dir: Path = Field(
        default=Path("data/runtime/tts"),
        alias="KHOMELIB_TTS_CACHE_DIR",
    )
    tts_monthly_char_limit: int = Field(
        default=950_000,
        alias="KHOMELIB_TTS_MONTHLY_CHAR_LIMIT",
        ge=1,
    )
    tts_voices_cache_ttl_seconds: int = Field(
        default=86_400,
        alias="KHOMELIB_TTS_VOICES_CACHE_TTL_SECONDS",
        ge=60,
    )
    tts_ffmpeg_command: str = Field(
        default="ffmpeg",
        alias="KHOMELIB_TTS_FFMPEG_COMMAND",
    )
    log_dir: Path = Field(default=Path("logs"), alias="KHOMELIB_LOG_DIR")
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = Field(
        default="INFO",
        alias="KHOMELIB_LOG_LEVEL",
    )
    log_max_bytes: int = Field(
        default=5 * 1024 * 1024,
        alias="KHOMELIB_LOG_MAX_BYTES",
        ge=1024,
    )
    log_backup_count: int = Field(
        default=5,
        alias="KHOMELIB_LOG_BACKUP_COUNT",
        ge=1,
    )
    rate_limit_enabled: bool = Field(
        default=True,
        alias="KHOMELIB_RATE_LIMIT_ENABLED",
    )
    rate_limit_auth_requests: int = Field(
        default=20,
        alias="KHOMELIB_RATE_LIMIT_AUTH_REQUESTS",
        ge=1,
    )
    rate_limit_auth_window_seconds: int = Field(
        default=60,
        alias="KHOMELIB_RATE_LIMIT_AUTH_WINDOW_SECONDS",
        ge=1,
    )
    rate_limit_ai_requests: int = Field(
        default=30,
        alias="KHOMELIB_RATE_LIMIT_AI_REQUESTS",
        ge=1,
    )
    rate_limit_ai_window_seconds: int = Field(
        default=60,
        alias="KHOMELIB_RATE_LIMIT_AI_WINDOW_SECONDS",
        ge=1,
    )
    rate_limit_search_requests: int = Field(
        default=60,
        alias="KHOMELIB_RATE_LIMIT_SEARCH_REQUESTS",
        ge=1,
    )
    rate_limit_search_window_seconds: int = Field(
        default=60,
        alias="KHOMELIB_RATE_LIMIT_SEARCH_WINDOW_SECONDS",
        ge=1,
    )
    rate_limit_export_requests: int = Field(
        default=10,
        alias="KHOMELIB_RATE_LIMIT_EXPORT_REQUESTS",
        ge=1,
    )
    rate_limit_export_window_seconds: int = Field(
        default=60,
        alias="KHOMELIB_RATE_LIMIT_EXPORT_WINDOW_SECONDS",
        ge=1,
    )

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
        if not self.google_tts_api_key.strip():
            fallback_tts_key = os.environ.get("GOOGLE_TTS_API_KEY", "").strip()
            if fallback_tts_key:
                self.google_tts_api_key = fallback_tts_key
        return self

    @property
    def resolved_vector_backend(self) -> Literal["pgvector", "python"]:
        if self.vector_backend == "json":
            return "python"
        return self.vector_backend

    @property
    def resolved_log_dir(self) -> Path:
        if self.log_dir.is_absolute():
            return self.log_dir
        return Path(__file__).resolve().parents[2] / self.log_dir

    @property
    def resolved_runtime_data_dir(self) -> Path:
        if self.runtime_data_dir.is_absolute():
            return self.runtime_data_dir
        return Path(__file__).resolve().parents[3] / self.runtime_data_dir

    @property
    def resolved_database_backup_dir(self) -> Path:
        if self.database_backup_dir.is_absolute():
            return self.database_backup_dir
        return Path(__file__).resolve().parents[3] / self.database_backup_dir

    @property
    def resolved_export_cache_dir(self) -> Path:
        if self.export_cache_dir.is_absolute():
            return self.export_cache_dir
        return Path(__file__).resolve().parents[3] / self.export_cache_dir

    @property
    def resolved_tts_cache_dir(self) -> Path:
        if self.tts_cache_dir.is_absolute():
            return self.tts_cache_dir
        return Path(__file__).resolve().parents[3] / self.tts_cache_dir

    @property
    def is_tts_configured(self) -> bool:
        return self.tts_enabled and bool(self.google_tts_api_key.strip())

    @property
    def pasparto_sso_enabled(self) -> bool:
        return bool(self.pasparto_base_url.strip() and self.pasparto_api_key.strip())

    @property
    def pasparto_web_url_normalized(self) -> str | None:
        return self.pasparto_web_url.strip().rstrip("/") or None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
