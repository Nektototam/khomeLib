from __future__ import annotations

import pytest

from app.core.config import get_settings
from app.services import semantic


class _FakeDialect:
    def __init__(self, name: str) -> None:
        self.name = name


class _FakeBind:
    def __init__(self, dialect_name: str) -> None:
        self.dialect = _FakeDialect(dialect_name)


class _FakeSession:
    def __init__(self, dialect_name: str) -> None:
        self._bind = _FakeBind(dialect_name)

    def get_bind(self) -> _FakeBind:
        return self._bind


@pytest.fixture(autouse=True)
def clear_settings_cache(monkeypatch):
    yield
    get_settings.cache_clear()
    monkeypatch.delenv("KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS", raising=False)
    monkeypatch.delenv("KHOMELIB_VECTOR_BACKEND", raising=False)
    semantic._LEGACY_VECTOR_BACKEND_WARNING_EMITTED = False


def test_settings_reject_non_64_embedding_dimensions(monkeypatch) -> None:
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS", "128")

    with pytest.raises(ValueError, match="must remain 64"):
        get_settings()


def test_settings_resolve_legacy_json_backend_to_python(monkeypatch) -> None:
    monkeypatch.setenv("KHOMELIB_VECTOR_BACKEND", "json")

    settings = get_settings()

    assert settings.vector_backend == "json"
    assert settings.resolved_vector_backend == "python"


def test_should_use_native_pgvector_respects_backend_setting(monkeypatch) -> None:
    pg_session = _FakeSession("postgresql")

    monkeypatch.setenv("KHOMELIB_VECTOR_BACKEND", "pgvector")
    assert semantic.should_use_native_pgvector(pg_session) is True

    get_settings.cache_clear()
    monkeypatch.setenv("KHOMELIB_VECTOR_BACKEND", "python")
    assert semantic.should_use_native_pgvector(pg_session) is False


def test_should_use_native_pgvector_is_disabled_off_postgresql(monkeypatch) -> None:
    monkeypatch.setenv("KHOMELIB_VECTOR_BACKEND", "pgvector")

    assert semantic.should_use_native_pgvector(_FakeSession("sqlite")) is False
