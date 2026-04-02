from __future__ import annotations

from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.text_chunk import TextChunk
from app.schemas.content_items import (
    ContentFileDto,
    ContentItemCardDto,
    ContentItemDetailDto,
    PrimaryFileDto,
    TextStatusDto,
)


def to_file_dto(model: ContentFile) -> ContentFileDto:
    return ContentFileDto(
        id=model.id,
        storage_root_id=model.storage_root_id,
        file_name=model.file_name,
        media_format=model.media_format,
        mime_type=model.mime_type,
        is_primary=model.is_primary,
        is_available=model.is_available,
    )


def get_primary_file(model: ContentItem) -> ContentFile | None:
    for content_file in model.content_files:
        if content_file.is_primary:
            return content_file
    for content_file in model.content_files:
        if content_file.is_available:
            return content_file
    if model.content_files:
        return model.content_files[0]
    return None


def get_reader_type(model: ContentItem) -> str:
    primary_file = get_primary_file(model)
    if primary_file is None or primary_file.media_format is None:
        return "document-placeholder" if model.content_type == "document" else "book-placeholder"
    return {
        "fb2": "fb2-html",
        "epub": "epub-html",
        "pdf": "pdf-viewer",
    }.get(primary_file.media_format, "document-placeholder")


def to_card_dto(model: ContentItem) -> ContentItemCardDto:
    primary_file = get_primary_file(model)
    return ContentItemCardDto(
        id=model.id,
        content_type=model.content_type,
        title=model.title,
        language=model.language,
        publication_year=model.publication_year,
        summary=model.summary,
        has_text=model.has_text,
        has_cover=model.has_cover,
        metadata_quality=model.metadata_quality,
        contributors=[],
        primary_file=(
            PrimaryFileDto(
                id=primary_file.id,
                media_format=primary_file.media_format or "unknown",
                storage_root_id=primary_file.storage_root_id,
            )
            if primary_file is not None
            else None
        ),
        cover_url=(
            f"/api/v1/content-items/{model.id}/cover" if model.has_cover else None
        ),
    )


def to_detail_dto(model: ContentItem) -> ContentItemDetailDto:
    return ContentItemDetailDto(
        id=model.id,
        content_type=model.content_type,
        title=model.title,
        summary=model.summary,
        annotation=model.annotation,
        description=model.description,
        metadata_quality=model.metadata_quality,
        contributors=[],
        genres=[],
        tags=[],
        book_details=None,
        document_details=None,
        files=[to_file_dto(content_file) for content_file in model.content_files],
    )


def list_content_items(db: Session, q: str | None = None) -> list[ContentItem]:
    stmt = (
        select(ContentItem)
        .where(ContentItem.is_deleted.is_(False))
        .options(
            selectinload(ContentItem.content_files),
            selectinload(ContentItem.content_texts),
            selectinload(ContentItem.text_chunks),
        )
        .order_by(ContentItem.title.asc())
    )

    normalized_query = (q or "").strip()
    if normalized_query:
        search_pattern = f"%{normalized_query}%"
        stmt = stmt.where(
            or_(
                ContentItem.title.ilike(search_pattern),
                ContentItem.summary.ilike(search_pattern),
                ContentItem.annotation.ilike(search_pattern),
                ContentItem.description.ilike(search_pattern),
            )
        )

    return list(db.scalars(stmt))


def get_content_item(db: Session, content_item_id: UUID) -> ContentItem | None:
    stmt = select(ContentItem).where(
        ContentItem.id == content_item_id,
        ContentItem.is_deleted.is_(False),
    ).options(
        selectinload(ContentItem.content_files),
        selectinload(ContentItem.content_texts),
        selectinload(ContentItem.text_chunks),
    )
    return db.scalar(stmt)


def get_text_status(model: ContentItem) -> TextStatusDto:
    embedding_status = derive_embedding_status(model.text_chunks, model.has_text)
    return TextStatusDto(
        content_item_id=model.id,
        has_text=model.has_text,
        chunk_count=len(model.text_chunks),
        embedding_status=embedding_status,
    )


def derive_embedding_status(text_chunks: list[TextChunk], has_text: bool) -> str:
    if not has_text:
        return "not-indexed"
    if not text_chunks:
        return "pending"
    statuses = {chunk.embedding_status for chunk in text_chunks}
    if statuses == {"ready"}:
        return "ready"
    if "error" in statuses:
        return "error"
    if statuses <= {"pending", "skipped"}:
        return "pending"
    return "partial"
