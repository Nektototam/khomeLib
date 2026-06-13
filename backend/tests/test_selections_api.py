"""Tests for the saved selection / reading list API (spec 022, A.2).

Identity is session-scoped (A.1); selections are user-scoped and idempotent.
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


def test_add_to_selection_requires_authentication(client, db_session) -> None:
    item = _make_content_item(db_session)
    response = client.post(
        "/api/v1/me/selection",
        json={"content_item_id": str(item.id)},
    )
    assert response.status_code == 401


def test_add_and_list_selection(client, db_session) -> None:
    _login_user(client, db_session)
    item = _make_content_item(db_session)

    created = client.post(
        "/api/v1/me/selection",
        json={
            "content_item_id": str(item.id),
            "note": "стоит вернуться к идее самопреодоления",
            "source": "chat",
        },
    )
    assert created.status_code == 201
    body = created.json()
    assert body["content_item_id"] == str(item.id)
    assert body["source"] == "chat"

    listing = client.get("/api/v1/me/selection")
    assert listing.status_code == 200
    data = listing.json()
    assert data["total"] == 1
    assert data["items"][0]["id"] == body["id"]
    assert data["items"][0]["title"] == "Так говорил Заратустра"


def test_add_to_selection_is_idempotent(client, db_session) -> None:
    _login_user(client, db_session)
    item = _make_content_item(db_session)

    first = client.post(
        "/api/v1/me/selection",
        json={"content_item_id": str(item.id), "source": "chat"},
    )
    second = client.post(
        "/api/v1/me/selection",
        json={"content_item_id": str(item.id), "source": "catalog"},
    )
    assert first.status_code == 201
    assert second.status_code == 201
    # Same row returned; no duplicate entry created.
    assert first.json()["id"] == second.json()["id"]

    listing = client.get("/api/v1/me/selection")
    assert listing.json()["total"] == 1


def test_add_to_selection_unknown_content_item_returns_404(client, db_session) -> None:
    _login_user(client, db_session)
    response = client.post(
        "/api/v1/me/selection",
        json={"content_item_id": "00000000-0000-0000-0000-000000000000"},
    )
    assert response.status_code == 404


def test_selection_is_user_scoped(client, db_session) -> None:
    _login_user(client, db_session, username="owner")
    item = _make_content_item(db_session)
    created = client.post(
        "/api/v1/me/selection",
        json={"content_item_id": str(item.id)},
    )
    assert created.status_code == 201

    _login_user(client, db_session, username="intruder")
    listing = client.get("/api/v1/me/selection")
    assert listing.status_code == 200
    assert listing.json()["total"] == 0


def test_remove_from_selection(client, db_session) -> None:
    _login_user(client, db_session)
    item = _make_content_item(db_session)
    created = client.post(
        "/api/v1/me/selection",
        json={"content_item_id": str(item.id)},
    )
    selection_id = created.json()["id"]

    deleted = client.delete(f"/api/v1/me/selection/{selection_id}")
    assert deleted.status_code == 204

    listing = client.get("/api/v1/me/selection")
    assert listing.json()["total"] == 0


def test_remove_other_users_selection_returns_404(client, db_session) -> None:
    _login_user(client, db_session, username="owner")
    item = _make_content_item(db_session)
    created = client.post(
        "/api/v1/me/selection",
        json={"content_item_id": str(item.id)},
    )
    selection_id = created.json()["id"]

    _login_user(client, db_session, username="intruder")
    deleted = client.delete(f"/api/v1/me/selection/{selection_id}")
    assert deleted.status_code == 404
