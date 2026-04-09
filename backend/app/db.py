from collections.abc import Generator
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import Settings, get_settings


def build_engine_kwargs(settings: Settings, database_url: str | URL) -> dict[str, Any]:
    url = make_url(str(database_url))
    engine_kwargs: dict[str, Any] = {
        "future": True,
        "pool_pre_ping": True,
    }

    if url.get_backend_name() == "postgresql":
        engine_kwargs["connect_args"] = {
            "connect_timeout": settings.database_connect_timeout_seconds,
            "options": (
                f"-c statement_timeout={settings.database_statement_timeout_ms}"
            ),
        }

    return engine_kwargs


settings = get_settings()
engine = create_engine(
    settings.database_url,
    **build_engine_kwargs(settings, settings.database_url),
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


class Base(DeclarativeBase):
    pass


def set_session_statement_timeout(db: Session, timeout_ms: int) -> None:
    bind = db.get_bind()
    if bind is None or bind.dialect.name != "postgresql":
        return

    db.execute(
        text("SELECT set_config('statement_timeout', :timeout_ms, false)"),
        {"timeout_ms": str(timeout_ms)},
    )


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
