from types import SimpleNamespace

from app.db import build_engine_kwargs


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