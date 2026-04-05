from __future__ import annotations

import shutil
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.user_account import UserAccount
from app.models.user_content_artifact import UserContentArtifact
from app.schemas.personalization import PersonalCopyDto
from app.services.ingestion import extract_text_on_demand
from app.services import reader_formats

PERSONAL_COPY_FILE_NAME = "content.txt"
PERSONAL_COPY_HTML_FILE_NAME = "content.html"


def _now() -> datetime:
    return datetime.now(UTC)


def get_personal_copy(
    db: Session,
    user_id: UUID,
    content_item_id: UUID,
) -> UserContentArtifact | None:
    return db.scalar(
        select(UserContentArtifact).where(
            UserContentArtifact.user_id == user_id,
            UserContentArtifact.content_item_id == content_item_id,
        )
    )


def to_personal_copy_dto(model: UserContentArtifact) -> PersonalCopyDto:
    return PersonalCopyDto(
        content_item_id=model.content_item_id,
        source_file_id=model.source_file_id,
        storage_scope="user-library",
        status=model.status,
        char_count=model.char_count,
        prepared_segment_count=model.prepared_segment_count,
        stored_at=model.created_at,
        last_accessed_at=model.last_accessed_at,
    )


def ensure_personal_copy(
    db: Session,
    *,
    user: UserAccount,
    content_item: ContentItem,
    source_file: ContentFile | None,
    preferred_text: ContentText | None,
) -> UserContentArtifact | None:
    existing = get_personal_copy(db, user.id, content_item.id)
    existing_path = Path(existing.storage_path) if existing is not None else None
    if existing is not None and existing_path is not None and existing_path.exists():
        ensure_rich_personal_copy_assets(existing_path, source_file)
        existing.last_accessed_at = _now()
        db.commit()
        db.refresh(existing)
        return existing

    extracted = extract_text_on_demand(source_file) if source_file is not None else None
    full_text = (extracted.full_text if extracted is not None else None) or preferred_text.full_text if preferred_text is not None else None
    extraction_method = (
        extracted.extraction_method if extracted is not None and extracted.has_text else None
    ) or (preferred_text.extraction_method if preferred_text is not None else None)
    language = (
        extracted.language if extracted is not None and extracted.has_text else None
    ) or (preferred_text.language if preferred_text is not None else None)

    if not full_text or not full_text.strip():
        if existing is not None:
            existing.status = "error"
            existing.last_accessed_at = _now()
            db.commit()
            db.refresh(existing)
        return existing

    storage_path = build_personal_copy_path(user.id, content_item.id)
    storage_path.parent.mkdir(parents=True, exist_ok=True)
    storage_path.write_text(full_text, encoding="utf-8")
    ensure_rich_personal_copy_assets(storage_path, source_file)

    prepared_segment_count = len(preferred_text.text_chunks) if preferred_text is not None else len((extracted.chunks if extracted is not None else []) or [])
    if existing is None:
        existing = UserContentArtifact(
            user_id=user.id,
            content_item_id=content_item.id,
            source_file_id=source_file.id if source_file is not None else None,
            storage_path=str(storage_path),
            source_signature=source_file.content_signature if source_file is not None else None,
            media_format=source_file.media_format if source_file is not None else None,
            mime_type=source_file.mime_type if source_file is not None else None,
            language=language,
            extraction_method=extraction_method,
            char_count=len(full_text),
            prepared_segment_count=prepared_segment_count,
            status="ready",
            last_accessed_at=_now(),
        )
        db.add(existing)
    else:
        existing.source_file_id = source_file.id if source_file is not None else None
        existing.storage_path = str(storage_path)
        existing.source_signature = source_file.content_signature if source_file is not None else None
        existing.media_format = source_file.media_format if source_file is not None else None
        existing.mime_type = source_file.mime_type if source_file is not None else None
        existing.language = language
        existing.extraction_method = extraction_method
        existing.char_count = len(full_text)
        existing.prepared_segment_count = prepared_segment_count
        existing.status = "ready"
        existing.last_accessed_at = _now()

    db.commit()
    db.refresh(existing)
    return existing


def build_personal_copy_path(user_id: UUID, content_item_id: UUID) -> Path:
    settings = get_settings()
    return (
        settings.resolved_runtime_data_dir
        / "users"
        / str(user_id)
        / "content-items"
        / str(content_item_id)
        / PERSONAL_COPY_FILE_NAME
    )


def build_personal_copy_html_path(storage_path: Path) -> Path:
    return storage_path.with_name(PERSONAL_COPY_HTML_FILE_NAME)


def ensure_rich_personal_copy_assets(storage_path: Path, source_file: ContentFile | None) -> None:
    rich_document = reader_formats.render_rich_reader_document(source_file)
    if rich_document is None or not rich_document.html.strip():
        return

    html_path = build_personal_copy_html_path(storage_path)
    html_path.write_text(rich_document.html, encoding="utf-8")


def read_personal_copy_text(personal_copy: UserContentArtifact | None) -> str:
    if personal_copy is None:
        return ""
    storage_path = Path(personal_copy.storage_path)
    if not storage_path.exists():
        return ""
    try:
        return storage_path.read_text(encoding="utf-8")
    except OSError:
        return ""


def read_personal_copy_html(personal_copy: UserContentArtifact | None) -> str:
    if personal_copy is None:
        return ""
    html_path = build_personal_copy_html_path(Path(personal_copy.storage_path))
    if not html_path.exists():
        return ""
    try:
        return html_path.read_text(encoding="utf-8")
    except OSError:
        return ""


def delete_personal_copy(db: Session, *, user_id: UUID, content_item_id: UUID) -> bool:
    existing = get_personal_copy(db, user_id, content_item_id)
    if existing is None:
        return False

    storage_path = Path(existing.storage_path)
    artifact_dir = storage_path.parent
    db.delete(existing)
    db.commit()

    if artifact_dir.exists():
        shutil.rmtree(artifact_dir, ignore_errors=True)
    return True