from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import ContentFile, ContentItem, ContentText, StorageRoot
from app.services import semantic


def _seed_semantic_item(
    db_session: Session,
    *,
    title: str,
    summary: str,
    searchable_text: str,
    language: str = "ru",
) -> ContentItem:
    storage_root = StorageRoot(
        name=f"Root {title}",
        source_type="nas",
        root_path=rf"\\nas\{title}",
    )
    db_session.add(storage_root)
    db_session.flush()

    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title=title,
        summary=summary,
        searchable_metadata_text=searchable_text,
        language=language,
        has_text=True,
    )
    db_session.add(item)
    db_session.flush()

    content_file = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path=f"{title.casefold().replace(' ', '-')}.fb2",
        file_name=f"{title.casefold().replace(' ', '-')}.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_primary=True,
        is_available=True,
        extract_status="indexed",
    )
    db_session.add(content_file)
    db_session.flush()

    db_session.add(
        ContentText(
            content_item_id=item.id,
            source_file_id=content_file.id,
            extraction_method="test",
            language=language,
            full_text=None,
            char_count=len(searchable_text),
            token_estimate=len(searchable_text.split()),
        )
    )
    db_session.commit()
    db_session.refresh(item)
    return item


def test_semantic_search_returns_ranked_result(
    auth_client,
    db_session: Session,
) -> None:
    _seed_semantic_item(
        db_session,
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        searchable_text=(
            "Мрачная интеллектуальная фантастика о зоне, "
            "артефактах и опасных экспедициях."
        ),
    )
    _seed_semantic_item(
        db_session,
        title="Stoic Notes",
        summary="Практики стоицизма",
        searchable_text=(
            "Практические заметки о дисциплине, "
            "добродетели и спокойствии."
        ),
    )

    response = auth_client.post(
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


def test_ai_chat_library_uses_semantic_sources(
    auth_client,
    db_session: Session,
) -> None:
    item = _seed_semantic_item(
        db_session,
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        searchable_text=(
            "Роман о зоне, странных артефактах "
            "и рискованных вылазках."
        ),
    )

    response = auth_client.post(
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
    assert payload["sources"][0]["semantic_score"] is not None


def test_ai_chat_library_falls_back_to_metadata_when_semantic_hits_missing(
    auth_client,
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

    response = auth_client.post(
        "/api/v1/ai/chat/library",
        json={"message": "стоицизм", "filters": {"contentType": ["book"]}},
    )
    assert response.status_code == 200
    payload = response.json()
    assert len(payload["sources"]) == 1
    assert payload["sources"][0]["content_item_id"] == str(item.id)


def test_embedding_backfill_endpoint_is_disabled(admin_client) -> None:
    response = admin_client.post(
        "/api/v1/admin/embeddings/backfill",
        json={"limit": 10},
    )
    assert response.status_code == 202
    assert response.json() == {"status": "disabled", "item_count": 0}


def test_embedding_builder_uses_ollama_provider_when_configured(
    monkeypatch,
) -> None:
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER", "ollama")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_MODEL", "nomic-embed-text")
    monkeypatch.setattr(
        semantic,
        "_embed_with_ollama",
        lambda texts: [[0.2182178902359924] + [0.0] * 63 for _ in texts],
    )
    get_settings.cache_clear()

    try:
        artifacts = semantic.build_embeddings(["roadside picnic"])
        assert len(artifacts) == 1
        assert artifacts[0].model_name == "ollama:nomic-embed-text"
        assert abs(artifacts[0].vector[0] - 0.2182178902359924) < 1e-5
        assert artifacts[0].vector[1:] == [0.0] * 63
    finally:
        get_settings.cache_clear()


def test_embedding_builder_falls_back_to_local_hash_when_ollama_is_unavailable(
    monkeypatch,
) -> None:
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER", "ollama")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_MODEL", "nomic-embed-text")

    def _raise_provider_error(texts: list[str]) -> list[list[float]]:
        raise semantic.SemanticEmbeddingProviderError("ollama offline")

    monkeypatch.setattr(semantic, "_embed_with_ollama", _raise_provider_error)
    get_settings.cache_clear()

    try:
        artifacts = semantic.build_embeddings(["roadside picnic"])
        assert len(artifacts) == 1
        assert artifacts[0].model_name == semantic.LOCAL_HASH_FALLBACK_MODEL
    finally:
        get_settings.cache_clear()


def test_semantic_search_uses_openrouter_rerank_when_configured(
    monkeypatch,
    auth_client,
    db_session: Session,
) -> None:
    _seed_semantic_item(
        db_session,
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        searchable_text="Роман о зоне, артефактах и опасных вылазках.",
    )
    _seed_semantic_item(
        db_session,
        title="Stoic Notes",
        summary="Практики стоицизма",
        searchable_text=(
            "Практические заметки о дисциплине, "
            "добродетели и спокойствии."
        ),
    )

    def _prefer_second_hit(
        *,
        query: str,
        hits: list[semantic.RetrievalHit],
    ) -> list[semantic.RetrievalHit]:
        assert query == "роман заметки"
        return [hits[1], hits[0], *hits[2:]]

    monkeypatch.setenv("KHOMELIB_SEMANTIC_RERANK_PROVIDER", "openrouter")
    monkeypatch.setattr(
        semantic,
        "_rerank_with_openrouter",
        _prefer_second_hit,
    )
    get_settings.cache_clear()

    try:
        response = auth_client.post(
            "/api/v1/search/semantic",
            json={
                    "query": "роман заметки",
                "filters": {"contentType": ["book"]},
                "limit": 5,
            },
        )
        assert response.status_code == 200
        payload = response.json()
        assert payload["items"][0]["title"] == "Stoic Notes"
    finally:
        get_settings.cache_clear()


def test_rerank_with_openrouter_uses_configured_model(monkeypatch) -> None:
    captured: dict[str, object] = {}

    class _FakeResponse:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict[str, object]:
            return {
                "results": [
                    {"index": 1, "relevance_score": 0.91},
                    {"index": 0, "relevance_score": 0.12},
                ]
            }

    class _FakeClient:
        def __init__(self, *, timeout: float) -> None:
            captured["timeout"] = timeout

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url: str, *, json: dict[str, object], headers: dict[str, str]):
            captured["url"] = url
            captured["headers"] = dict(headers)
            captured["payload"] = json
            return _FakeResponse()

    monkeypatch.setenv(
        "KHOMELIB_OPENROUTER_BASE_URL",
        "https://openrouter.ai/api/v1",
    )
    monkeypatch.setenv("KHOMELIB_OPENROUTER_API_KEY", "test-key")
    monkeypatch.setenv("KHOMELIB_OPENROUTER_SITE_URL", "https://khome.example")
    monkeypatch.setenv("KHOMELIB_OPENROUTER_SITE_NAME", "khomeLib")
    monkeypatch.setenv(
        "KHOMELIB_SEMANTIC_RERANK_MODEL",
        "cohere/rerank-4-fast",
    )
    monkeypatch.setenv("KHOMELIB_SEMANTIC_RERANK_TIMEOUT_SECONDS", "21")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_RERANK_MAX_DOCUMENTS", "5")
    monkeypatch.setattr(semantic.httpx, "Client", _FakeClient)
    get_settings.cache_clear()

    try:
        hits = [
            semantic.RetrievalHit(
                content_item=ContentItem(
                    title="Roadside Picnic",
                    content_type="book",
                ),
                source_file_id=None,
                semantic_score=0.4,
                lexical_bonus=0.1,
                source_text="Роман о зоне и артефактах.",
            ),
            semantic.RetrievalHit(
                content_item=ContentItem(
                    title="Stoic Notes",
                    content_type="book",
                ),
                source_file_id=None,
                semantic_score=0.3,
                lexical_bonus=0.1,
                source_text="Практические заметки о стоицизме.",
            ),
        ]

        reranked = semantic._rerank_with_openrouter(
            query="артефакты и зона",
            hits=hits,
        )
        assert reranked[0].content_item.title == "Stoic Notes"
        assert captured["url"] == "https://openrouter.ai/api/v1/rerank"
        assert captured["timeout"] == 21
        assert captured["headers"]["Authorization"] == "Bearer test-key"
        assert captured["headers"]["HTTP-Referer"] == "https://khome.example"
        assert captured["headers"]["X-OpenRouter-Title"] == "khomeLib"
        assert captured["payload"] == {
            "model": "cohere/rerank-4-fast",
            "query": "артефакты и зона",
            "documents": [
                "Роман о зоне и артефактах.",
                "Практические заметки о стоицизме.",
            ],
            "top_n": 2,
        }
    finally:
        get_settings.cache_clear()
