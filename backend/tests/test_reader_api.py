from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.storage_root import StorageRoot
from app.models.text_chunk import TextChunk


def test_reader_descriptor_ready_for_fb2_returns_chunk_page_and_scoped_locator_seeds(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(name="Reader Root", source_type="nas", root_path=r"\\nas\reader")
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
    db_session.flush()

    content_text = ContentText(
        content_item_id=item.id,
        source_file_id=content_file.id,
        extraction_method="fb2-body",
        language="en",
        full_text="The road to the zone was quiet.\n\nRed knew better than to trust the silence.",
        char_count=78,
        token_estimate=16,
    )
    db_session.add(content_text)
    db_session.flush()

    db_session.add_all(
        [
            TextChunk(
                content_text_id=content_text.id,
                content_item_id=item.id,
                chunk_index=0,
                section_label="Chapter 1",
                locator_json={"chunkIndex": 0},
                chunk_text="The road to the zone was quiet.",
                char_start=0,
                char_end=30,
                token_count=7,
                embedding_status="pending",
            ),
            TextChunk(
                content_text_id=content_text.id,
                content_item_id=item.id,
                chunk_index=1,
                section_label=None,
                locator_json={"chunkIndex": 1},
                chunk_text="Red knew better than to trust the silence.",
                char_start=32,
                char_end=77,
                token_count=9,
                embedding_status="pending",
            ),
        ]
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read?chunk_offset=0&chunk_limit=1")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "fb2-html"
    assert payload["reader_status"] == "ready"
    assert payload["content_text_id"] == str(content_text.id)
    assert payload["content"] is None
    assert payload["total_chunks"] == 2
    assert payload["chunk_offset"] == 0
    assert payload["chunk_limit"] == 1
    assert len(payload["chunks"]) == 1
    assert payload["chunks"][0]["chunk_index"] == 0
    assert payload["chunks"][0]["section_label"] == "Chapter 1"
    assert payload["chunks"][0]["chunk_text"] == "The road to the zone was quiet."
    assert len(payload["locator_seeds"]) == 1
    assert payload["locator_seeds"][0]["label"] == "Chapter 1"
    assert payload["locator_seeds"][0]["locator"] == {"chunkIndex": 0}
    assert payload["chapters"] == []


def test_reader_descriptor_returns_empty_chunk_page_when_offset_exceeds_total(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(name="Reader Root", source_type="nas", root_path=r"\\nas\reader")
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
    db_session.flush()

    content_text = ContentText(
        content_item_id=item.id,
        source_file_id=content_file.id,
        extraction_method="fb2-body",
        language="en",
        full_text="The road to the zone was quiet.",
        char_count=30,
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
            char_end=30,
            token_count=7,
            embedding_status="pending",
        )
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read?chunk_offset=99&chunk_limit=20")
    assert response.status_code == 200
    payload = response.json()

    assert payload["content"] is None
    assert payload["chunks"] == []
    assert payload["locator_seeds"] == []
    assert payload["total_chunks"] == 1
    assert payload["chunk_offset"] == 99
    assert payload["chunk_limit"] == 20


def test_reader_descriptor_falls_back_to_plain_text_for_pdf_with_persisted_text(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(name="Docs Root", source_type="documents", root_path=r"D:\Docs")
    db_session.add(storage_root)
    db_session.flush()

    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="document",
        title="Stoicism Notes",
        has_text=True,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.flush()

    content_file = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path="notes.pdf",
        file_name="notes.pdf",
        media_format="pdf",
        mime_type="application/pdf",
        is_primary=True,
        is_available=True,
        extract_status="partial",
    )
    db_session.add(content_file)
    db_session.flush()

    db_session.add(
        ContentText(
            content_item_id=item.id,
            source_file_id=content_file.id,
            extraction_method="pdf-text",
            language="en",
            full_text="Control what you can control.",
            char_count=29,
            token_estimate=6,
        )
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "plain-text"
    assert payload["reader_status"] == "fallback"
    assert payload["content"]["text"] == "Control what you can control."
    assert payload["chunks"] == []
    assert payload["total_chunks"] == 0
    assert payload["chunk_offset"] == 0
    assert payload["chunk_limit"] == 20
    assert payload["locator_seeds"] == []
    assert payload["status_message"] == (
        "Используется базовое текстовое представление из persisted text layer."
    )


def test_reader_descriptor_reports_pending_when_text_layer_is_missing(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(name="EPUB Root", source_type="nas", root_path=r"\\nas\epub")
    db_session.add(storage_root)
    db_session.flush()

    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Stoic Primer",
        has_text=False,
        ingest_status="partial",
    )
    db_session.add(item)
    db_session.flush()

    db_session.add(
        ContentFile(
            content_item_id=item.id,
            storage_root_id=storage_root.id,
            relative_path="stoic-primer.epub",
            file_name="stoic-primer.epub",
            media_format="epub",
            mime_type="application/epub+zip",
            is_primary=True,
            is_available=True,
            extract_status="pending",
        )
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "epub-html"
    assert payload["reader_status"] == "pending"
    assert payload["content"] is None
    assert payload["chunks"] == []
    assert payload["total_chunks"] == 0
    assert payload["chunk_offset"] == 0
    assert payload["chunk_limit"] == 20
    assert payload["locator_seeds"] == []
    assert "Persisted text layer" in payload["status_message"]


def test_reader_descriptor_rejects_negative_chunk_offset(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(name="Reader Root", source_type="nas", root_path=r"\\nas\reader")
    db_session.add(storage_root)
    db_session.flush()

    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Picnic",
        has_text=False,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read?chunk_offset=-1&chunk_limit=20")
    assert response.status_code == 422


def test_reader_descriptor_rejects_oversized_chunk_limit(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(name="Reader Root", source_type="nas", root_path=r"\\nas\reader")
    db_session.add(storage_root)
    db_session.flush()

    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Picnic",
        has_text=False,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read?chunk_offset=0&chunk_limit=101")
    assert response.status_code == 422