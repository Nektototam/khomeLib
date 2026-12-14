from uuid import uuid4

from sqlalchemy.orm import Session

from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.storage_root import StorageRoot

PASSWORD = "password123"


def _create_content_item(db_session: Session) -> ContentItem:
    storage_root = StorageRoot(
        name="Reader Root",
        source_type="local",
        root_path=rf"D:\\Reader\\{uuid4()}",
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
            "current_locator": {"anchor_id": "chapter-1", "navigation_mode": "chapters"},
            "progress_percent": 33,
            "view_preferences": {"theme": "sepia"},
        },
    )
    assert save_response.status_code == 200
    payload = save_response.json()
    assert payload["content_item_id"] == str(item.id)
    assert payload["content_item_title"] == "Roadside Picnic"
    assert payload["progress_percent"] == 33
    assert payload["current_place_label"] == "Последнее место"
    assert payload["current_place_hint"] is None
    assert payload["has_meaningful_progress"] is True

    get_response = client.get(f"/api/v1/me/content-items/{item.id}/reader-state")
    assert get_response.status_code == 200
    assert get_response.json()["view_preferences"] == {"theme": "sepia"}

    context_response = client.get("/api/v1/me/context")
    assert context_response.status_code == 200
    context_payload = context_response.json()
    assert context_payload["user"]["username"] == "owner"
    assert context_payload["continue_reading"][0]["content_item_id"] == str(item.id)
    assert context_payload["recently_opened"][0]["content_item_title"] == "Roadside Picnic"
    assert context_payload["continue_reading"][0]["current_place_label"] == "Последнее место"


def test_weak_default_reader_update_does_not_clobber_saved_progress(client, db_session: Session) -> None:
    item = _create_content_item(db_session)
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert response.status_code == 201

    first_save = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-3",
                "navigation_mode": "chapters",
                "navigation_label": "Глава 3",
                "navigation_hint": "Середина книги",
            },
            "progress_percent": 64,
            "view_preferences": {"theme": "sepia"},
        },
    )
    assert first_save.status_code == 200

    weak_default_save = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-1",
                "navigation_mode": "chapters",
                "reader_type": "fb2-html",
            },
            "progress_percent": 0,
            "view_preferences": {"reader_type": "fb2-html", "source_format": "fb2"},
        },
    )
    assert weak_default_save.status_code == 200
    payload = weak_default_save.json()

    assert payload["progress_percent"] == 64
    assert payload["current_locator"]["anchor_id"] == "chapter-3"
    assert payload["current_place_label"] == "Глава 3"
    assert payload["current_place_hint"] == "Середина книги"
    assert payload["open_count"] == 2
    assert payload["view_preferences"] == {"theme": "sepia"}


def test_zero_progress_update_with_navigation_label_does_not_clobber_saved_progress(
    client, db_session: Session
) -> None:
    item = _create_content_item(db_session)
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert response.status_code == 201

    first_save = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-3",
                "navigation_mode": "chapters",
                "navigation_label": "Глава 3",
                "paragraph_index": 42,
                "char_offset": 18000,
            },
            "progress_percent": 64,
            "view_preferences": {"theme": "sepia"},
        },
    )
    assert first_save.status_code == 200

    zen_zero_reset = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-1",
                "navigation_mode": "chapters",
                "navigation_label": "Глава 1",
                "paragraph_index": 0,
                "char_offset": 0,
                "chunk_offset": 0,
                "chunk_limit": 1800,
                "reader_type": "fb2-html",
            },
            "progress_percent": 0,
            "view_preferences": {"reader_type": "fb2-html", "saved_places": []},
        },
    )
    assert zen_zero_reset.status_code == 200
    payload = zen_zero_reset.json()

    assert payload["progress_percent"] == 64
    assert payload["current_locator"]["anchor_id"] == "chapter-3"
    assert payload["current_locator"]["paragraph_index"] == 42


def test_reader_state_update_preserves_saved_places_with_partial_view_preferences(client, db_session: Session) -> None:
    item = _create_content_item(db_session)
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert response.status_code == 201

    initial_save = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-1",
                "navigation_mode": "chapters",
                "navigation_label": "Глава 1",
            },
            "progress_percent": 24,
            "view_preferences": {
                "theme": "sepia",
                "saved_places": [
                    {
                        "id": "anchor:chapter-1",
                        "label": "Выделенный фрагмент",
                        "hint": "Глава 1 · Важная мысль",
                        "anchor_id": "chapter-1",
                        "created_at": "2026-04-06T10:00:00Z",
                    }
                ],
            },
        },
    )
    assert initial_save.status_code == 200

    follow_up_save = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-2",
                "navigation_mode": "chapters",
                "navigation_label": "Глава 2",
            },
            "progress_percent": 51,
            "view_preferences": {
                "reader_type": "fb2-html",
                "source_format": "fb2",
            },
        },
    )
    assert follow_up_save.status_code == 200
    payload = follow_up_save.json()

    assert payload["progress_percent"] == 51
    assert payload["view_preferences"]["theme"] == "sepia"
    assert payload["view_preferences"]["reader_type"] == "fb2-html"
    assert payload["view_preferences"]["source_format"] == "fb2"
    assert payload["view_preferences"]["saved_places"] == [
        {
            "id": "anchor:chapter-1",
            "label": "Выделенный фрагмент",
            "hint": "Глава 1 · Важная мысль",
            "anchor_id": "chapter-1",
            "created_at": "2026-04-06T10:00:00Z",
        }
    ]


def test_reader_state_update_merges_nested_reader_preferences_v1_field_by_field(
    client, db_session: Session
) -> None:
    item = _create_content_item(db_session)
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert response.status_code == 201

    initial_save = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-1",
                "navigation_mode": "chapters",
                "navigation_label": "Глава 1",
            },
            "progress_percent": 24,
            "view_preferences": {
                "saved_places": [
                    {
                        "id": "anchor:chapter-1",
                        "label": "Выделенный фрагмент",
                        "hint": "Глава 1 · Важная мысль",
                        "anchor_id": "chapter-1",
                        "created_at": "2026-04-06T10:00:00Z",
                    }
                ],
                "reader_preferences_v1": {
                    "theme": "sepia",
                    "font_family": "serif",
                    "text_scale": "default",
                    "line_height": "normal",
                    "content_width": "standard",
                },
            },
        },
    )
    assert initial_save.status_code == 200

    follow_up_save = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-2",
                "navigation_mode": "chapters",
                "navigation_label": "Глава 2",
            },
            "progress_percent": 51,
            "view_preferences": {
                "reader_preferences_v1": {
                    "theme": "dark",
                    "content_width": "wide",
                },
                "reader_type": "fb2-html",
            },
        },
    )
    assert follow_up_save.status_code == 200
    payload = follow_up_save.json()

    assert payload["view_preferences"]["reader_type"] == "fb2-html"
    assert payload["view_preferences"]["saved_places"] == [
        {
            "id": "anchor:chapter-1",
            "label": "Выделенный фрагмент",
            "hint": "Глава 1 · Важная мысль",
            "anchor_id": "chapter-1",
            "created_at": "2026-04-06T10:00:00Z",
        }
    ]
    assert payload["view_preferences"]["reader_preferences_v1"] == {
        "theme": "dark",
        "font_family": "serif",
        "text_scale": "default",
        "line_height": "normal",
        "content_width": "wide",
    }


def test_completed_book_can_restart_after_meaningful_update(client, db_session: Session) -> None:
    item = _create_content_item(db_session)
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert response.status_code == 201

    completed_save = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-final",
                "navigation_mode": "chapters",
                "navigation_label": "Финал",
            },
            "progress_percent": 100,
            "view_preferences": {},
        },
    )
    assert completed_save.status_code == 200
    assert completed_save.json()["completed_at"] is not None

    restart_save = client.put(
        f"/api/v1/me/content-items/{item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-1",
                "navigation_mode": "chapters",
                "navigation_label": "Глава 1",
                "navigation_hint": "Новое чтение",
            },
            "progress_percent": 12,
            "view_preferences": {"theme": "paper"},
        },
    )
    assert restart_save.status_code == 200
    payload = restart_save.json()

    assert payload["progress_percent"] == 12
    assert payload["completed_at"] is None
    assert payload["current_place_label"] == "Глава 1"
    assert payload["current_place_hint"] == "Новое чтение"
    assert payload["view_preferences"] == {"theme": "paper"}


def test_personal_context_orders_recent_items_and_exposes_continuity_summary(client, db_session: Session) -> None:
    first_item = _create_content_item(db_session)
    second_item = _create_content_item(db_session)

    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert response.status_code == 201

    first_save = client.put(
        f"/api/v1/me/content-items/{first_item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-1",
                "navigation_mode": "chapters",
                "navigation_label": "Первая глава",
            },
            "progress_percent": 18,
            "view_preferences": {},
        },
    )
    assert first_save.status_code == 200

    second_save = client.put(
        f"/api/v1/me/content-items/{second_item.id}/reader-state",
        json={
            "current_locator": {
                "anchor_id": "chapter-7",
                "navigation_mode": "chapters",
                "navigation_label": "Глава 7",
                "navigation_hint": "Кульминация",
            },
            "progress_percent": 72,
            "view_preferences": {},
        },
    )
    assert second_save.status_code == 200

    context_response = client.get("/api/v1/me/context")
    assert context_response.status_code == 200
    payload = context_response.json()

    assert [entry["content_item_id"] for entry in payload["continue_reading"][:2]] == [
        str(second_item.id),
        str(first_item.id),
    ]
    assert payload["continue_reading"][0]["current_place_label"] == "Глава 7"
    assert payload["continue_reading"][0]["current_place_hint"] == "Кульминация"
    assert payload["continue_reading"][0]["has_meaningful_progress"] is True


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
            "current_locator": {"anchor_id": "chapter-2", "navigation_mode": "chapters"},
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


def test_personal_copy_can_be_deleted_explicitly(client, db_session: Session) -> None:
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
    db_session.flush()
    db_session.add(
        ContentText(
            content_item_id=item.id,
            extraction_method="fb2-body",
            language="en",
            full_text="The road to the zone was quiet.",
            char_count=30,
            token_estimate=7,
        )
    )
    db_session.commit()

    register_response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert register_response.status_code == 201

    read_response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert read_response.status_code == 200
    assert read_response.json()["personal_copy"]["storage_scope"] == "user-library"

    copy_response = client.get(f"/api/v1/me/content-items/{item.id}/personal-copy")
    assert copy_response.status_code == 200
    assert copy_response.json()["char_count"] == 31

    delete_response = client.delete(f"/api/v1/me/content-items/{item.id}/personal-copy")
    assert delete_response.status_code == 204

    missing_copy_response = client.get(f"/api/v1/me/content-items/{item.id}/personal-copy")
    assert missing_copy_response.status_code == 200
    assert missing_copy_response.json()["availability_status"] == "absent"
    assert missing_copy_response.json()["can_search_full_text"] is False


def test_opened_book_appears_in_personal_context_via_personal_copy(client, db_session: Session) -> None:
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
    db_session.flush()
    db_session.add(
        ContentText(
            content_item_id=item.id,
            extraction_method="fb2-body",
            language="en",
            full_text="The road to the zone was quiet.",
            char_count=31,
            token_estimate=7,
        )
    )
    db_session.commit()

    register_response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert register_response.status_code == 201

    read_response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert read_response.status_code == 200
    assert read_response.json()["personal_copy"]["storage_scope"] == "user-library"

    context_response = client.get("/api/v1/me/context")
    assert context_response.status_code == 200
    payload = context_response.json()
    assert payload["continue_reading"][0]["content_item_id"] == str(item.id)
    assert payload["continue_reading"][0]["content_item_title"] == "Roadside Picnic"
    assert payload["recently_opened"][0]["content_item_id"] == str(item.id)


def test_lyceum_trail_entry_is_persisted_and_can_be_saved(
    client,
    db_session: Session,
) -> None:
    item = _create_content_item(db_session)
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert response.status_code == 201

    create_response = client.post(
        "/api/v1/me/lyceum-trail/entries",
        json={
            "mode": "passage",
            "content_item_id": str(item.id),
            "title": "Roadside Picnic",
            "fragment": "Счастье для всех, даром.",
            "place_label": "Финал",
            "place_hint": "Последний диалог",
            "question": "Что значит этот фрагмент?",
            "answer": "Это предел надежды внутри мира книги.",
            "source_titles": ["Roadside Picnic"],
            "source_session_id": "session-1",
            "source_message_id": "message-1",
        },
    )
    assert create_response.status_code == 200
    entry_payload = create_response.json()
    assert entry_payload["mode"] == "passage"
    assert entry_payload["saved_at"] is None

    trail_response = client.get("/api/v1/me/lyceum-trail")
    assert trail_response.status_code == 200
    trail_payload = trail_response.json()
    assert trail_payload["recent"][0]["source_message_id"] == "message-1"
    assert trail_payload["saved"] == []

    save_response = client.put(
        f"/api/v1/me/lyceum-trail/entries/{entry_payload['id']}/saved"
    )
    assert save_response.status_code == 200
    assert save_response.json()["saved_at"] is not None

    saved_trail_response = client.get("/api/v1/me/lyceum-trail")
    assert saved_trail_response.status_code == 200
    saved_payload = saved_trail_response.json()
    assert saved_payload["recent"][0]["id"] == entry_payload["id"]
    assert saved_payload["saved"][0]["id"] == entry_payload["id"]

    unsave_response = client.delete(
        f"/api/v1/me/lyceum-trail/entries/{entry_payload['id']}/saved"
    )
    assert unsave_response.status_code == 204

    final_trail_response = client.get("/api/v1/me/lyceum-trail")
    assert final_trail_response.status_code == 200
    final_payload = final_trail_response.json()
    assert final_payload["saved"] == []


def test_lyceum_trail_upserts_by_source_message_id(
    client,
    db_session: Session,
) -> None:
    item = _create_content_item(db_session)
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert response.status_code == 201

    first_response = client.post(
        "/api/v1/me/lyceum-trail/entries",
        json={
            "mode": "book",
            "content_item_id": str(item.id),
            "title": "Roadside Picnic",
            "question": "О чём книга?",
            "answer": "О зоне и людях рядом с ней.",
            "source_titles": ["Roadside Picnic"],
            "source_session_id": "session-1",
            "source_message_id": "message-1",
        },
    )
    assert first_response.status_code == 200
    first_payload = first_response.json()

    second_response = client.post(
        "/api/v1/me/lyceum-trail/entries",
        json={
            "mode": "book",
            "content_item_id": str(item.id),
            "title": "Roadside Picnic",
            "question": "О чём книга?",
            "answer": "О зоне, надежде и цене человеческих желаний.",
            "source_titles": ["Roadside Picnic", "Roadside Picnic"],
            "source_session_id": "session-1",
            "source_message_id": "message-1",
        },
    )
    assert second_response.status_code == 200
    second_payload = second_response.json()

    assert second_payload["id"] == first_payload["id"]
    assert (
        second_payload["answer"]
        == "О зоне, надежде и цене человеческих желаний."
    )
    assert second_payload["source_titles"] == ["Roadside Picnic"]

    trail_response = client.get("/api/v1/me/lyceum-trail")
    assert trail_response.status_code == 200
    trail_payload = trail_response.json()
    assert len(trail_payload["recent"]) == 1
    assert trail_payload["recent"][0]["id"] == first_payload["id"]
