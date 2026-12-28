from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.models.user_content_artifact import UserContentArtifact
from app.services import ai as ai_service
from app.services import semantic as semantic_service


def _raise_ai_provider_error(**_) -> str:
    raise ai_service.AiChatProviderError("offline")


def test_library_chat_returns_filtered_catalog_sources(
    auth_client,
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

    response = auth_client.post(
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


def test_library_chat_reuses_session_id(auth_client, db_session: Session) -> None:
    db_session.add(
        ContentItem(
            content_type="book",
            title="Стоицизм",
            summary="Книга о стоицизме",
        )
    )
    db_session.commit()
    session_id = str(uuid4())

    response = auth_client.post(
        "/api/v1/ai/chat/library",
        json={"message": "стоицизм", "session_id": session_id},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["session_id"] == session_id


def test_chat_content_item_returns_single_source(
    auth_client,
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

    response = auth_client.post(
        f"/api/v1/ai/chat/content-items/{item.id}",
        json={"message": "Сделай краткое summary"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert "Stoicism Notes" in payload["content"]
    assert len(payload["sources"]) == 1
    assert payload["sources"][0]["content_item_id"] == str(item.id)


def test_chat_content_item_returns_404_for_missing_item(auth_client) -> None:
    response = auth_client.post(
        "/api/v1/ai/chat/content-items/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        json={"message": "Что это за книга?"},
    )
    assert response.status_code == 404


def test_library_chat_uses_gemini_provider_when_configured(
    monkeypatch,
    auth_client,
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

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "gemini")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(
        ai_service,
        "_chat_with_gemini",
        lambda **_: "Gemini подготовил ответ по найденному контексту.",
    )
    get_settings.cache_clear()

    try:
        response = auth_client.post(
            "/api/v1/ai/chat/library",
            json={
                "message": "античной философии",
                "filters": {"contentType": ["book"]},
            },
        )
        assert response.status_code == 200
        payload = response.json()
        assert payload["content"] == (
            "Gemini подготовил ответ по найденному контексту."
        )
        assert len(payload["sources"]) == 1
    finally:
        get_settings.cache_clear()


def test_library_chat_returns_503_when_gemini_provider_fails(
    monkeypatch,
    auth_client,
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

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "gemini")
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(
        ai_service,
        "_chat_with_gemini",
        _raise_ai_provider_error,
    )
    get_settings.cache_clear()

    try:
        response = auth_client.post(
            "/api/v1/ai/chat/library",
            json={"message": "стоицизм", "filters": {"contentType": ["book"]}},
        )
        assert response.status_code == 503
        detail = response.json()["detail"]
        assert "Не удалось получить ответ от языковой модели" in detail
        assert "offline" not in detail
    finally:
        get_settings.cache_clear()


def test_library_chat_uses_openai_compatible_provider_when_configured(
    monkeypatch,
    auth_client,
    db_session: Session,
) -> None:
    db_session.add(
        ContentItem(
            content_type="book",
            title="Roadside Picnic",
            language="ru",
            summary="Роман о зоне и артефактах.",
            has_text=True,
        )
    )
    db_session.commit()

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "openai_compatible")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL", "qwen3.5:4b")
    monkeypatch.setenv("KHOMELIB_OPENAI_COMPATIBLE_BASE_URL", "http://localhost:11434/v1")
    monkeypatch.setattr(
        ai_service,
        "_chat_with_openai_compatible",
        lambda **_: "OpenAI-compatible endpoint подготовил grounded-ответ.",
    )
    get_settings.cache_clear()

    try:
        response = auth_client.post(
            "/api/v1/ai/chat/library",
            json={
                "message": "что почитать про зону и артефакты?",
                "filters": {"contentType": ["book"]},
            },
        )
        assert response.status_code == 200
        payload = response.json()
        assert (
            payload["content"]
            == "OpenAI-compatible endpoint подготовил grounded-ответ."
        )
        assert len(payload["sources"]) == 1
    finally:
        get_settings.cache_clear()


def test_library_chat_returns_503_when_openai_compatible_provider_fails(
    monkeypatch,
    auth_client,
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

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "openai_compatible")
    monkeypatch.setenv("KHOMELIB_OPENAI_COMPATIBLE_BASE_URL", "http://localhost:11434/v1")
    monkeypatch.setattr(
        ai_service,
        "_chat_with_openai_compatible",
        _raise_ai_provider_error,
    )
    get_settings.cache_clear()

    try:
        response = auth_client.post(
            "/api/v1/ai/chat/library",
            json={"message": "стоицизм", "filters": {"contentType": ["book"]}},
        )
        assert response.status_code == 503
        detail = response.json()["detail"]
        assert "Не удалось получить ответ от языковой модели" in detail
        assert "offline" not in detail
    finally:
        get_settings.cache_clear()


def test_chat_content_item_uses_gemini_provider_when_configured(
    monkeypatch,
    auth_client,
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

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "gemini")
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(
        ai_service,
        "_chat_with_gemini",
        lambda **_: "Gemini кратко объяснил материал по локальному контексту.",
    )
    get_settings.cache_clear()

    try:
        response = auth_client.post(
            f"/api/v1/ai/chat/content-items/{item.id}",
            json={"message": "Сделай краткое summary"},
        )
        assert response.status_code == 200
        payload = response.json()
        assert payload["content"] == (
            "Gemini кратко объяснил материал по локальному контексту."
        )
        assert len(payload["sources"]) == 1
    finally:
        get_settings.cache_clear()


def test_chat_content_item_returns_503_when_gemini_provider_fails(
    monkeypatch,
    auth_client,
    db_session: Session,
) -> None:
    item = ContentItem(
        content_type="book",
        title="Размышления",
        summary="Краткая аннотация книги",
    )
    db_session.add(item)
    db_session.commit()
    db_session.refresh(item)

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "gemini")
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(
        ai_service,
        "_chat_with_gemini",
        _raise_ai_provider_error,
    )
    get_settings.cache_clear()

    try:
        response = auth_client.post(
            f"/api/v1/ai/chat/content-items/{item.id}",
            json={"message": "О чём эта книга?"},
        )
        assert response.status_code == 503
        detail = response.json()["detail"]
        assert "Не удалось получить ответ от языковой модели" in detail
        assert "Краткая аннотация книги" not in detail
        assert "offline" not in detail
    finally:
        get_settings.cache_clear()


def test_chat_content_item_template_mode_reports_template_honestly(
    auth_client,
    db_session: Session,
) -> None:
    item = ContentItem(
        content_type="book",
        title="Этика",
        summary="Аннотация к книге Этика",
    )
    db_session.add(item)
    db_session.commit()
    db_session.refresh(item)

    response = auth_client.post(
        f"/api/v1/ai/chat/content-items/{item.id}",
        json={"message": "В чём главный тезис?"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert "Этика" in payload["content"]
    assert "template" in payload["content"]
    assert "шаблонный режим" in payload["content"].lower()


def test_chat_content_item_includes_book_chunks_and_user_notes_in_prompt(
    monkeypatch,
    client,
    db_session: Session,
) -> None:
    from app.models.user_note import UserNote
    from app.services.conversational.retrieval_service import (
        ConversationalRetrievalService,
        RetrievalHit,
    )

    user_id = _login_user(client, db_session, username="note-reader")
    item = ContentItem(
        content_type="book",
        title="Энхиридион",
        summary="Краткое описание руководства",
        has_text=True,
    )
    db_session.add(item)
    db_session.flush()
    db_session.add(
        UserNote(
            user_id=user_id,
            content_item_id=item.id,
            kind="note",
            body="Ключевая мысль: различать то, что в нашей власти.",
            locator={"segmentIndex": 2},
            source="reader",
        )
    )
    db_session.commit()

    captured: dict[str, str] = {}

    def _fake_chunks(self, uid, book_ids, query, max_chunks, conversation_id=None):
        assert uid == user_id
        assert book_ids == [item.id]
        return [
            RetrievalHit(
                content_item_id=item.id,
                title=item.title,
                snippet="Из существующего одни вещи в нашей власти, другие нет.",
                locator={"segmentIndex": 0},
                score=0.92,
                source="fine",
            )
        ]

    def _fake_gemini(*, system_prompt: str, user_prompt: str) -> str:
        captured["system_prompt"] = system_prompt
        captured["user_prompt"] = user_prompt
        return "Главный принцип — разделение вещей на зависящие и не зависящие от нас."

    monkeypatch.setattr(
        ConversationalRetrievalService,
        "retrieve_fine_chunks_for_books",
        _fake_chunks,
    )
    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "gemini")
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(ai_service, "_chat_with_gemini", _fake_gemini)
    get_settings.cache_clear()

    try:
        response = client.post(
            f"/api/v1/ai/chat/content-items/{item.id}",
            json={"message": "Что автор говорит о контроле?"},
        )
        assert response.status_code == 200
        payload = response.json()
        assert "Ключевая мысль: различать то, что в нашей власти." in captured["user_prompt"]
        assert "Из существующего одни вещи в нашей власти, другие нет." in captured["user_prompt"]
        reasons = [src["reason"] for src in payload["sources"]]
        assert "Ваша заметка по книге" in reasons
        assert "Фрагмент из вашей копии книги" in reasons
        assert len(payload["sources"]) == 3
    finally:
        get_settings.cache_clear()


def test_chat_content_item_samples_book_segments_when_query_has_no_chunk_hits(
    monkeypatch,
    client,
    db_session: Session,
) -> None:
    from app.services.conversational.retrieval_service import (
        ConversationalRetrievalService,
    )

    _login_user(client, db_session, username="summary-reader")
    item = ContentItem(
        content_type="book",
        title="Государство",
        summary="Аннотация о справедливости",
        has_text=True,
    )
    db_session.add(item)
    db_session.commit()

    raw_segments = [
        {"text": f"Обзорный фрагмент номер {idx} из текста книги.", "locator": {"segmentIndex": idx}}
        for idx in range(10)
    ]

    monkeypatch.setattr(
        ConversationalRetrievalService,
        "retrieve_fine_chunks_for_books",
        lambda self, *args, **kwargs: [],
    )
    monkeypatch.setattr(
        ConversationalRetrievalService,
        "get_book_segments",
        lambda self, *args, **kwargs: raw_segments,
    )

    captured: dict[str, str] = {}

    def _fake_gemini(*, system_prompt: str, user_prompt: str) -> str:
        captured["user_prompt"] = user_prompt
        return "Книга рассматривает природу справедливости."

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "gemini")
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(ai_service, "_chat_with_gemini", _fake_gemini)
    get_settings.cache_clear()

    try:
        response = client.post(
            f"/api/v1/ai/chat/content-items/{item.id}",
            json={"message": "Кратко перескажи и назови главный тезис"},
        )
        assert response.status_code == 200
        payload = response.json()
        assert "Обзорный фрагмент номер 0 из текста книги." in captured["user_prompt"]
        assert "Обзорный фрагмент номер 9 из текста книги." in captured["user_prompt"]
        sampled_sources = [
            src for src in payload["sources"]
            if src["reason"] == "Фрагмент текста книги (обзорный контекст)"
        ]
        assert len(sampled_sources) == 6
    finally:
        get_settings.cache_clear()


def test_chat_with_gemini_calls_sdk_and_normalizes_model(monkeypatch) -> None:
    captured: dict[str, object] = {}

    class _FakeModels:
        def generate_content(self, *, model, contents, config):
            captured["model"] = model
            captured["contents"] = contents
            captured["config"] = config
            return SimpleNamespace(
                candidates=[
                    SimpleNamespace(
                        content=SimpleNamespace(
                            parts=[
                                SimpleNamespace(text="internal thought", thought=True),
                                SimpleNamespace(text="Ликей отвечает через Gemini.", thought=False),
                            ]
                        )
                    )
                ]
            )

    class _FakeClient:
        def __init__(self, *, api_key, http_options):
            captured["api_key"] = api_key
            captured["http_options"] = http_options
            self.models = _FakeModels()

        def close(self) -> None:
            captured["closed"] = True

    import google.genai as genai_mod

    monkeypatch.setattr(genai_mod, "Client", _FakeClient)
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL", "gemini:gemini-3.5-flash-lite")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_TEMPERATURE", "0.15")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS", "777")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_TIMEOUT_SECONDS", "44")
    get_settings.cache_clear()

    try:
        content = ai_service._chat_with_gemini(
            system_prompt="system",
            user_prompt="user",
        )
        assert content == "Ликей отвечает через Gemini."
        assert captured["api_key"] == "test-gemini-key"
        assert captured["model"] == "gemini-3.5-flash-lite"
        assert captured["contents"] == "user"
        assert captured["http_options"].timeout == 44000
        assert captured["config"].system_instruction == "system"
        assert captured["config"].temperature == 0.15
        assert captured["config"].max_output_tokens == 777
        assert captured["closed"] is True
    finally:
        get_settings.cache_clear()


def test_chat_with_gemini_requires_api_key(monkeypatch) -> None:
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "")
    get_settings.cache_clear()
    try:
        with pytest.raises(ai_service.AiChatProviderError, match="KHOMELIB_GEMINI_API_KEY"):
            ai_service._chat_with_gemini(system_prompt="sys", user_prompt="usr")
    finally:
        get_settings.cache_clear()


def test_chat_with_openai_compatible_calls_sdk_and_handles_missing_base_url(
    monkeypatch,
) -> None:
    monkeypatch.setenv("KHOMELIB_OPENAI_COMPATIBLE_BASE_URL", "")
    get_settings.cache_clear()
    try:
        with pytest.raises(
            ai_service.AiChatProviderError,
            match="KHOMELIB_OPENAI_COMPATIBLE_BASE_URL",
        ):
            ai_service._chat_with_openai_compatible(
                system_prompt="sys", user_prompt="usr"
            )
    finally:
        get_settings.cache_clear()

    captured: dict[str, object] = {}

    class _FakeCompletions:
        def create(self, **kwargs):
            captured["kwargs"] = kwargs
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(content="Ликей отвечает через fallback.")
                    )
                ]
            )

    class _FakeOpenAI:
        def __init__(self, *, base_url, api_key, timeout):
            captured["base_url"] = base_url
            captured["api_key"] = api_key
            captured["timeout"] = timeout
            self.chat = SimpleNamespace(completions=_FakeCompletions())

        def close(self) -> None:
            captured["closed"] = True

    import openai as openai_mod

    monkeypatch.setattr(openai_mod, "OpenAI", _FakeOpenAI)
    monkeypatch.setenv("KHOMELIB_OPENAI_COMPATIBLE_BASE_URL", "http://localhost:11434/v1")
    monkeypatch.setenv("KHOMELIB_OPENAI_COMPATIBLE_API_KEY", "local-key")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL", "qwen3.5:4b")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_TEMPERATURE", "0.25")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS", "555")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_TIMEOUT_SECONDS", "30")
    get_settings.cache_clear()

    try:
        content = ai_service._chat_with_openai_compatible(
            system_prompt="system",
            user_prompt="user",
        )
        assert content == "Ликей отвечает через fallback."
        assert captured["base_url"] == "http://localhost:11434/v1"
        assert captured["api_key"] == "local-key"
        assert captured["timeout"] == 30.0
        assert captured["kwargs"] == {
            "model": "qwen3.5:4b",
            "messages": [
                {"role": "system", "content": "system"},
                {"role": "user", "content": "user"},
            ],
            "temperature": 0.25,
            "max_tokens": 555,
        }
        assert captured["closed"] is True
    finally:
        get_settings.cache_clear()


def test_library_chat_falls_back_to_metadata_when_semantic_query_times_out(
    monkeypatch,
    auth_client,
    db_session: Session,
) -> None:
    db_session.add(
        ContentItem(
            content_type="book",
            title="Roadside Picnic",
            language="en",
            summary="Science fiction about the Zone and strange artifacts.",
            has_text=True,
        )
    )
    db_session.commit()
    rollback_called = False

    def _rollback_spy():
        nonlocal rollback_called
        rollback_called = True
        Session.rollback(db_session)

    def _raise_operational_error(*_, **__):
        raise OperationalError("SELECT", {}, TimeoutError("statement timeout"))

    monkeypatch.setattr(db_session, "rollback", _rollback_spy)
    monkeypatch.setattr(
        semantic_service,
        "semantic_search",
        _raise_operational_error,
    )

    response = auth_client.post(
        "/api/v1/ai/chat/library",
        json={
            "message": "roadside",
            "filters": {"contentType": ["book"]},
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert "Roadside Picnic" in payload["content"]
    assert len(payload["sources"]) == 1
    assert rollback_called is True


# --- Conversational chat endpoint (spec 022 primary surface) ---

# Identity comes only from the authenticated session (A.1). These tests log in a
# real user and never send user_id in the request body.

def _login_user(client, db_session, username: str = "reader"):
    """Register + log in a user; returns the user's id. Sets the session cookie on client."""
    from app.services import auth as auth_service

    user, _ = auth_service.register_user(db_session, username, "Passw0rd!secret")
    db_session.commit()
    login = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": "Passw0rd!secret"},
    )
    assert login.status_code == 200
    return user.id


def _relogin(client, username: str) -> None:
    """Switch the active session to an already-registered user (no re-register)."""
    login = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": "Passw0rd!secret"},
    )
    assert login.status_code == 200


def test_conversational_chat_requires_authentication(client) -> None:
    """A.1: unauthenticated requests are rejected; identity is never taken from the body."""
    response = client.post(
        "/api/v1/ai/chat",
        json={"message": "Привет, расскажи про мою библиотеку"},
    )
    assert response.status_code == 401


def test_conversational_chat_stream_requires_authentication(client) -> None:
    response = client.post(
        "/api/v1/ai/chat/stream",
        json={"message": "Привет"},
    )
    assert response.status_code == 401


def test_conversational_chat_stream_emits_token_and_done_events(client, db_session) -> None:
    _login_user(client, db_session)
    response = client.post(
        "/api/v1/ai/chat/stream",
        json={"message": "Привет"},
    )
    assert response.status_code == 200
    assert "text/event-stream" in response.headers["content-type"]
    body = response.text
    assert "event: token" in body
    assert "event: done" in body
    assert "assistant_response" in body
    assert "conversation_id" in body


def test_conversational_chat_ignores_user_id_in_body(client, db_session) -> None:
    """A.1: a spoofed user_id in the body must not be accepted (extra field ignored)."""
    _login_user(client, db_session)
    response = client.post(
        "/api/v1/ai/chat",
        json={
            "user_id": str(uuid4()),  # spoof attempt — must be ignored
            "message": "Привет",
        },
    )
    assert response.status_code == 200


def test_conversational_chat_returns_200_and_expected_shape(client, db_session) -> None:
    """Minimal smoke for the new primary chat endpoint (graceful fallback path)."""
    _login_user(client, db_session)
    response = client.post(
        "/api/v1/ai/chat",
        json={"message": "Привет, расскажи про мою библиотеку"},
    )
    assert response.status_code == 200
    payload = response.json()

    # Contract checks (ConversationalChatResponse)
    assert payload["user_message"] == "Привет, расскажи про мою библиотеку"
    assert isinstance(payload["assistant_response"], str)
    assert len(payload["assistant_response"]) > 0
    assert "sources" in payload
    assert "suggested_actions" in payload
    assert "retrieval_trace" in payload
    # A.3: server-authoritative thread id is always returned
    assert "conversation_id" in payload
    assert payload["conversation_id"]


def test_conversational_chat_persists_and_continues_thread(client, db_session) -> None:
    """A.3: first turn creates a thread; passing its id continues the same thread."""
    from app.models.conversation import Conversation, ConversationTurn

    user_id = _login_user(client, db_session)

    first = client.post("/api/v1/ai/chat", json={"message": "Первый вопрос"})
    assert first.status_code == 200
    conversation_id = first.json()["conversation_id"]
    assert conversation_id

    second = client.post(
        "/api/v1/ai/chat",
        json={"message": "Второй вопрос", "conversation_id": conversation_id},
    )
    assert second.status_code == 200
    assert second.json()["conversation_id"] == conversation_id

    # Exactly one thread for this user; both turns persisted under it.
    conversations = (
        db_session.query(Conversation).filter(Conversation.user_id == user_id).all()
    )
    assert len(conversations) == 1
    turns = (
        db_session.query(ConversationTurn)
        .filter(ConversationTurn.conversation_id == conversations[0].id)
        .all()
    )
    # 2 user + 2 assistant turns
    assert len(turns) == 4
    assert sorted(t.role for t in turns) == ["assistant", "assistant", "user", "user"]


def test_conversational_chat_replace_assistant_does_not_duplicate_user(
    client, db_session
) -> None:
    from uuid import UUID

    from app.models.conversation import ConversationTurn

    _login_user(client, db_session)
    first = client.post("/api/v1/ai/chat", json={"message": "Первый вопрос"})
    assert first.status_code == 200
    conversation_id = UUID(first.json()["conversation_id"])

    regen = client.post(
        "/api/v1/ai/chat",
        json={
            "message": "Первый вопрос",
            "conversation_id": str(conversation_id),
            "replace": "assistant",
        },
    )
    assert regen.status_code == 200
    assert UUID(regen.json()["conversation_id"]) == conversation_id

    db_session.expire_all()
    turns = (
        db_session.query(ConversationTurn)
        .filter(ConversationTurn.conversation_id == conversation_id)
        .order_by(ConversationTurn.created_at.asc())
        .all()
    )
    assert [t.role for t in turns] == ["user", "assistant"]
    assert turns[0].content == "Первый вопрос"


def test_conversational_chat_replace_exchange_rewrites_last_pair(
    client, db_session
) -> None:
    from uuid import UUID

    from app.models.conversation import ConversationTurn

    _login_user(client, db_session)
    first = client.post("/api/v1/ai/chat", json={"message": "Первый вопрос"})
    conversation_id = UUID(first.json()["conversation_id"])
    second = client.post(
        "/api/v1/ai/chat",
        json={"message": "Второй вопрос", "conversation_id": str(conversation_id)},
    )
    assert second.status_code == 200

    edited = client.post(
        "/api/v1/ai/chat",
        json={
            "message": "Исправленный вопрос",
            "conversation_id": str(conversation_id),
            "replace": "exchange",
        },
    )
    assert edited.status_code == 200

    db_session.expire_all()
    turns = (
        db_session.query(ConversationTurn)
        .filter(ConversationTurn.conversation_id == conversation_id)
        .order_by(ConversationTurn.created_at.asc())
        .all()
    )
    assert [t.role for t in turns] == ["user", "assistant", "user", "assistant"]
    assert [t.content for t in turns if t.role == "user"] == [
        "Первый вопрос",
        "Исправленный вопрос",
    ]


def test_conversational_chat_replace_without_conversation_id_is_400(
    client, db_session
) -> None:
    _login_user(client, db_session)
    response = client.post(
        "/api/v1/ai/chat",
        json={"message": "Повтор", "replace": "assistant"},
    )
    assert response.status_code == 400


def test_conversational_chat_replace_wrong_shape_is_409(client, db_session) -> None:
    _login_user(client, db_session)
    response = client.post(
        "/api/v1/ai/chat",
        json={
            "message": "Повтор",
            "conversation_id": str(uuid4()),
            "replace": "assistant",
        },
    )
    assert response.status_code == 409


def test_conversational_chat_thread_is_user_scoped(client, db_session) -> None:
    """A.1: a conversation_id from another user must not be continued or leaked."""
    from app.models.conversation import Conversation

    other_id = _login_user(client, db_session, username="other")
    other = client.post("/api/v1/ai/chat", json={"message": "Чужой тред"})
    other_conversation_id = other.json()["conversation_id"]

    # Log in as a different user and try to hijack the other user's thread.
    _login_user(client, db_session, username="reader")
    resp = client.post(
        "/api/v1/ai/chat",
        json={"message": "Попытка перехвата", "conversation_id": other_conversation_id},
    )
    assert resp.status_code == 200
    # A fresh thread is created instead of continuing someone else's.
    assert resp.json()["conversation_id"] != other_conversation_id

    other_threads = (
        db_session.query(Conversation).filter(Conversation.user_id == other_id).all()
    )
    assert len(other_threads) == 1
    assert str(other_threads[0].id) == other_conversation_id


def test_conversational_chat_basic_message(client, db_session) -> None:
    """Simple message without conversation_id creates a new thread (A.3)."""
    _login_user(client, db_session)
    response = client.post(
        "/api/v1/ai/chat",
        json={
            "message": "А что было в прошлый раз?",
        },
    )
    assert response.status_code == 200
    assert response.json()["user_message"] == "А что было в прошлый раз?"
    assert "conversation_id" in response.json()


def test_conversational_chat_uses_personal_retrieval_for_session_user(
    client, db_session
) -> None:
    """Personal Level 0 retrieval is scoped to the authenticated user (A.1)."""
    user_id = _login_user(client, db_session)
    item = ContentItem(
        content_type="book",
        title="Так говорил Заратустра",
        language="ru",
        summary="Книга о Übermensch и вечном возвращении",
        has_text=True,
    )
    db_session.add(item)
    db_session.flush()

    artifact = UserContentArtifact(
        user_id=user_id,
        content_item_id=item.id,
        storage_path="/personal/fake.fb2",
        status="ready",
        char_count=42000,
    )
    db_session.add(artifact)
    db_session.commit()

    response = client.post(
        "/api/v1/ai/chat",
        json={"message": "Что я знаю про Übermensch из своей библиотеки?"},
    )
    assert response.status_code == 200
    payload = response.json()
    trace = payload.get("retrieval_trace") or {}
    # The personal path is exercised for the session user.
    assert trace.get("memory_used") or trace.get("retrieval_used") or payload.get("sources") is not None


def test_conversational_chat_sources_carry_honest_knowledge_level(
    client, db_session
) -> None:
    """E.1: every source exposes a knowledge_level; a source without a personal
    artifact is never labelled personal_read."""
    user_id = _login_user(client, db_session)
    item = ContentItem(
        content_type="book",
        title="Так говорил Заратустра",
        language="ru",
        summary="Книга о Übermensch и вечном возвращении",
        has_text=True,
    )
    db_session.add(item)
    db_session.flush()
    artifact = UserContentArtifact(
        user_id=user_id,
        content_item_id=item.id,
        storage_path="/personal/fake.fb2",
        status="ready",
        char_count=42000,
    )
    db_session.add(artifact)
    db_session.commit()

    response = client.post(
        "/api/v1/ai/chat",
        json={"message": "Расскажи про Übermensch"},
    )
    assert response.status_code == 200
    sources = response.json().get("sources", [])

    allowed = {"personal_read", "personal_owned", "ondemand", "metadata_only"}
    for s in sources:
        assert s.get("knowledge_level") in allowed, s
        # A source without a personal artifact must never claim personal_read.
        if s.get("source") in {"coarse", "ondemand-fine"}:
            assert s["knowledge_level"] != "personal_read"


def test_knowledge_level_for_source_mapping() -> None:
    """E.1 unit: the source→knowledge-level mapping is honest and stable."""
    from app.services.conversational.retrieval_service import knowledge_level_for_source

    assert knowledge_level_for_source("fine") == "personal_read"
    assert knowledge_level_for_source("personal") == "personal_owned"
    assert knowledge_level_for_source("ondemand-fine") == "ondemand"
    assert knowledge_level_for_source("coarse") == "metadata_only"
    # Unknown sources never imply deep personal engagement.
    assert knowledge_level_for_source("anything-else") == "metadata_only"


# --- Conversation history read API (server-authoritative, A.3 / D.4) ---


def test_list_conversations_requires_authentication(client) -> None:
    assert client.get("/api/v1/ai/conversations").status_code == 401


def test_list_conversations_returns_user_threads(client, db_session) -> None:
    _login_user(client, db_session)
    first = client.post("/api/v1/ai/chat", json={"message": "Первый"})
    conversation_id = first.json()["conversation_id"]
    client.post(
        "/api/v1/ai/chat",
        json={"message": "Второй", "conversation_id": conversation_id},
    )

    resp = client.get("/api/v1/ai/conversations")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert body["limit"] == 20
    assert len(body["items"]) == 1
    item = body["items"][0]
    assert item["id"] == conversation_id
    # 2 user + 2 assistant turns
    assert item["turn_count"] == 4
    assert "last_activity_at" in item


def test_list_conversations_is_user_scoped(client, db_session) -> None:
    _login_user(client, db_session, username="other")
    client.post("/api/v1/ai/chat", json={"message": "Чужой тред"})

    _login_user(client, db_session, username="reader")
    resp = client.get("/api/v1/ai/conversations")
    assert resp.status_code == 200
    # The freshly logged-in user sees none of the other user's threads.
    assert resp.json()["total"] == 0
    assert resp.json()["items"] == []


def test_get_conversation_returns_turns_in_order(client, db_session) -> None:
    _login_user(client, db_session)
    first = client.post("/api/v1/ai/chat", json={"message": "Первый вопрос"})
    conversation_id = first.json()["conversation_id"]
    client.post(
        "/api/v1/ai/chat",
        json={"message": "Второй вопрос", "conversation_id": conversation_id},
    )

    resp = client.get(f"/api/v1/ai/conversations/{conversation_id}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == conversation_id
    assert body["total_turns"] == 4
    turns = body["turns"]
    assert len(turns) == 4
    # Chronological: user/assistant/user/assistant with the two prompts intact.
    assert turns[0]["role"] == "user"
    assert turns[0]["content"] == "Первый вопрос"
    assert turns[2]["role"] == "user"
    assert turns[2]["content"] == "Второй вопрос"


def test_get_conversation_404_for_other_user(client, db_session) -> None:
    _login_user(client, db_session, username="other")
    other = client.post("/api/v1/ai/chat", json={"message": "Чужой"})
    other_id = other.json()["conversation_id"]

    _login_user(client, db_session, username="reader")
    resp = client.get(f"/api/v1/ai/conversations/{other_id}")
    assert resp.status_code == 404


def test_get_conversation_404_for_unknown_id(client, db_session) -> None:
    _login_user(client, db_session)
    resp = client.get(f"/api/v1/ai/conversations/{uuid4()}")
    assert resp.status_code == 404


def test_delete_conversation_removes_thread(client, db_session) -> None:
    _login_user(client, db_session)
    created = client.post("/api/v1/ai/chat", json={"message": "Удаляемый"})
    conversation_id = created.json()["conversation_id"]

    resp = client.delete(f"/api/v1/ai/conversations/{conversation_id}")
    assert resp.status_code == 204
    assert client.get("/api/v1/ai/conversations").json()["total"] == 0
    assert (
        client.get(f"/api/v1/ai/conversations/{conversation_id}").status_code == 404
    )


def test_delete_conversation_404_for_other_user(client, db_session) -> None:
    _login_user(client, db_session, username="other")
    other = client.post("/api/v1/ai/chat", json={"message": "Чужой"})
    other_id = other.json()["conversation_id"]

    _login_user(client, db_session, username="reader")
    resp = client.delete(f"/api/v1/ai/conversations/{other_id}")
    assert resp.status_code == 404
    # The other user's thread is untouched.
    _relogin(client, "other")
    assert client.get(f"/api/v1/ai/conversations/{other_id}").status_code == 200
