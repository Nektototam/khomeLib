from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot


def test_list_content_items_from_db(client, db_session: Session) -> None:
    storage_root = StorageRoot(
        name="Main NAS Library",
        source_type="nas",
        root_path=r"\\nas\books",
        priority=100,
    )
    db_session.add(storage_root)
    db_session.flush()
    db_session.add(
        ContentItem(
            storage_root_id=storage_root.id,
            content_type="book",
            title="Пикник на обочине",
            language="ru",
            publication_year=1972,
            summary="Философская НФ",
            has_text=True,
            metadata_quality="normalized",
        )
    )
    db_session.commit()

    response = client.get("/api/v1/content-items")
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["title"] == "Пикник на обочине"
    assert payload["items"][0]["has_text"] is True


def test_get_content_item_detail_and_text_status(client, db_session: Session) -> None:
    storage_root = StorageRoot(
        name="Notes Root",
        source_type="documents",
        root_path=r"D:\Notes",
    )
    db_session.add(storage_root)
    db_session.flush()
    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="document",
        title="Stoicism Notes",
        summary="Личные заметки по стоицизму",
        annotation="Короткий документ",
        description="Черновые заметки",
        has_text=False,
        metadata_quality="raw",
    )
    db_session.add(item)
    db_session.flush()
    db_session.add(
        ContentFile(
            content_item_id=item.id,
            storage_root_id=storage_root.id,
            relative_path="stoicism/notes.pdf",
            file_name="notes.pdf",
            media_format="pdf",
            mime_type="application/pdf",
            is_primary=True,
            is_available=True,
            extract_status="partial",
        )
    )
    db_session.commit()
    db_session.refresh(item)

    detail_response = client.get(f"/api/v1/content-items/{item.id}")
    assert detail_response.status_code == 200
    detail = detail_response.json()
    assert detail["title"] == "Stoicism Notes"
    assert len(detail["files"]) == 1
    assert detail["files"][0]["file_name"] == "notes.pdf"

    text_status_response = client.get(f"/api/v1/content-items/{item.id}/text-status")
    assert text_status_response.status_code == 200
    text_status = text_status_response.json()
    assert text_status["has_text"] is False
    assert text_status["chunk_count"] == 0
    assert text_status["embedding_status"] == "not-indexed"

    files_response = client.get(f"/api/v1/content-items/{item.id}/files")
    assert files_response.status_code == 200
    files_payload = files_response.json()
    assert len(files_payload) == 1
    assert files_payload[0]["media_format"] == "pdf"


def test_content_item_read_descriptor(client, db_session: Session) -> None:
    storage_root = StorageRoot(
        name="Books Root",
        source_type="nas",
        root_path=r"\\nas\fiction",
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
        ContentFile(
            content_item_id=item.id,
            storage_root_id=storage_root.id,
            relative_path="strugatsky/roadside-picnic.fb2",
            file_name="roadside-picnic.fb2",
            media_format="fb2",
            mime_type="application/x-fictionbook+xml",
            is_primary=True,
            is_available=True,
            extract_status="indexed",
        )
    )
    db_session.commit()
    db_session.refresh(item)

    list_response = client.get("/api/v1/content-items")
    assert list_response.status_code == 200
    list_payload = list_response.json()
    assert list_payload["items"][0]["primary_file"]["media_format"] == "fb2"

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()
    assert payload["readerType"] == "fb2-html"
    assert payload["sourceFileId"] is not None
    assert payload["chapters"] == []


def test_missing_content_item_returns_404(client) -> None:
    missing_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    response = client.get(f"/api/v1/content-items/{missing_id}")
    assert response.status_code == 404
