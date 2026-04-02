from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import ChunkEmbedding, ContentItem, ContentText, TextChunk
from app.services import semantic


def _seed_semantic_item(
    db_session: Session,
    *,
    title: str,
    summary: str,
    chunk_text: str,
    language: str = "ru",
) -> ContentItem:
    item = ContentItem(
        content_type="book",
        title=title,
        summary=summary,
        language=language,
        has_text=True,
    )
    db_session.add(item)
    db_session.flush()
    content_text = ContentText(
        content_item_id=item.id,
        extraction_method="test",
        language=language,
        full_text=chunk_text,
        char_count=len(chunk_text),
        token_estimate=len(chunk_text.split()),
    )
    db_session.add(content_text)
    db_session.flush()
    db_session.add(
        TextChunk(
            content_text_id=content_text.id,
            content_item_id=item.id,
            chunk_index=0,
            locator_json={"chunkIndex": 0},
            chunk_text=chunk_text,
            token_count=len(chunk_text.split()),
            embedding_status="pending",
        )
    )
    db_session.commit()
    db_session.refresh(item)
    return item


def test_semantic_search_returns_ranked_result(
    client,
    db_session: Session,
    fake_embedding_queue,
    process_single_queued_embedding,
) -> None:
    _seed_semantic_item(
        db_session,
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        chunk_text="Мрачная интеллектуальная фантастика о зоне, артефактах и опасных экспедициях.",
    )
    _seed_semantic_item(
        db_session,
        title="Stoic Notes",
        summary="Практики стоицизма",
        chunk_text="Практические заметки о дисциплине, добродетели и спокойствии.",
    )

    backfill = client.post("/api/v1/admin/embeddings/backfill", json={"limit": 10})
    assert backfill.status_code == 202
    assert backfill.json()["chunk_count"] == 2
    assert process_single_queued_embedding() == 2

    response = client.post(
        "/api/v1/search/semantic",
        json={
            "query": "мрачное интеллектуальное чтение про опасные артефакты",
            "filters": {"contentType": ["book"]},
            "limit": 5,
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] >= 1
    assert payload["items"][0]["title"] == "Roadside Picnic"
    assert payload["items"][0]["semantic_score"] > 0
    assert payload["items"][0]["chunk_id"] is not None


def test_ai_chat_library_uses_retrieval_backed_sources(
    client,
    db_session: Session,
    fake_embedding_queue,
    process_single_queued_embedding,
) -> None:
    item = _seed_semantic_item(
        db_session,
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        chunk_text="Роман о зоне, странных артефактах и рискованных вылазках.",
    )

    backfill = client.post("/api/v1/admin/embeddings/backfill", json={"limit": 10})
    assert backfill.status_code == 202
    assert process_single_queued_embedding() == 1

    response = client.post(
        "/api/v1/ai/chat/library",
        json={
            "message": "что почитать про зону и артефакты?",
            "filters": {"contentType": ["book"]},
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert "смыслово близкие материалы" in payload["content"]
    assert len(payload["sources"]) == 1
    assert payload["sources"][0]["content_item_id"] == str(item.id)
    assert payload["sources"][0]["chunk_id"] is not None
    assert payload["sources"][0]["semantic_score"] is not None


def test_ai_chat_library_falls_back_to_metadata_when_embeddings_missing(
    client,
    db_session: Session,
) -> None:
    item = ContentItem(
        content_type="book",
        title="Stoicism",
        summary="Книга о стоицизме",
        language="ru",
        has_text=False,
    )
    db_session.add(item)
    db_session.commit()

    response = client.post(
        "/api/v1/ai/chat/library",
        json={"message": "стоицизм", "filters": {"contentType": ["book"]}},
    )
    assert response.status_code == 200
    payload = response.json()
    assert "смыслово близкие материалы" not in payload["content"]
    assert len(payload["sources"]) == 1
    assert payload["sources"][0]["chunk_id"] is None


def test_embedding_backfill_refreshes_stale_embeddings_for_new_model(
    client,
    db_session: Session,
    fake_embedding_queue,
) -> None:
    _seed_semantic_item(
        db_session,
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        chunk_text="Роман о зоне и артефактах.",
    )
    chunk = db_session.scalar(select(TextChunk))
    assert chunk is not None
    db_session.add(
        ChunkEmbedding(
            chunk_id=chunk.id,
            model_name="local-hash-v1",
            embedding_json=[0.1, 0.2, 0.3],
        )
    )
    chunk.embedding_status = "ready"
    db_session.commit()

    backfill = client.post("/api/v1/admin/embeddings/backfill", json={"limit": 10})
    assert backfill.status_code == 202
    assert backfill.json()["chunk_count"] == 1


def test_embedding_builder_uses_ollama_provider_when_configured(
    client,
    db_session: Session,
    fake_embedding_queue,
    process_single_queued_embedding,
    monkeypatch,
) -> None:
    _seed_semantic_item(
        db_session,
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        chunk_text="Роман о зоне и артефактах.",
    )
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER", "ollama")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_MODEL", "nomic-embed-text")
    monkeypatch.setattr(
        semantic,
        "_embed_with_ollama",
        lambda texts: [[0.2182178902359924, 0.4364357804719848, 0.8728715609439696] for _ in texts],
    )
    get_settings.cache_clear()

    try:
        backfill = client.post("/api/v1/admin/embeddings/backfill", json={"limit": 10})
        assert backfill.status_code == 202
        assert process_single_queued_embedding() == 1

        chunk = db_session.scalar(select(TextChunk))
        assert chunk is not None
        embedding = db_session.get(ChunkEmbedding, chunk.id)
        assert embedding is not None
        assert embedding.model_name == "ollama:nomic-embed-text"
        assert embedding.embedding_json == [
            0.2182178902359924,
            0.4364357804719848,
            0.8728715609439696,
        ]
    finally:
        get_settings.cache_clear()


def test_embedding_builder_falls_back_to_local_hash_when_ollama_is_unavailable(
    client,
    db_session: Session,
    fake_embedding_queue,
    process_single_queued_embedding,
    monkeypatch,
) -> None:
    _seed_semantic_item(
        db_session,
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        chunk_text="Роман о зоне и артефактах.",
    )
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER", "ollama")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_MODEL", "nomic-embed-text")

    def _raise_provider_error(texts: list[str]) -> list[list[float]]:
        raise semantic.SemanticEmbeddingProviderError("ollama offline")

    monkeypatch.setattr(semantic, "_embed_with_ollama", _raise_provider_error)
    get_settings.cache_clear()

    try:
        backfill = client.post("/api/v1/admin/embeddings/backfill", json={"limit": 10})
        assert backfill.status_code == 202
        assert process_single_queued_embedding() == 1

        chunk = db_session.scalar(select(TextChunk))
        assert chunk is not None
        embedding = db_session.get(ChunkEmbedding, chunk.id)
        assert embedding is not None
        assert embedding.model_name == semantic.LOCAL_HASH_FALLBACK_MODEL
    finally:
        get_settings.cache_clear()