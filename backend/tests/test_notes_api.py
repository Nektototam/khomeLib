"""Tests for personal notes / highlights API (spec 022, A.2).

Identity is session-scoped (A.1); notes are user-scoped and feed Level 0.
"""

from __future__ import annotations

from app.models.content_item import ContentItem
from app.services import auth as auth_service


def _login_user(client, db_session, username: str = "reader"):
    user, _ = auth_service.register_user(db_session, username, "Passw0rd!secret")
    db_session.commit()
    login = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": "Passw0rd!secret"},
    )
    assert login.status_code == 200
    return user.id


def _make_content_item(db_session, title: str = "Так говорил Заратустра") -> ContentItem:
    item = ContentItem(content_type="book", title=title, language="ru", has_text=True)
    db_session.add(item)
    db_session.commit()
    db_session.refresh(item)
    return item


def test_create_note_requires_authentication(client, db_session) -> None:
    item = _make_content_item(db_session)
    response = client.post(
        "/api/v1/me/notes",
        json={"content_item_id": str(item.id), "body": "важная мысль"},
    )
    assert response.status_code == 401


def test_create_and_list_note(client, db_session) -> None:
    _login_user(client, db_session)
    item = _make_content_item(db_session)

    created = client.post(
        "/api/v1/me/notes",
        json={
            "content_item_id": str(item.id),
            "kind": "note",
            "body": "Сверхчеловек — это самопреодоление.",
            "source": "chat",
        },
    )
    assert created.status_code == 201
    body = created.json()
    assert body["kind"] == "note"
    assert body["content_item_id"] == str(item.id)
    assert body["body"].startswith("Сверхчеловек")

    listing = client.get("/api/v1/me/notes")
    assert listing.status_code == 200
    data = listing.json()
    assert data["total"] == 1
    assert data["items"][0]["id"] == body["id"]


def test_create_highlight_with_locator(client, db_session) -> None:
    _login_user(client, db_session)
    item = _make_content_item(db_session)

    created = client.post(
        "/api/v1/me/notes",
        json={
            "content_item_id": str(item.id),
            "kind": "highlight",
            "body": "выделенный фрагмент",
            "locator": {"segmentIndex": 12},
            "source": "reader",
        },
    )
    assert created.status_code == 201
    assert created.json()["locator"] == {"segmentIndex": 12}


def test_list_notes_filtered_by_content_item(client, db_session) -> None:
    _login_user(client, db_session)
    item_a = _make_content_item(db_session, title="Книга А")
    item_b = _make_content_item(db_session, title="Книга Б")

    client.post(
        "/api/v1/me/notes",
        json={"content_item_id": str(item_a.id), "body": "заметка А"},
    )
    client.post(
        "/api/v1/me/notes",
        json={"content_item_id": str(item_b.id), "body": "заметка Б"},
    )

    filtered = client.get(f"/api/v1/me/notes?content_item_id={item_b.id}")
    assert filtered.status_code == 200
    data = filtered.json()
    assert data["total"] == 1
    assert data["items"][0]["content_item_id"] == str(item_b.id)


def test_create_note_unknown_content_item_returns_404(client, db_session) -> None:
    _login_user(client, db_session)
    response = client.post(
        "/api/v1/me/notes",
        json={
            "content_item_id": "00000000-0000-0000-0000-000000000000",
            "body": "повисшая заметка",
        },
    )
    assert response.status_code == 404


def test_notes_are_user_scoped(client, db_session) -> None:
    _login_user(client, db_session, username="owner")
    item = _make_content_item(db_session)
    created = client.post(
        "/api/v1/me/notes",
        json={"content_item_id": str(item.id), "body": "частная заметка"},
    )
    assert created.status_code == 201

    # Another user must not see the first user's notes.
    _login_user(client, db_session, username="intruder")
    listing = client.get("/api/v1/me/notes")
    assert listing.status_code == 200
    assert listing.json()["total"] == 0


def test_delete_note(client, db_session) -> None:
    _login_user(client, db_session)
    item = _make_content_item(db_session)
    created = client.post(
        "/api/v1/me/notes",
        json={"content_item_id": str(item.id), "body": "удаляемая заметка"},
    )
    note_id = created.json()["id"]

    deleted = client.delete(f"/api/v1/me/notes/{note_id}")
    assert deleted.status_code == 204

    listing = client.get("/api/v1/me/notes")
    assert listing.json()["total"] == 0


def test_delete_other_users_note_returns_404(client, db_session) -> None:
    _login_user(client, db_session, username="owner")
    item = _make_content_item(db_session)
    created = client.post(
        "/api/v1/me/notes",
        json={"content_item_id": str(item.id), "body": "защищённая заметка"},
    )
    note_id = created.json()["id"]

    _login_user(client, db_session, username="intruder")
    deleted = client.delete(f"/api/v1/me/notes/{note_id}")
    assert deleted.status_code == 404


def test_notes_feed_level0_personal_context(client, db_session) -> None:
    """A.2 → Level 0: created notes surface as key_notes in personal context."""
    import asyncio

    from app.services.conversational.memory_service import MemoryService

    user_id = _login_user(client, db_session)
    item = _make_content_item(db_session)
    client.post(
        "/api/v1/me/notes",
        json={
            "content_item_id": str(item.id),
            "kind": "highlight",
            "body": "память — это не архив, а живое присутствие",
        },
    )

    memory = MemoryService(db_session)
    ctx = asyncio.run(memory.get_personal_context(user_id))

    assert any("живое присутствие" in note for note in ctx.key_notes)
    assert ctx.trace is not None and ctx.trace.get("num_notes") == 1
