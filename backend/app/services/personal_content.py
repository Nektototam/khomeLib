from __future__ import annotations

import json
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
from app.services import reader_formats
from app.services.ingestion.archive import extract_text_on_demand

PERSONAL_COPY_FILE_NAME = "content.txt"
PERSONAL_COPY_HTML_FILE_NAME = "content.html"
PERSONAL_COPY_SEARCH_FILE_NAME = "search.json"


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
        availability_status=model.status,
        can_search_full_text=(
            model.status == "ready" and model.char_count > 0
        ),
        char_count=model.char_count,
        stored_at=model.created_at,
        last_accessed_at=model.last_accessed_at,
    )


def is_personal_copy_stale(
    artifact: UserContentArtifact | None,
    source_file: ContentFile | None,
) -> bool:
    if artifact is None or source_file is None:
        return False
    if not artifact.source_signature or not source_file.content_signature:
        return False
    return artifact.source_signature != source_file.content_signature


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
    if (
        existing is not None
        and existing_path is not None
        and existing_path.exists()
        and existing.status == "ready"
        and not is_personal_copy_stale(existing, source_file)
    ):
        ensure_rich_personal_copy_assets(existing_path, source_file)
        ensure_search_personal_copy_assets(existing_path, read_personal_copy_text(existing))
        existing.last_accessed_at = _now()
        db.commit()
        db.refresh(existing)
        return existing

    if existing is not None and is_personal_copy_stale(existing, source_file):
        existing.status = "stale"
        db.flush()

    extracted = extract_text_on_demand(source_file) if source_file is not None else None
    extracted_full_text = extracted.full_text if extracted is not None else None
    preferred_full_text = preferred_text.full_text if preferred_text is not None else None
    full_text = extracted_full_text or preferred_full_text
    extraction_method = (
        extracted.extraction_method if extracted is not None and extracted.has_text else None
    ) or (preferred_text.extraction_method if preferred_text is not None else None)
    language = (
        extracted.language if extracted is not None and extracted.has_text else None
    ) or (preferred_text.language if preferred_text is not None else None)

    if not full_text or not full_text.strip():
        storage_path = build_personal_copy_path(user.id, content_item.id)
        if existing is not None:
            existing.status = "error"
            existing.storage_path = str(storage_path)
            existing.last_accessed_at = _now()
        else:
            existing = UserContentArtifact(
                user_id=user.id,
                content_item_id=content_item.id,
                source_file_id=source_file.id if source_file is not None else None,
                storage_path=str(storage_path),
                source_signature=(
                    source_file.content_signature if source_file is not None else None
                ),
                media_format=source_file.media_format if source_file is not None else None,
                mime_type=source_file.mime_type if source_file is not None else None,
                language=language,
                extraction_method=extraction_method,
                char_count=0,
                search_segment_count=0,
                status="error",
                last_accessed_at=_now(),
            )
            db.add(existing)
        db.commit()
        db.refresh(existing)
        return existing

    storage_path = build_personal_copy_path(user.id, content_item.id)
    storage_path.parent.mkdir(parents=True, exist_ok=True)
    storage_path.write_text(full_text, encoding="utf-8")
    ensure_rich_personal_copy_assets(storage_path, source_file)
    ensure_search_personal_copy_assets(storage_path, full_text)

    search_segment_count = len(build_search_segments(full_text))
    if existing is None:
        existing = UserContentArtifact(
            user_id=user.id,
            content_item_id=content_item.id,
            source_file_id=source_file.id if source_file is not None else None,
            storage_path=str(storage_path),
            source_signature=(
                source_file.content_signature if source_file is not None else None
            ),
            media_format=source_file.media_format if source_file is not None else None,
            mime_type=source_file.mime_type if source_file is not None else None,
            language=language,
            extraction_method=extraction_method,
            char_count=len(full_text),
            search_segment_count=search_segment_count,
            status="ready",
            last_accessed_at=_now(),
        )
        db.add(existing)
    else:
        existing.source_file_id = source_file.id if source_file is not None else None
        existing.storage_path = str(storage_path)
        existing.source_signature = (
            source_file.content_signature if source_file is not None else None
        )
        existing.media_format = source_file.media_format if source_file is not None else None
        existing.mime_type = source_file.mime_type if source_file is not None else None
        existing.language = language
        existing.extraction_method = extraction_method
        existing.char_count = len(full_text)
        existing.search_segment_count = search_segment_count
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


def build_personal_copy_search_path(storage_path: Path) -> Path:
    return storage_path.with_name(PERSONAL_COPY_SEARCH_FILE_NAME)


def ensure_rich_personal_copy_assets(storage_path: Path, source_file: ContentFile | None) -> None:
    rich_document = reader_formats.render_rich_reader_document(source_file)
    if rich_document is None or not rich_document.html.strip():
        return

    html_path = build_personal_copy_html_path(storage_path)
    html_path.write_text(rich_document.html, encoding="utf-8")


def build_search_segments(full_text: str) -> list[dict[str, object]]:
    paragraphs = [segment.strip() for segment in full_text.split("\n\n") if segment.strip()]
    if not paragraphs:
        paragraphs = [segment.strip() for segment in full_text.splitlines() if segment.strip()]
    if not paragraphs and full_text.strip():
        paragraphs = [full_text.strip()]

    return [
        {
            "locator": {"segmentIndex": index},
            "text": paragraph,
        }
        for index, paragraph in enumerate(paragraphs)
    ]


def ensure_search_personal_copy_assets(storage_path: Path, full_text: str) -> None:
    if not full_text.strip():
        return

    search_path = build_personal_copy_search_path(storage_path)
    payload = {"segments": build_search_segments(full_text)}
    search_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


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


def read_personal_copy_search_segments(
    personal_copy: UserContentArtifact | None,
) -> list[dict[str, object]]:
    if personal_copy is None:
        return []
    storage_path = Path(personal_copy.storage_path)
    search_path = build_personal_copy_search_path(storage_path)
    if not search_path.exists():
        full_text = read_personal_copy_text(personal_copy)
        if not full_text.strip():
            return []
        ensure_search_personal_copy_assets(storage_path, full_text)

    try:
        payload = json.loads(search_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []

    segments = payload.get("segments") if isinstance(payload, dict) else None
    return segments if isinstance(segments, list) else []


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