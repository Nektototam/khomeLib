from types import SimpleNamespace

from app.db import build_engine_kwargs, set_session_statement_timeout


def test_build_engine_kwargs_enables_postgres_fail_fast_settings() -> None:
    settings = SimpleNamespace(
        database_connect_timeout_seconds=2,
        database_statement_timeout_ms=3000,
    )

    engine_kwargs = build_engine_kwargs(
        settings,
        "postgresql+psycopg://khomelib:change-me@localhost:5432/khomelib",
    )

    assert engine_kwargs == {
        "future": True,
        "pool_pre_ping": True,
        "connect_args": {
            "connect_timeout": 2,
            "options": "-c statement_timeout=3000",
        },
    }


def test_build_engine_kwargs_keeps_non_postgres_simple() -> None:
    settings = SimpleNamespace(
        database_connect_timeout_seconds=2,
        database_statement_timeout_ms=3000,
    )

    engine_kwargs = build_engine_kwargs(settings, "sqlite:///./test.db")

    assert engine_kwargs == {
        "future": True,
        "pool_pre_ping": True,
    }


def test_set_session_statement_timeout_updates_postgres_session() -> None:
    statements: list[tuple[str, dict[str, str]]] = []

    class FakeBind:
        dialect = SimpleNamespace(name="postgresql")

    class FakeSession:
        def get_bind(self):
            return FakeBind()

        def execute(self, statement, params=None):
            statements.append((str(statement), params or {}))

    set_session_statement_timeout(FakeSession(), 30000)

    assert statements == [
        (
            "SELECT set_config('statement_timeout', :timeout_ms, false)",
            {"timeout_ms": "30000"},
        )
    ]


def test_set_session_statement_timeout_skips_non_postgres() -> None:
    class FakeBind:
        dialect = SimpleNamespace(name="sqlite")

    class FakeSession:
        def get_bind(self):
            return FakeBind()

        def execute(self, statement, params=None):
            raise AssertionError("execute should not be called for sqlite")

    set_session_statement_timeout(FakeSession(), 30000)