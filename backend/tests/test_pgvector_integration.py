from __future__ import annotations

import os

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.chunk_embedding import ChunkEmbedding
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.text_chunk import TextChunk
from app.schemas.search import SemanticSearchRequest
from app.services import semantic

pytestmark = pytest.mark.pg_integration

REVISION_ID = "20260404_0007"
SMOKE_ENV = "KHOMELIB_RUN_PG_SMOKE_TESTS"
DATABASE_ENV = "KHOMELIB_PG_TEST_DATABASE_URL"


def _smoke_enabled() -> bool:
    return os.getenv(SMOKE_ENV, "").strip() == "1"


def _database_url() -> str:
    return (
        os.getenv(DATABASE_ENV)
        or os.getenv("KHOMELIB_DATABASE_URL")
        or get_settings().database_url
    )


def _vector_literal(dimensions: int = 64) -> str:
    values = ["1"] + (["0"] * (dimensions - 1))
    return f"[{','.join(values)}]"


@pytest.mark.skipif(
    not _smoke_enabled(),
    reason=(
        "Live PostgreSQL smoke tests are disabled. "
        f"Set {SMOKE_ENV}=1 to run this test."
    ),
)
def test_pgvector_schema_and_semantic_search(monkeypatch) -> None:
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
            assert revision == REVISION_ID

            column_type = connection.execute(
                text(
                    """
                    SELECT format_type(a.atttypid, a.atttypmod)
                    FROM pg_attribute a
                    JOIN pg_class c ON a.attrelid = c.oid
                    JOIN pg_namespace n ON c.relnamespace = n.oid
                    WHERE n.nspname = 'public'
                      AND c.relname = 'chunk_embeddings'
                      AND a.attname = 'embedding'
                      AND a.attnum > 0
                      AND NOT a.attisdropped
                    """
                )
            ).scalar_one()
            assert column_type == "vector(64)"

            plan_lines = connection.execute(
                text(
                    "EXPLAIN SELECT chunk_id FROM chunk_embeddings "
                    f"ORDER BY embedding <=> '{_vector_literal()}'::vector LIMIT 5"
                )
            ).scalars().all()
            assert any("embedding <=>" in line for line in plan_lines)

            with Session(bind=connection, future=True) as session:
                query = "roadside zone artifacts"
                query_artifact = semantic.build_embeddings([query])[0]
                chunk_text = (
                    "Roadside zone artifacts and dangerous expeditions through the Zone."
                )

                item = ContentItem(
                    content_type="book",
                    title="Roadside Picnic PG Smoke",
                    summary="Мрачная интеллектуальная фантастика",
                    language="ru",
                    has_text=True,
                )
                session.add(item)
                session.flush()

                content_text = ContentText(
                    content_item_id=item.id,
                    extraction_method="pg-smoke",
                    language="ru",
                    full_text=chunk_text,
                    char_count=len(chunk_text),
                    token_estimate=len(chunk_text.split()),
                )
                session.add(content_text)
                session.flush()

                chunk = TextChunk(
                    content_text_id=content_text.id,
                    content_item_id=item.id,
                    chunk_index=0,
                    locator_json={"chunkIndex": 0},
                    chunk_text=chunk_text,
                    token_count=len(chunk_text.split()),
                    embedding_status="ready",
                )
                session.add(chunk)
                session.flush()

                session.add(
                    ChunkEmbedding(
                        chunk_id=chunk.id,
                        model_name=query_artifact.model_name,
                        embedding=query_artifact.vector,
                    )
                )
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
