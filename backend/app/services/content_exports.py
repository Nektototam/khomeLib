from __future__ import annotations

import hashlib
import logging
import os
import re
import shutil
import subprocess
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_file import ContentFile
from app.models.content_file_export import ContentFileExportArtifact
from app.schemas.content_files import (
    DownloadOfferDto,
    DownloadOfferListResponse,
    PrepareExportRequest,
    PrepareExportResponse,
)
from app.services import content_files as content_files_service

logger = logging.getLogger("app.content-exports")

CONVERTER_NAME = "calibre-ebook-convert"
_EXPORT_MIME_TYPES: dict[str, str] = {
    "epub": "application/epub+zip",
    "azw3": "application/vnd.amazon.mobi8-ebook",
}


@dataclass(frozen=True, slots=True)
class ExportMatrixEntry:
    source_media_format: str
    target_format: str
    delivery_profile: str
    label: str
    description: str
    output_extension: str
    mime_type: str
    output_profile: str | None = None


@dataclass(frozen=True, slots=True)
class ExportPreparationResult:
    artifact: ContentFileExportArtifact
    response: PrepareExportResponse


class ExportUnsupportedError(RuntimeError):
    """Raised when a requested export is not defined in the matrix."""


class ExportMaterializationError(RuntimeError):
    """Raised when the original source cannot be prepared for conversion."""


class ExportGenerationError(RuntimeError):
    def __init__(self, message: str, *, error_code: str = "conversion-failed") -> None:
        super().__init__(message)
        self.error_code = error_code


EXPORT_MATRIX: dict[str, tuple[ExportMatrixEntry, ...]] = {
    "fb2": (
        ExportMatrixEntry(
            source_media_format="fb2",
            target_format="epub",
            delivery_profile="universal-epub",
            label="EPUB",
            description="Для большинства внешних читалок.",
            output_extension="epub",
            mime_type=_EXPORT_MIME_TYPES["epub"],
        ),
        ExportMatrixEntry(
            source_media_format="fb2",
            target_format="azw3",
            delivery_profile="kindle-usb",
            label="AZW3",
            description="Для прямой загрузки на Kindle.",
            output_extension="azw3",
            mime_type=_EXPORT_MIME_TYPES["azw3"],
            output_profile="kindle_pw3",
        ),
    ),
    "txt": (
        ExportMatrixEntry(
            source_media_format="txt",
            target_format="epub",
            delivery_profile="universal-epub",
            label="EPUB",
            description="Для большинства внешних читалок.",
            output_extension="epub",
            mime_type=_EXPORT_MIME_TYPES["epub"],
        ),
    ),
    "epub": (
        ExportMatrixEntry(
            source_media_format="epub",
            target_format="azw3",
            delivery_profile="kindle-usb",
            label="AZW3",
            description="Для прямой загрузки на Kindle.",
            output_extension="azw3",
            mime_type=_EXPORT_MIME_TYPES["azw3"],
            output_profile="kindle_pw3",
        ),
    ),
}


def _now() -> datetime:
    return datetime.now(UTC)


def _relative_api_path(path: str) -> str:
    settings = get_settings()
    return f"{settings.api_prefix}{path}"


def _normalize_media_format(content_file: ContentFile) -> str:
    if content_file.media_format:
        return content_file.media_format.strip().casefold()
    if content_file.extension:
        return content_file.extension.strip().lstrip(".").casefold()
    suffix = Path(content_file.file_name).suffix.strip().lstrip(".")
    return suffix.casefold()


def locate_converter_command() -> str | None:
    settings = get_settings()
    command = settings.export_converter_command.strip()
    if not command:
        return None
    return shutil.which(command) or (command if Path(command).exists() else None)


def is_converter_available() -> bool:
    return locate_converter_command() is not None


def list_supported_export_entries(content_file: ContentFile) -> tuple[ExportMatrixEntry, ...]:
    return EXPORT_MATRIX.get(_normalize_media_format(content_file), ())


def resolve_export_entry(
    content_file: ContentFile,
    *,
    target_format: str,
    delivery_profile: str,
) -> ExportMatrixEntry | None:
    normalized_target = target_format.strip().casefold()
    normalized_profile = delivery_profile.strip().casefold()
    for entry in list_supported_export_entries(content_file):
        if (
            entry.target_format == normalized_target
            and entry.delivery_profile == normalized_profile
        ):
            return entry
    return None


def build_source_signature(content_file: ContentFile) -> str:
    preferred = content_file.content_signature or content_file.hash_sha256
    if preferred:
        return preferred

    parts = [
        content_file.relative_path,
        str(content_file.file_size_bytes),
        content_file.file_name,
    ]
    if content_file.file_mtime is not None:
        parts.append(content_file.file_mtime.isoformat())
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()


def build_export_file_name(content_file: ContentFile, entry: ExportMatrixEntry) -> str:
    stem = Path(content_file.file_name).stem or f"content-{content_file.id}"
    return f"{stem}.{entry.output_extension}"


def build_export_storage_path(
    content_file: ContentFile,
    *,
    source_signature: str,
    delivery_profile: str,
    file_name: str,
) -> Path:
    settings = get_settings()
    signature_dir = hashlib.sha256(source_signature.encode("utf-8")).hexdigest()
    safe_profile = re.sub(r"[^A-Za-z0-9._-]+", "-", delivery_profile).strip(".-") or "default"
    base_name = Path(file_name.replace("\\", "/")).name
    sanitized_name = (
        re.sub(r"[^A-Za-zА-Яа-я0-9._-]+", "-", base_name).strip(".-")
        or f"export-{content_file.id}"
    )
    cache_root = settings.resolved_export_cache_dir.resolve(strict=False)
    target_path = (
        cache_root
        / "content-files"
        / str(content_file.id)
        / signature_dir
        / safe_profile
        / sanitized_name
    ).resolve(strict=False)
    if not target_path.is_relative_to(cache_root):
        raise ValueError("Export storage path escapes configured cache directory.")
    return target_path


def get_export_artifact(db: Session, export_id: UUID) -> ContentFileExportArtifact | None:
    return db.scalar(
        select(ContentFileExportArtifact).where(ContentFileExportArtifact.id == export_id)
    )


def get_current_export_artifact(
    db: Session,
    *,
    content_file_id: UUID,
    source_signature: str,
    target_format: str,
    delivery_profile: str,
) -> ContentFileExportArtifact | None:
    return db.scalar(
        select(ContentFileExportArtifact).where(
            ContentFileExportArtifact.content_file_id == content_file_id,
            ContentFileExportArtifact.source_signature == source_signature,
            ContentFileExportArtifact.target_format == target_format,
            ContentFileExportArtifact.delivery_profile == delivery_profile,
        )
    )


def mark_stale_exports_for_content_file(
    db: Session,
    *,
    content_file_id: UUID,
    current_source_signature: str,
) -> None:
    stale_candidates = list(
        db.scalars(
            select(ContentFileExportArtifact).where(
                ContentFileExportArtifact.content_file_id == content_file_id,
                ContentFileExportArtifact.source_signature != current_source_signature,
                ContentFileExportArtifact.status.in_(["ready", "pending"]),
            )
        )
    )
    for artifact in stale_candidates:
        artifact.status = "stale"


def _ensure_artifact_file_exists(artifact: ContentFileExportArtifact) -> bool:
    if not artifact.storage_path:
        return False
    return Path(artifact.storage_path).exists()


def _build_original_offer(content_file: ContentFile) -> DownloadOfferDto:
    available = content_files_service.is_download_available(content_file)
    return DownloadOfferDto(
        offer_key="original",
        kind="original",
        label=f"Исходный файл ({(content_file.media_format or 'source').upper()})",
        description="Скачать исходный файл без конвертации.",
        source_file_id=content_file.id,
        availability_status="ready" if available else "unsupported",
        unsupported_reason=None if available else "Исходный файл сейчас недоступен.",
        download_url=(
            _relative_api_path(f"/content-files/{content_file.id}/download") if available else None
        ),
        mime_type=content_file.mime_type,
        file_name=content_file.file_name,
    )


def _build_converted_offer(
    content_file: ContentFile,
    entry: ExportMatrixEntry,
    artifact: ContentFileExportArtifact | None,
    *,
    original_available: bool,
    converter_available: bool,
) -> DownloadOfferDto:
    prepare_url = _relative_api_path(f"/content-files/{content_file.id}/exports")
    if not original_available:
        return DownloadOfferDto(
            offer_key=f"{entry.target_format}-{entry.delivery_profile}",
            kind="converted",
            label=entry.label,
            description=entry.description,
            source_file_id=content_file.id,
            target_format=entry.target_format,
            delivery_profile=entry.delivery_profile,
            availability_status="unsupported",
            unsupported_reason="Сначала должен быть доступен исходный файл.",
            prepare_url=prepare_url,
        )

    if not converter_available:
        return DownloadOfferDto(
            offer_key=f"{entry.target_format}-{entry.delivery_profile}",
            kind="converted",
            label=entry.label,
            description=entry.description,
            source_file_id=content_file.id,
            target_format=entry.target_format,
            delivery_profile=entry.delivery_profile,
            availability_status="unsupported",
            unsupported_reason="Локальный конвертер ebook-convert сейчас недоступен.",
            prepare_url=prepare_url,
        )

    if (
        artifact is not None
        and artifact.status == "ready"
        and _ensure_artifact_file_exists(artifact)
    ):
        return DownloadOfferDto(
            offer_key=f"{entry.target_format}-{entry.delivery_profile}",
            kind="converted",
            label=entry.label,
            description=entry.description,
            source_file_id=content_file.id,
            target_format=entry.target_format,
            delivery_profile=entry.delivery_profile,
            availability_status="ready",
            download_url=_relative_api_path(f"/content-file-exports/{artifact.id}/download"),
            prepare_url=prepare_url,
            mime_type=artifact.mime_type,
            file_name=artifact.file_name,
            artifact_id=artifact.id,
        )

    if artifact is not None and artifact.status == "pending":
        return DownloadOfferDto(
            offer_key=f"{entry.target_format}-{entry.delivery_profile}",
            kind="converted",
            label=entry.label,
            description=entry.description,
            source_file_id=content_file.id,
            target_format=entry.target_format,
            delivery_profile=entry.delivery_profile,
            availability_status="pending",
            prepare_url=prepare_url,
            artifact_id=artifact.id,
        )

    if artifact is not None and artifact.status == "error":
        return DownloadOfferDto(
            offer_key=f"{entry.target_format}-{entry.delivery_profile}",
            kind="converted",
            label=entry.label,
            description=entry.description,
            source_file_id=content_file.id,
            target_format=entry.target_format,
            delivery_profile=entry.delivery_profile,
            availability_status="error",
            unsupported_reason=artifact.error_message,
            prepare_url=prepare_url,
            artifact_id=artifact.id,
        )

    return DownloadOfferDto(
        offer_key=f"{entry.target_format}-{entry.delivery_profile}",
        kind="converted",
        label=entry.label,
        description=entry.description,
        source_file_id=content_file.id,
        target_format=entry.target_format,
        delivery_profile=entry.delivery_profile,
        availability_status="can_generate",
        prepare_url=prepare_url,
        mime_type=entry.mime_type,
        file_name=build_export_file_name(content_file, entry),
    )


def list_download_offers(db: Session, content_file: ContentFile) -> DownloadOfferListResponse:
    source_signature = build_source_signature(content_file)
    mark_stale_exports_for_content_file(
        db,
        content_file_id=content_file.id,
        current_source_signature=source_signature,
    )
    original_offer = _build_original_offer(content_file)
    entries = list_supported_export_entries(content_file)
    converter_available = is_converter_available()

    offers = [original_offer]
    for entry in entries:
        artifact = get_current_export_artifact(
            db,
            content_file_id=content_file.id,
            source_signature=source_signature,
            target_format=entry.target_format,
            delivery_profile=entry.delivery_profile,
        )
        if (
            artifact is not None
            and artifact.status == "ready"
            and not _ensure_artifact_file_exists(artifact)
        ):
            artifact.status = "error"
            artifact.error_code = "artifact-missing"
            artifact.error_message = "Подготовленный файл больше не найден в runtime cache."
            db.flush()
        offers.append(
            _build_converted_offer(
                content_file,
                entry,
                artifact,
                original_available=(original_offer.availability_status == "ready"),
                converter_available=converter_available,
            )
        )

    db.commit()
    return DownloadOfferListResponse(content_file_id=content_file.id, offers=offers)


def _run_conversion_command(
    source_path: Path,
    target_path: Path,
    *,
    entry: ExportMatrixEntry,
) -> None:
    settings = get_settings()
    command = locate_converter_command()
    if command is None:
        raise ExportGenerationError(
            "Локальный конвертер ebook-convert недоступен.",
            error_code="converter-unavailable",
        )

    cmd = [command, str(source_path), str(target_path)]
    if entry.output_profile:
        cmd.extend(["--output-profile", entry.output_profile])

    logger.info(
        "Running ebook conversion: content export source=%s target=%s profile=%s",
        source_path,
        target_path,
        entry.delivery_profile,
    )
    try:
        completed = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=settings.export_conversion_timeout_seconds,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        logger.warning(
            "Ebook conversion timed out after %ss profile=%s",
            settings.export_conversion_timeout_seconds,
            entry.delivery_profile,
        )
        raise ExportGenerationError(
            "Превышено время ожидания конвертации файла.",
            error_code="converter-timeout",
        ) from exc
    except OSError as exc:
        logger.warning(
            "Failed to launch ebook converter profile=%s error=%s",
            entry.delivery_profile,
            exc,
        )
        raise ExportGenerationError(
            "Не удалось запустить локальный конвертер.",
            error_code="converter-launch-failed",
        ) from exc

    if completed.returncode != 0:
        stderr = (completed.stderr or completed.stdout or "").strip()
        logger.warning(
            "ebook-convert failed rc=%s profile=%s stderr=%s",
            completed.returncode,
            entry.delivery_profile,
            stderr[:500],
        )
        raise ExportGenerationError(
            "ebook-convert завершился с ошибкой.",
            error_code="converter-failed",
        )


def _prepare_artifact_record(
    db: Session,
    *,
    content_file: ContentFile,
    entry: ExportMatrixEntry,
    source_signature: str,
) -> ContentFileExportArtifact:
    artifact = get_current_export_artifact(
        db,
        content_file_id=content_file.id,
        source_signature=source_signature,
        target_format=entry.target_format,
        delivery_profile=entry.delivery_profile,
    )
    if artifact is None:
        artifact = ContentFileExportArtifact(
            content_file_id=content_file.id,
            source_signature=source_signature,
            source_hash_sha256=content_file.hash_sha256,
            target_format=entry.target_format,
            delivery_profile=entry.delivery_profile,
            converter_name=CONVERTER_NAME,
            converter_version=None,
            status="pending",
        )
        db.add(artifact)
        db.flush()
        return artifact

    artifact.source_hash_sha256 = content_file.hash_sha256
    artifact.status = "pending"
    artifact.error_code = None
    artifact.error_message = None
    artifact.converter_name = CONVERTER_NAME
    artifact.converter_version = None
    db.flush()
    return artifact


def prepare_export(
    db: Session,
    content_file: ContentFile,
    payload: PrepareExportRequest,
) -> ExportPreparationResult:
    entry = resolve_export_entry(
        content_file,
        target_format=payload.target_format,
        delivery_profile=payload.delivery_profile,
    )
    if entry is None:
        raise ExportUnsupportedError("Этот формат пока не поддерживается для выбранного файла.")

    source_signature = build_source_signature(content_file)
    mark_stale_exports_for_content_file(
        db,
        content_file_id=content_file.id,
        current_source_signature=source_signature,
    )
    artifact = get_current_export_artifact(
        db,
        content_file_id=content_file.id,
        source_signature=source_signature,
        target_format=entry.target_format,
        delivery_profile=entry.delivery_profile,
    )

    if (
        artifact is not None
        and artifact.status == "ready"
        and not payload.force_regenerate
        and _ensure_artifact_file_exists(artifact)
    ):
        artifact.last_accessed_at = _now()
        db.commit()
        db.refresh(artifact)
        return ExportPreparationResult(
            artifact=artifact,
            response=PrepareExportResponse(
                export_id=artifact.id,
                content_file_id=content_file.id,
                target_format=entry.target_format,
                delivery_profile=entry.delivery_profile,
                status="ready",
                message="Использован уже подготовленный export-артефакт.",
                file_name=artifact.file_name,
                mime_type=artifact.mime_type,
                download_url=_relative_api_path(f"/content-file-exports/{artifact.id}/download"),
            ),
        )

    artifact = _prepare_artifact_record(
        db,
        content_file=content_file,
        entry=entry,
        source_signature=source_signature,
    )
    export_file_name = build_export_file_name(content_file, entry)
    output_path = build_export_storage_path(
        content_file,
        source_signature=source_signature,
        delivery_profile=entry.delivery_profile,
        file_name=export_file_name,
    )

    if not content_files_service.is_download_available(content_file):
        artifact.status = "error"
        artifact.error_code = "source-unavailable"
        artifact.error_message = "Исходный файл сейчас недоступен для подготовки export-версии."
        db.commit()
        db.refresh(artifact)
        return ExportPreparationResult(
            artifact=artifact,
            response=PrepareExportResponse(
                export_id=artifact.id,
                content_file_id=content_file.id,
                target_format=entry.target_format,
                delivery_profile=entry.delivery_profile,
                status="error",
                message=artifact.error_message,
            ),
        )

    if not is_converter_available():
        artifact.status = "error"
        artifact.error_code = "converter-unavailable"
        artifact.error_message = "Локальный конвертер ebook-convert сейчас недоступен."
        db.commit()
        db.refresh(artifact)
        return ExportPreparationResult(
            artifact=artifact,
            response=PrepareExportResponse(
                export_id=artifact.id,
                content_file_id=content_file.id,
                target_format=entry.target_format,
                delivery_profile=entry.delivery_profile,
                status="error",
                message=artifact.error_message,
            ),
        )

    temp_output_path = output_path.with_name(
        f".{output_path.stem}.{uuid4().hex}{output_path.suffix}"
    )
    try:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        with content_files_service.materialize_download_source(content_file) as source_path:
            _run_conversion_command(source_path, temp_output_path, entry=entry)
        if not temp_output_path.exists():
            raise ExportGenerationError(
                "Конвертер не создал ожидаемый файл результата.",
                error_code="artifact-missing",
            )
        os.replace(temp_output_path, output_path)
    except (
        ExportGenerationError,
        ExportMaterializationError,
        FileNotFoundError,
        ValueError,
    ) as exc:
        with suppress(OSError):
            if temp_output_path.exists():
                temp_output_path.unlink()
        error_code = (
            exc.error_code
            if isinstance(exc, ExportGenerationError)
            else "source-materialization"
        )
        artifact.status = "error"
        artifact.error_code = error_code
        artifact.error_message = str(exc)
        db.commit()
        db.refresh(artifact)
        logger.warning(
            "Export preparation failed: content_file_id=%s target=%s profile=%s code=%s error=%s",
            content_file.id,
            entry.target_format,
            entry.delivery_profile,
            error_code,
            exc,
        )
        return ExportPreparationResult(
            artifact=artifact,
            response=PrepareExportResponse(
                export_id=artifact.id,
                content_file_id=content_file.id,
                target_format=entry.target_format,
                delivery_profile=entry.delivery_profile,
                status="error",
                message=str(exc),
            ),
        )

    artifact.storage_path = str(output_path)
    artifact.file_name = export_file_name
    artifact.mime_type = entry.mime_type
    artifact.file_size_bytes = output_path.stat().st_size
    artifact.status = "ready"
    artifact.error_code = None
    artifact.error_message = None
    artifact.generated_at = _now()
    artifact.last_accessed_at = _now()
    db.commit()
    db.refresh(artifact)

    return ExportPreparationResult(
        artifact=artifact,
        response=PrepareExportResponse(
            export_id=artifact.id,
            content_file_id=content_file.id,
            target_format=entry.target_format,
            delivery_profile=entry.delivery_profile,
            status="ready",
            message="Export готов к скачиванию.",
            file_name=artifact.file_name,
            mime_type=artifact.mime_type,
            download_url=_relative_api_path(f"/content-file-exports/{artifact.id}/download"),
        ),
    )


def resolve_export_download(artifact: ContentFileExportArtifact) -> Path | None:
    if artifact.status != "ready" or not artifact.storage_path:
        return None
    settings = get_settings()
    cache_root = settings.resolved_export_cache_dir.resolve(strict=False)
    path = Path(artifact.storage_path).resolve(strict=False)
    if not path.is_relative_to(cache_root):
        return None
    if not path.exists() or not path.is_file():
        return None
    return path


def touch_export_artifact(db: Session, artifact: ContentFileExportArtifact) -> None:
    artifact.last_accessed_at = _now()
    db.commit()


def cleanup_export_artifact_files(artifact: ContentFileExportArtifact) -> None:
    if not artifact.storage_path:
        return
    storage_path = Path(artifact.storage_path)
    with suppress(OSError):
        if storage_path.exists():
            storage_path.unlink()
