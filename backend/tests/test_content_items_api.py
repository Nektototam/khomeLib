from pathlib import Path

from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.storage_root import StorageRoot
from app.models.text_chunk import TextChunk

PASSWORD = "password123"


def _register_reader_user(client) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "reader", "password": PASSWORD},
    )
    assert response.status_code == 201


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


def test_list_content_items_supports_simple_search_and_pagination(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Search Root",
        source_type="documents",
        root_path=r"D:\Search",
    )
    db_session.add(storage_root)
    db_session.flush()
    db_session.add_all(
        [
            ContentItem(
                storage_root_id=storage_root.id,
                content_type="document",
                title="Stoicism Notes",
                summary="Практики стоицизма",
                has_text=True,
            ),
            ContentItem(
                storage_root_id=storage_root.id,
                content_type="document",
                title="Epicurean Notes",
                summary="Практики эпикуреизма",
                has_text=False,
            ),
            ContentItem(
                storage_root_id=storage_root.id,
                content_type="book",
                title="Stoic Fiction",
                summary="Роман с философским оттенком",
                has_text=True,
            ),
        ]
    )
    db_session.commit()

    response = client.get("/api/v1/content-items", params={"q": "Stoic", "limit": 1, "offset": 0})
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 2
    assert payload["limit"] == 1
    assert payload["offset"] == 0
    assert len(payload["items"]) == 1
    assert payload["items"][0]["title"] == "Stoic Fiction"

    second_page = client.get(
        "/api/v1/content-items",
        params={"q": "Stoic", "limit": 1, "offset": 1},
    )
    assert second_page.status_code == 200
    second_payload = second_page.json()
    assert second_payload["total"] == 2
    assert len(second_payload["items"]) == 1
    assert second_payload["items"][0]["title"] == "Stoicism Notes"


def test_list_content_items_supports_server_side_filters(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Filtered Root",
        source_type="nas",
        root_path=r"D:\Filtered",
    )
    db_session.add(storage_root)
    db_session.flush()

    matching_item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Picnic",
        language="ru",
        summary="Зона и артефакты",
        has_text=True,
        metadata_quality="normalized",
    )
    excluded_by_type = ContentItem(
        storage_root_id=storage_root.id,
        content_type="document",
        title="Roadside Notes",
        language="ru",
        summary="Документ про зону",
        has_text=True,
        metadata_quality="normalized",
    )
    excluded_by_format = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Manual",
        language="ru",
        summary="Технический PDF",
        has_text=True,
        metadata_quality="normalized",
    )
    excluded_by_has_text = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Archive",
        language="ru",
        summary="Без текстового слоя",
        has_text=False,
        metadata_quality="normalized",
    )
    excluded_by_quality = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Draft",
        language="ru",
        summary="Сырые метаданные",
        has_text=True,
        metadata_quality="raw",
    )
    excluded_by_language = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Essay",
        language="en",
        summary="English edition",
        has_text=True,
        metadata_quality="normalized",
    )

    db_session.add_all(
        [
            matching_item,
            excluded_by_type,
            excluded_by_format,
            excluded_by_has_text,
            excluded_by_quality,
            excluded_by_language,
        ]
    )
    db_session.flush()

    db_session.add_all(
        [
            ContentFile(
                content_item_id=matching_item.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-picnic.fb2",
                file_name="roadside-picnic.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [
                        {"displayName": "Аркадий Стругацкий", "role": "author"},
                        {"displayName": "Борис Стругацкий", "role": "author"},
                    ],
                    "seriesName": "Мир Полудня",
                    "seriesPosition": 1,
                },
            ),
            ContentFile(
                content_item_id=excluded_by_type.id,
                storage_root_id=storage_root.id,
                relative_path="docs/roadside-notes.fb2",
                file_name="roadside-notes.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_format.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-manual.pdf",
                file_name="roadside-manual.pdf",
                media_format="pdf",
                mime_type="application/pdf",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "pdf",
                    "authors": [{"displayName": "Другой Автор", "role": "author"}],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_has_text.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-archive.fb2",
                file_name="roadside-archive.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="partial",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_quality.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-draft.fb2",
                file_name="roadside-draft.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_language.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-essay.fb2",
                file_name="roadside-essay.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                },
            ),
        ]
    )
    db_session.commit()

    response = client.get(
        "/api/v1/content-items",
        params={
            "q": "Roadside",
            "content_type": "book",
            "author": "Стругацкий",
            "language": "RU",
            "media_format": "FB2",
            "has_text": "true",
            "metadata_quality": "normalized",
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert [item["title"] for item in payload["items"]] == ["Roadside Picnic"]
    assert [contributor["display_name"] for contributor in payload["items"][0]["contributors"]] == [
        "Аркадий Стругацкий",
        "Борис Стругацкий",
    ]
    assert payload["items"][0]["series_name"] == "Мир Полудня"
    assert payload["items"][0]["series_position"] == 1.0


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
    assert text_status["prepared_segment_count"] == 0
    assert text_status["chunk_count"] == 0
    assert text_status["embedding_status"] == "not-indexed"
    assert text_status["text_storage_strategy"] == "metadata-only"

    files_response = client.get(f"/api/v1/content-items/{item.id}/files")
    assert files_response.status_code == 200
    files_payload = files_response.json()
    assert len(files_payload) == 1
    assert files_payload[0]["media_format"] == "pdf"


def test_content_item_read_descriptor(client, db_session: Session) -> None:
    _register_reader_user(client)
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
    db_session.flush()
    content_text = ContentText(
        content_item_id=item.id,
        source_file_id=item.content_files[0].id,
        extraction_method="fb2-body",
        language="en",
        full_text="The road to the zone was quiet.",
        char_count=31,
        token_estimate=7,
    )
    db_session.add(content_text)
    db_session.flush()
    db_session.add(
        TextChunk(
            content_text_id=content_text.id,
            content_item_id=item.id,
            chunk_index=0,
            section_label="Chapter 1",
            locator_json={"chunkIndex": 0},
            chunk_text="The road to the zone was quiet.",
            char_start=0,
            char_end=31,
            token_count=7,
            embedding_status="pending",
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
    assert payload["reader_type"] == "fb2-html"
    assert payload["reader_status"] == "ready"
    assert payload["source_file_id"] is not None
    assert payload["content"] is None
    assert payload["total_chunks"] == 1
    assert payload["chunk_offset"] == 0
    assert payload["chunk_limit"] == 20
    assert payload["personal_copy"]["storage_scope"] == "user-library"
    assert payload["chunks"] == [
        {
            "chunk_index": 0,
            "section_label": "Chapter 1",
            "chunk_text": "The road to the zone was quiet.",
            "char_start": 0,
                "char_end": 31,
        }
    ]
    assert payload["locator_seeds"][0]["label"] == "Chapter 1"
    assert payload["chapters"] == []


def test_download_content_file(client, db_session: Session, tmp_path: Path) -> None:
    root_dir = tmp_path / "downloads"
    root_dir.mkdir()
    file_path = root_dir / "roadside-picnic.fb2"
    file_path.write_text("Roadside Picnic", encoding="utf-8")

    storage_root = StorageRoot(
        name="Downloads Root",
        source_type="local",
        root_path=str(root_dir),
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
    content_file = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path="roadside-picnic.fb2",
        file_name="roadside-picnic.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_primary=True,
        is_available=True,
        extract_status="indexed",
    )
    db_session.add(content_file)
    db_session.commit()

    response = client.get(f"/api/v1/content-files/{content_file.id}/download")
    assert response.status_code == 200
    assert response.content == b"Roadside Picnic"
    assert 'attachment; filename="roadside-picnic.fb2"' in response.headers["content-disposition"]


def test_missing_content_item_returns_404(client) -> None:
    missing_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    response = client.get(f"/api/v1/content-items/{missing_id}")
    assert response.status_code == 404
