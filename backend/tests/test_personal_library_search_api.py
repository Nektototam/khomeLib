from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.storage_root import StorageRoot

PASSWORD = "password123"


def _create_searchable_item(db_session: Session) -> tuple[ContentItem, ContentFile]:
    storage_root = StorageRoot(
        name="Personal Search Root",
        source_type="local",
        root_path=r"D:\\Reader",
    )
    db_session.add(storage_root)
    db_session.flush()

    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Picnic",
        summary="Классика о Зоне.",
        searchable_metadata_text="Roadside Picnic classic zone",
        has_text=True,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.flush()

    source_file = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path="roadside-picnic.fb2",
        file_name="roadside-picnic.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_primary=True,
        is_available=True,
        content_signature="sig-v1",
        extract_status="indexed",
    )
    db_session.add(source_file)
    db_session.flush()

    db_session.add(
        ContentText(
            content_item_id=item.id,
            source_file_id=source_file.id,
            extraction_method="fb2-body",
            language="en",
            full_text="The quiet road to the Zone was empty. Quiet road, long silence.",
            char_count=64,
            token_estimate=12,
        )
    )
    db_session.commit()
    db_session.refresh(item)
    db_session.refresh(source_file)
    return item, source_file


def test_personal_full_text_search_is_isolated_per_user(client, db_session: Session) -> None:
    item, _source_file = _create_searchable_item(db_session)

    owner_response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert owner_response.status_code == 201

    add_response = client.post(f"/api/v1/me/content-items/{item.id}/personal-copy")
    assert add_response.status_code == 200
    assert add_response.json()["availability_status"] == "ready"
    assert add_response.json()["can_search_full_text"] is True

    owner_search_response = client.post(
        "/api/v1/me/search/full-text",
        json={"query": "quiet road", "limit": 10, "offset": 0},
    )
    assert owner_search_response.status_code == 200
    owner_payload = owner_search_response.json()
    assert owner_payload["search_scope"] == "personal-full-text"
    assert owner_payload["total"] == 1
    assert owner_payload["items"][0]["content_item_title"] == "Roadside Picnic"
    assert owner_payload["items"][0]["availability_status"] == "ready"
    assert "quiet road" in owner_payload["items"][0]["snippet"].lower()

    client.cookies.clear()

    reader_response = client.post(
        "/api/v1/auth/register",
        json={"username": "reader", "password": PASSWORD},
    )
    assert reader_response.status_code == 201

    reader_search_before_add = client.post(
        "/api/v1/me/search/full-text",
        json={"query": "quiet road", "limit": 10, "offset": 0},
    )
    assert reader_search_before_add.status_code == 200
    assert reader_search_before_add.json()["total"] == 0
    assert reader_search_before_add.json()["items"] == []

    reader_add_response = client.post(f"/api/v1/me/content-items/{item.id}/personal-copy")
    assert reader_add_response.status_code == 200
    assert reader_add_response.json()["availability_status"] == "ready"

    reader_search_after_add = client.post(
        "/api/v1/me/search/full-text",
        json={"query": "quiet road", "limit": 10, "offset": 0},
    )
    assert reader_search_after_add.status_code == 200
    assert reader_search_after_add.json()["total"] == 1
    assert reader_search_after_add.json()["items"][0]["content_item_id"] == str(item.id)


def test_personal_full_text_search_marks_hits_as_stale_when_source_signature_changes(
    client,
    db_session: Session,
) -> None:
    item, source_file = _create_searchable_item(db_session)

    register_response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert register_response.status_code == 201

    add_response = client.post(f"/api/v1/me/content-items/{item.id}/personal-copy")
    assert add_response.status_code == 200
    assert add_response.json()["availability_status"] == "ready"

    source_file.content_signature = "sig-v2"
    db_session.commit()

    search_response = client.post(
        "/api/v1/me/search/full-text",
        json={"query": "quiet road", "limit": 10, "offset": 0},
    )
    assert search_response.status_code == 200
    payload = search_response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["availability_status"] == "stale"