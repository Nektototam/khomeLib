from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.text_chunk import TextChunk
from app.schemas.reader import (
    ReaderChunkPageDto,
    ReaderContentDto,
    ReaderDescriptorDto,
    ReaderLocatorSeedDto,
)
from app.services import content_items as content_items_service
from app.services.ingestion import extract_text_on_demand


def build_reader_descriptor(item: ContentItem, db: Session) -> ReaderDescriptorDto:
    return build_reader_descriptor_paginated(item, chunk_offset=0, chunk_limit=20, db=db)


def build_reader_descriptor_paginated(
    item: ContentItem,
    chunk_offset: int,
    chunk_limit: int,
    db: Session,
) -> ReaderDescriptorDto:
    source_file = content_items_service.get_primary_file(item)
    preferred_text = get_preferred_content_text(item, source_file)
    relevant_chunks = get_relevant_chunks(item.text_chunks, preferred_text)

    # Lazy-load full_text if not yet cached but the item has indexed text (ADR-0003)
    if (
        not relevant_chunks
        and preferred_text is not None
        and not (preferred_text.full_text or "").strip()
        and item.has_text
        and source_file is not None
        and source_file.is_available
    ):
        extracted = extract_text_on_demand(source_file)
        if extracted.has_text:
            preferred_text.full_text = extracted.full_text
            preferred_text.char_count = len(extracted.full_text or "")
            db.flush()

    has_renderable_full_text = (
        preferred_text is not None and bool((preferred_text.full_text or "").strip())
    )
    has_renderable_text = bool(relevant_chunks) or has_renderable_full_text

    reader_type = determine_reader_type(source_file, has_renderable_text)
    reader_status = determine_reader_status(reader_type, has_renderable_text, source_file)

    chunk_page = relevant_chunks[chunk_offset : chunk_offset + chunk_limit]
    content = None
    if preferred_text is not None and has_renderable_full_text and not relevant_chunks:
        content = ReaderContentDto(
            mime_type="text/plain",
            text=preferred_text.full_text or "",
            char_count=preferred_text.char_count,
            language=preferred_text.language,
            extraction_method=preferred_text.extraction_method,
        )

    return ReaderDescriptorDto(
        content_item_id=item.id,
        title=item.title,
        reader_type=reader_type,
        reader_status=reader_status,
        source_file_id=source_file.id if source_file is not None else None,
        source_format=source_file.media_format if source_file is not None else None,
        has_text=item.has_text,
        content_text_id=preferred_text.id if preferred_text is not None else None,
        content=content,
        chunks=build_chunk_page(chunk_page),
        total_chunks=len(relevant_chunks),
        chunk_offset=chunk_offset,
        chunk_limit=chunk_limit,
        locator_seeds=build_locator_seeds(chunk_page),
        chapters=[],
        status_message=build_status_message(reader_status, source_file, has_renderable_text),
    )


def get_preferred_content_text(
    item: ContentItem,
    source_file: ContentFile | None,
) -> ContentText | None:
    if not item.content_texts:
        return None

    if source_file is not None:
        for content_text in item.content_texts:
            if content_text.source_file_id == source_file.id and (
                content_text.full_text or ""
            ).strip():
                return content_text

    for content_text in item.content_texts:
        if (content_text.full_text or "").strip():
            return content_text

    if source_file is not None:
        for content_text in item.content_texts:
            if content_text.source_file_id == source_file.id:
                return content_text

    return item.content_texts[0]


def get_relevant_chunks(
    text_chunks: list[TextChunk],
    preferred_text: ContentText | None,
) -> list[TextChunk]:
    if preferred_text is None:
        return []

    relevant_chunks = [
        chunk for chunk in text_chunks if chunk.content_text_id == preferred_text.id
    ]
    relevant_chunks.sort(key=lambda chunk: chunk.chunk_index)
    return relevant_chunks


def determine_reader_type(source_file: ContentFile | None, has_renderable_text: bool) -> str:
    source_format = (source_file.media_format or "").casefold() if source_file is not None else ""

    if has_renderable_text:
        if source_format == "fb2":
            return "fb2-html"
        if source_format == "epub":
            return "epub-html"
        return "plain-text"

    if source_format == "fb2":
        return "fb2-html"
    if source_format == "epub":
        return "epub-html"
    if source_format == "pdf":
        return "pdf-placeholder"
    if source_format in {"txt", "md", "markdown"}:
        return "plain-text"
    return "unavailable"


def determine_reader_status(
    reader_type: str,
    has_renderable_text: bool,
    source_file: ContentFile | None,
) -> str:
    if has_renderable_text:
        if reader_type in {"fb2-html", "epub-html"}:
            return "ready"
        return "fallback"

    if source_file is None or reader_type in {"pdf-placeholder", "unavailable"}:
        return "unavailable"

    return "pending"


def build_chunk_page(chunks: list[TextChunk]) -> list[ReaderChunkPageDto]:
    return [
        ReaderChunkPageDto(
            chunk_index=chunk.chunk_index,
            section_label=chunk.section_label,
            chunk_text=chunk.chunk_text,
            char_start=chunk.char_start,
            char_end=chunk.char_end,
        )
        for chunk in chunks
    ]


def build_locator_seeds(chunks: list[TextChunk]) -> list[ReaderLocatorSeedDto]:
    sorted_chunks = sorted(chunks, key=lambda chunk: chunk.chunk_index)

    return [
        ReaderLocatorSeedDto(
            chunk_index=chunk.chunk_index,
            label=chunk.section_label,
            char_start=chunk.char_start,
            char_end=chunk.char_end,
            locator=chunk.locator_json,
        )
        for chunk in sorted_chunks
    ]


def build_status_message(
    reader_status: str,
    source_file: ContentFile | None,
    has_renderable_text: bool,
) -> str | None:
    if has_renderable_text and reader_status == "fallback":
        return "Используется базовое текстовое представление из persisted text layer."

    if reader_status == "pending":
        return (
            "Persisted text layer для этого материала ещё не готов."
            " Попробуйте открыть reader позже."
        )

    if source_file is None:
        return "Для этого материала нет доступного reader-capable источника."

    source_format = (source_file.media_format or "").casefold()
    if source_format == "pdf":
        return (
            "PDF browser reader пока не входит в MVP;"
            " станет доступен text fallback после подготовки подходящего текстового слоя."
        )

    if reader_status == "unavailable":
        return "Reader для этого материала пока недоступен в MVP."

    return None