from sqlalchemy.orm import Session

from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot
from app.services import auth as auth_service

PASSWORD = "password123"


def _create_content_item(db_session: Session) -> ContentItem:
    storage_root = StorageRoot(
        name="Reader Root",
        source_type="local",
        root_path=r"D:\\Reader",
    )
    db_session.add(storage_root)
    db_session.flush()
    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Picnic",
        has_text=True,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.commit()
    db_session.refresh(item)
    return item


def test_reader_state_is_persisted_per_user(client, db_session: Session) -> None:
    item = _create_content_item(db_session)
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert response.status_code == 201

    save_response = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {"chunk_offset": 20, "chunk_limit": 20},
            "progress_percent": 33,
            "view_preferences": {"theme": "sepia"},
        },
    )
    assert save_response.status_code == 200
    payload = save_response.json()
    assert payload["content_item_id"] == str(item.id)
    assert payload["content_item_title"] == "Roadside Picnic"
    assert payload["progress_percent"] == 33

    get_response = client.get(f"/api/v1/me/content-items/{item.id}/reader-state")
    assert get_response.status_code == 200
    assert get_response.json()["view_preferences"] == {"theme": "sepia"}

    context_response = client.get("/api/v1/me/context")
    assert context_response.status_code == 200
    context_payload = context_response.json()
    assert context_payload["user"]["username"] == "owner"
    assert context_payload["continue_reading"][0]["content_item_id"] == str(item.id)
    assert context_payload["recently_opened"][0]["content_item_title"] == "Roadside Picnic"


def test_personal_context_does_not_leak_between_users(client, db_session: Session) -> None:
    item = _create_content_item(db_session)
    owner_response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert owner_response.status_code == 201

    save_response = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {"chunk_offset": 40, "chunk_limit": 20},
            "progress_percent": 70,
            "view_preferences": {},
        },
    )
    assert save_response.status_code == 200

    client.cookies.clear()
    second_response = client.post(
        "/api/v1/auth/register",
        json={"username": "reader", "password": PASSWORD},
    )
    assert second_response.status_code == 201

    context_response = client.get("/api/v1/me/context")
    assert context_response.status_code == 200
    context_payload = context_response.json()
    assert context_payload["continue_reading"] == []
    assert context_payload["recently_opened"] == []

    missing_state_response = client.get(f"/api/v1/me/content-items/{item.id}/reader-state")
    assert missing_state_response.status_code == 404
