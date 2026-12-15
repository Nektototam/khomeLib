import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

# Ensure test collection does not fail if a developer's local .env still sets a
# removed provider before the autouse isolate_settings fixture runs.
os.environ["KHOMELIB_AI_CHAT_PROVIDER"] = "template"

from app.core.config import get_settings  # noqa: E402
from app.db import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.services import scan_queue, scan_worker  # noqa: E402


class FakeRedis:
    def __init__(self) -> None:
        self._items: list[tuple[str, str]] = []

    def rpush(self, key: str, value: str) -> int:
        self._items.append((key, value))
        return len(self._items)

    def lpop(self, key: str) -> str | None:
        if not self._items:
            return None
        queued_key, value = self._items.pop(0)
        assert queued_key == key
        return value

    def blpop(self, key: str, timeout: int = 0) -> tuple[str, str] | None:
        value = self.lpop(key)
        if value is None:
            return None
        return key, value

    def lrange(self, key: str, start: int, end: int) -> list[str]:
        values = [
            value for queued_key, value in self._items if queued_key == key
        ]
        if end == -1:
            return values[start:]
        return values[start:end + 1]


@pytest.fixture(autouse=True)
def isolate_settings(
    monkeypatch,
    tmp_path_factory: pytest.TempPathFactory,
) -> Generator[None, None, None]:
    runtime_data_dir = tmp_path_factory.mktemp("runtime-data")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "template")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL_FAST", "")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL_STRONG", "")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_TEMPERATURE", "0.2")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS", "2048")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_CONTEXT_BUDGET_CHARS", "32000")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_REASONING_EFFORT", "low")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_REASONING_MAX_TOKENS", "0")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_TIMEOUT_SECONDS", "15")
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "")
    monkeypatch.setenv("KHOMELIB_GEMINI_BASE_URL", "")
    monkeypatch.setenv("KHOMELIB_OPENAI_COMPATIBLE_BASE_URL", "")
    monkeypatch.setenv("KHOMELIB_OPENAI_COMPATIBLE_API_KEY", "")
    monkeypatch.setenv(
        "KHOMELIB_OPENROUTER_BASE_URL",
        "https://openrouter.ai/api/v1",
    )
    monkeypatch.setenv("KHOMELIB_OPENROUTER_API_KEY", "")
    monkeypatch.setenv("KHOMELIB_OPENROUTER_SITE_URL", "")
    monkeypatch.setenv("KHOMELIB_OPENROUTER_SITE_NAME", "")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER", "local-hash")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_MODEL", "local-hash-v2")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_TIMEOUT_SECONDS", "15")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_RERANK_PROVIDER", "none")
    monkeypatch.setenv(
        "KHOMELIB_SEMANTIC_RERANK_MODEL",
        "cohere/rerank-4-fast",
    )
    monkeypatch.setenv("KHOMELIB_SEMANTIC_RERANK_TIMEOUT_SECONDS", "15")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_RERANK_MAX_DOCUMENTS", "20")
    monkeypatch.setenv("KHOMELIB_RUNTIME_DATA_DIR", str(runtime_data_dir))
    monkeypatch.setenv("KHOMELIB_ADMIN_PASSWORD", "")
    monkeypatch.setenv("KHOMELIB_ALLOW_ANONYMOUS_DOWNLOADS", "false")
    monkeypatch.setenv("KHOMELIB_ALLOW_ANONYMOUS_OPDS", "false")
    monkeypatch.setenv("KHOMELIB_RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()
    try:
        yield
    finally:
        get_settings.cache_clear()


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        future=True,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    testing_session_local = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        future=True,
    )
    Base.metadata.create_all(bind=engine)
    session = testing_session_local()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def admin_client(db_session: Session) -> Generator[TestClient, None, None]:
    from app.services import auth as auth_service

    _, session_token = auth_service.register_user(db_session, "test-admin", "password123")

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        test_client.cookies.set(get_settings().session_cookie_name, session_token)
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def auth_client(db_session: Session) -> Generator[TestClient, None, None]:
    from app.services import auth as auth_service

    if not auth_service.has_any_registered_users(db_session):
        auth_service.register_user(db_session, "test-owner", "password123")
    _, session_token = auth_service.register_user(db_session, "test-member", "password123")

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        test_client.cookies.set(get_settings().session_cookie_name, session_token)
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def fake_scan_queue(monkeypatch) -> FakeRedis:
    fake_redis = FakeRedis()
    monkeypatch.setattr(scan_queue, "get_redis_client", lambda: fake_redis)
    return fake_redis


@pytest.fixture()
def fake_worker_queues(monkeypatch) -> FakeRedis:
    fake_redis = FakeRedis()
    monkeypatch.setattr(scan_queue, "get_redis_client", lambda: fake_redis)
    return fake_redis


@pytest.fixture()
def process_single_queued_scan(db_session: Session):
    def _process_single_queued_scan():
        payload = scan_queue.dequeue_scan_job(block=False)
        assert payload is not None
        return scan_worker.process_scan_payload(db_session, payload)

    return _process_single_queued_scan
