from uuid import uuid4

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.services import ai as ai_service


def _raise_ai_provider_error(**_) -> str:
    raise ai_service.AiChatProviderError("offline")


def test_library_chat_returns_filtered_catalog_sources(
    client,
    db_session: Session,
) -> None:
    db_session.add_all(
        [
            ContentItem(
                content_type="book",
                title="История античной философии",
                language="ru",
                summary="Введение в античную философию для начинающих",
                has_text=True,
            ),
            ContentItem(
                content_type="document",
                title="Research Notes",
                language="en",
                summary="Private notes",
            ),
        ]
    )
    db_session.commit()

    response = client.post(
        "/api/v1/ai/chat/library",
        json={
            "message": "античной философии",
            "filters": {"contentType": ["book"], "language": ["ru"]},
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert "История античной философии" in payload["content"]
    assert len(payload["sources"]) == 1
    assert payload["sources"][0]["title"] == "История античной философии"


def test_library_chat_reuses_session_id(client, db_session: Session) -> None:
    db_session.add(
        ContentItem(
            content_type="book",
            title="Стоицизм",
            summary="Книга о стоицизме",
        )
    )
    db_session.commit()
    session_id = str(uuid4())

    response = client.post(
        "/api/v1/ai/chat/library",
        json={"message": "стоицизм", "session_id": session_id},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["session_id"] == session_id


def test_chat_content_item_returns_single_source(
    client,
    db_session: Session,
) -> None:
    item = ContentItem(
        content_type="document",
        title="Stoicism Notes",
        summary="Короткие заметки о добродетели и дисциплине",
    )
    db_session.add(item)
    db_session.commit()
    db_session.refresh(item)

    response = client.post(
        f"/api/v1/ai/chat/content-items/{item.id}",
        json={"message": "Сделай краткое summary"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert "Stoicism Notes" in payload["content"]
    assert len(payload["sources"]) == 1
    assert payload["sources"][0]["content_item_id"] == str(item.id)


def test_chat_content_item_returns_404_for_missing_item(client) -> None:
    response = client.post(
        "/api/v1/ai/chat/content-items/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        json={"message": "Что это за книга?"},
    )
    assert response.status_code == 404


def test_library_chat_uses_ollama_provider_when_configured(
    monkeypatch,
    client,
    db_session: Session,
) -> None:
    db_session.add(
        ContentItem(
            content_type="book",
            title="История античной философии",
            language="ru",
            summary="Введение в античную философию для начинающих",
            has_text=True,
        )
    )
    db_session.commit()

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "ollama")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL", "qwen3.5:4b")
    monkeypatch.setattr(
        ai_service,
        "_chat_with_ollama",
        lambda **_: "Это уже не шаблон, а ответ qwen по найденному контексту.",
    )
    get_settings.cache_clear()

    try:
        response = client.post(
            "/api/v1/ai/chat/library",
            json={
                "message": "античной философии",
                "filters": {"contentType": ["book"]},
            },
        )
        assert response.status_code == 200
        payload = response.json()
        assert payload["content"] == (
            "Это уже не шаблон, а ответ qwen по найденному контексту."
        )
        assert len(payload["sources"]) == 1
    finally:
        get_settings.cache_clear()


def test_library_chat_falls_back_when_ollama_provider_fails(
    monkeypatch,
    client,
    db_session: Session,
) -> None:
    db_session.add(
        ContentItem(
            content_type="book",
            title="Стоицизм",
            language="ru",
            summary="Книга о стоицизме",
            has_text=False,
        )
    )
    db_session.commit()

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "ollama")
    monkeypatch.setattr(
        ai_service,
        "_chat_with_ollama",
        _raise_ai_provider_error,
    )
    get_settings.cache_clear()

    try:
        response = client.post(
            "/api/v1/ai/chat/library",
            json={"message": "стоицизм", "filters": {"contentType": ["book"]}},
        )
        assert response.status_code == 200
        payload = response.json()
        assert "По запросу «стоицизм»" in payload["content"]
        assert len(payload["sources"]) == 1
    finally:
        get_settings.cache_clear()


def test_chat_content_item_uses_ollama_provider_when_configured(
    monkeypatch,
    client,
    db_session: Session,
) -> None:
    item = ContentItem(
        content_type="document",
        title="Stoicism Notes",
        summary="Короткие заметки о добродетели и дисциплине",
    )
    db_session.add(item)
    db_session.commit()
    db_session.refresh(item)

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "ollama")
    monkeypatch.setattr(
        ai_service,
        "_chat_with_ollama",
        lambda **_: "Qwen кратко объяснил материал по локальному контексту.",
    )
    get_settings.cache_clear()

    try:
        response = client.post(
            f"/api/v1/ai/chat/content-items/{item.id}",
            json={"message": "Сделай краткое summary"},
        )
        assert response.status_code == 200
        payload = response.json()
        assert payload["content"] == (
            "Qwen кратко объяснил материал по локальному контексту."
        )
        assert len(payload["sources"]) == 1
    finally:
        get_settings.cache_clear()
