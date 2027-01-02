from __future__ import annotations

import os

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.schemas.search import SemanticSearchRequest
from app.services import semantic

pytestmark = pytest.mark.pg_integration

SMOKE_ENV = "KHOMELIB_RUN_PG_SMOKE_TESTS"
REQUIRE_ENV = "KHOMELIB_REQUIRE_PG_SMOKE_TESTS"
DATABASE_ENV = "KHOMELIB_PG_TEST_DATABASE_URL"


def _smoke_enabled() -> bool:
    return os.getenv(SMOKE_ENV, "").strip() == "1"


def _smoke_required() -> bool:
    return os.getenv(REQUIRE_ENV, "").strip() == "1"


def _current_alembic_head() -> str:
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    heads = ScriptDirectory.from_config(Config("alembic.ini")).get_heads()
    assert len(heads) == 1, f"Expected a single Alembic head, got {heads}"
    return heads[0]


def _database_url() -> str:
    return (
        os.getenv(DATABASE_ENV)
        or os.getenv("KHOMELIB_DATABASE_URL")
        or get_settings().database_url
    )


@pytest.mark.skipif(
    not (_smoke_enabled() or _smoke_required()),
    reason=(
        "Live PostgreSQL smoke tests are disabled. "
        f"Set {SMOKE_ENV}=1 to run this test."
    ),
)
def test_postgres_semantic_search_on_content_items(monkeypatch) -> None:
    database_url = _database_url()
    assert database_url.startswith("postgresql"), (
        "PG smoke test requires a PostgreSQL SQLAlchemy URL via "
        f"{DATABASE_ENV} or KHOMELIB_DATABASE_URL."
    )

    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER", "local-hash")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_MODEL", semantic.LOCAL_HASH_FALLBACK_MODEL)
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS", "64")
    get_settings.cache_clear()

    engine = create_engine(database_url, future=True)
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            revision = connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()
            expected_revision = _current_alembic_head()
            assert revision == expected_revision, (
                f"PG smoke test requires alembic head {expected_revision}, "
                f"found {revision}. Run alembic upgrade head."
            )

            with Session(bind=connection, future=True) as session:
                query = "roadside zone artifacts"
                item = ContentItem(
                    content_type="book",
                    title="Roadside Picnic PG Smoke",
                    summary="Мрачная интеллектуальная фантастика",
                    searchable_metadata_text="Roadside zone artifacts and dangerous expeditions through the Zone.",
                    language="ru",
                    has_text=True,
                )
                session.add(item)
                session.flush()

                response = semantic.semantic_search(
                    session,
                    SemanticSearchRequest(
                        query=query,
                        filters={"contentType": ["book"]},
                        limit=5,
                    ),
                )

                assert response.total >= 1
                assert response.items[0].title == item.title
                assert response.items[0].content_item_id == item.id
                assert response.items[0].semantic_score > 0
        finally:
            transaction.rollback()
            engine.dispose()
            get_settings.cache_clear()
