from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.text_chunk import TextChunk
from app.models.user_account import UserAccount
from app.schemas.reader import (
    ReaderChapterDto,
    ReaderChunkPageDto,
    ReaderContentDto,
    ReaderDescriptorDto,
    ReaderLocatorSeedDto,
    ReaderPersonalCopyDto,
)
from app.services import content_items as content_items_service
from app.services import personal_content
from app.services import reader_formats


def build_reader_descriptor(item: ContentItem, db: Session, user: UserAccount) -> ReaderDescriptorDto:
    return build_reader_descriptor_paginated(item, chunk_offset=0, chunk_limit=20, db=db, user=user)


def build_reader_descriptor_paginated(
    item: ContentItem,
    chunk_offset: int,
    chunk_limit: int,
    db: Session,
    user: UserAccount,
) -> ReaderDescriptorDto:
    source_file = content_items_service.get_primary_file(item)
    preferred_text = get_preferred_content_text(item, source_file)
    relevant_chunks = get_relevant_chunks(item.text_chunks, preferred_text)

    personal_copy = personal_content.ensure_personal_copy(
        db,
        user=user,
        content_item=item,
        source_file=source_file,
        preferred_text=preferred_text,
    )
    personal_copy_for_response = (
        personal_copy if personal_copy is not None and personal_copy.status != "error" else None
    )
    full_text = personal_content.read_personal_copy_text(personal_copy)
    full_text_language = personal_copy.language if personal_copy is not None else (
        preferred_text.language if preferred_text is not None else None
    )
    full_text_char_count = len(full_text)
    full_text_extraction_method = personal_copy.extraction_method if personal_copy is not None else (
        preferred_text.extraction_method if preferred_text is not None else None
    )
    rich_html = personal_content.read_personal_copy_html(personal_copy)
    rich_document = None
    if not rich_html:
        rich_document = reader_formats.render_rich_reader_document(source_file)
        rich_html = rich_document.html if rich_document is not None else ""
    has_renderable_full_text = bool(full_text.strip())
    has_rich_html = bool(rich_html.strip())
    has_renderable_text = bool(relevant_chunks) or has_renderable_full_text or has_rich_html

    reader_type = determine_reader_type(source_file, has_renderable_text)
    reader_status = determine_reader_status(reader_type, has_renderable_text, source_file)

    chunk_page = relevant_chunks[chunk_offset : chunk_offset + chunk_limit]
    content = None
    rich_html_mode = bool(
        source_file is not None
        and (source_file.media_format or "").casefold() == "fb2"
        and has_rich_html
    )
    if rich_html_mode and has_renderable_full_text:
        content = ReaderContentDto(
            mime_type="text/html",
            text=full_text,
            html=rich_html,
            char_count=full_text_char_count,
            language=full_text_language,
            extraction_method=full_text_extraction_method,
        )
        chunk_page = []
    elif preferred_text is not None and has_renderable_full_text and not relevant_chunks:
        content = ReaderContentDto(
            mime_type="text/plain",
            text=full_text,
            char_count=full_text_char_count,
            language=full_text_language,
            extraction_method=full_text_extraction_method,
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
        chunks=build_chunk_page(chunk_page, full_text),
        total_chunks=0 if rich_html_mode else len(relevant_chunks),
        chunk_offset=0 if rich_html_mode else chunk_offset,
        chunk_limit=chunk_limit,
        locator_seeds=[] if rich_html_mode else build_locator_seeds(chunk_page),
        chapters=build_html_chapters(rich_html) if rich_html_mode else [],
        personal_copy=(
            ReaderPersonalCopyDto(
                char_count=personal_copy_for_response.char_count,
                prepared_segment_count=personal_copy_for_response.prepared_segment_count,
                stored_at=personal_copy_for_response.created_at,
                last_accessed_at=personal_copy_for_response.last_accessed_at,
            )
            if personal_copy_for_response is not None
            else None
        ),
        status_message=build_status_message(
            reader_status,
            source_file,
            has_renderable_text,
            personal_copy_for_response is not None,
        ),
    )


def get_preferred_content_text(
    item: ContentItem,
    source_file: ContentFile | None,
) -> ContentText | None:
    if not item.content_texts:
        return None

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


def build_chunk_page(
    chunks: list[TextChunk],
    full_text: str,
) -> list[ReaderChunkPageDto]:
    return [
        ReaderChunkPageDto(
            chunk_index=chunk.chunk_index,
            section_label=chunk.section_label,
            chunk_text=resolve_chunk_text(chunk, full_text),
            char_start=chunk.char_start,
            char_end=chunk.char_end,
        )
        for chunk in chunks
    ]


def resolve_chunk_text(chunk: TextChunk, full_text: str) -> str:
    if full_text and chunk.char_start is not None and chunk.char_end is not None:
        safe_start = max(0, chunk.char_start)
        safe_end = min(len(full_text), chunk.char_end)
        if safe_start < safe_end:
            return full_text[safe_start:safe_end]
    return chunk.chunk_text or ""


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


def build_html_chapters(html: str) -> list[ReaderChapterDto]:
    if not html:
        return []

    import re

    chapters: list[ReaderChapterDto] = []
    chapter_matches = re.finditer(
        r'<section id="([^"]+)"([^>]*)>\s*<h([1-6])[^>]*>(.*?)</h\3>',
        html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    for chapter_match in chapter_matches:
        if len(chapters) >= 12:
            break
        chapter_id, section_attrs, heading_level, title_html = chapter_match.groups()
        title = re.sub(r"<[^>]+>", " ", title_html)
        title = " ".join(title.split()).strip()
        if not title:
            continue
        depth_match = re.search(r"fb2-depth-(\d+)", section_attrs, flags=re.IGNORECASE)
        depth = int(depth_match.group(1)) if depth_match is not None else max(1, int(heading_level) - 1)
        chapters.append(
            ReaderChapterDto(
                id=chapter_id,
                title=title,
                depth=max(1, depth),
                locator_seed_index=None,
            )
        )
    return chapters


def build_status_message(
    reader_status: str,
    source_file: ContentFile | None,
    has_renderable_text: bool,
    personal_copy_available: bool,
) -> str | None:
    if reader_status == "ready" and personal_copy_available:
        return "Материал сохранён в вашей личной области и готов для чтения без хранения текста в БД."

    if has_renderable_text and reader_status == "fallback":
        return "Используется личная текстовая копия материала из вашей области чтения."

    if reader_status == "pending":
        return (
            "Текст для личной области чтения ещё не подготовлен."
            " Попробуйте открыть reader позже."
        )

    if source_file is None:
        return "Для этого материала нет доступного reader-capable источника."

    source_format = (source_file.media_format or "").casefold()
    if source_format == "pdf":
        return (
            "PDF browser reader пока не входит в MVP;"
            " станет доступен текстовый fallback после подготовки личной копии."
        )

    if reader_status == "unavailable":
        return "Reader для этого материала пока недоступен в MVP."

    return None