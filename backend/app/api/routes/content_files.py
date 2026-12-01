from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse, Response, StreamingResponse
from sqlalchemy.orm import Session

from app.core.auth import get_current_user, verify_download_access
from app.core.rate_limit import rate_limit_export
from app.db import get_db
from app.models.user_account import UserAccount
from app.schemas.content_files import (
    DownloadOfferListResponse,
    PrepareExportRequest,
    PrepareExportResponse,
)
from app.services import content_exports as content_exports_service
from app.services import content_files as content_files_service

router = APIRouter()
exports_router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]
DownloadAccess = Annotated[UserAccount | None, Depends(verify_download_access)]
CONTENT_FILE_NOT_FOUND = "Content file not found."
EXPORT_ARTIFACT_NOT_FOUND = "Export artifact not found."
DEFAULT_BINARY_MEDIA_TYPE = "application/octet-stream"


@router.get("/{content_file_id}/download")
def download_content_file(
    content_file_id: UUID,
    db: DbSession,
    _access: DownloadAccess,
) -> Response:
    content_file = content_files_service.get_content_file(db, content_file_id)
    if content_file is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=CONTENT_FILE_NOT_FOUND,
        )

    download_target = content_files_service.resolve_download_target(
        content_file
    )
    if download_target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content file is not available for download.",
        )

    if download_target.kind == "archive-member":
        assert download_target.member_path is not None
        return StreamingResponse(
            content=content_files_service.iter_archive_member_bytes(
                download_target.path,
                download_target.member_path,
            ),
            media_type=content_file.mime_type or DEFAULT_BINARY_MEDIA_TYPE,
            headers=content_files_service.build_download_headers(
                content_file.file_name,
                file_size_bytes=download_target.file_size_bytes,
            ),
        )

    return FileResponse(
        path=download_target.path,
        media_type=content_file.mime_type or DEFAULT_BINARY_MEDIA_TYPE,
        filename=content_file.file_name,
    )


@router.get("/{content_file_id}/downloads")
def list_download_offers(
    content_file_id: UUID,
    db: DbSession,
    _access: DownloadAccess,
) -> DownloadOfferListResponse:
    content_file = content_files_service.get_content_file(db, content_file_id)
    if content_file is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=CONTENT_FILE_NOT_FOUND,
        )
    return content_exports_service.list_download_offers(db, content_file)


@router.post(
    "/{content_file_id}/exports",
    dependencies=[Depends(rate_limit_export)],
)
def prepare_content_file_export(
    content_file_id: UUID,
    payload: PrepareExportRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> PrepareExportResponse:
    content_file = content_files_service.get_content_file(db, content_file_id)
    if content_file is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=CONTENT_FILE_NOT_FOUND,
        )

    try:
        result = content_exports_service.prepare_export(db, content_file, payload)
    except content_exports_service.ExportUnsupportedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    return result.response


@exports_router.get("/content-file-exports/{export_id}/download")
def download_content_file_export(
    export_id: UUID,
    db: DbSession,
    _access: DownloadAccess,
) -> Response:
    artifact = content_exports_service.get_export_artifact(db, export_id)
    if artifact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=EXPORT_ARTIFACT_NOT_FOUND,
        )

    export_path = content_exports_service.resolve_export_download(artifact)
    if export_path is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Export artifact is not ready for download.",
        )

    content_exports_service.touch_export_artifact(db, artifact)
    return FileResponse(
        path=export_path,
        media_type=artifact.mime_type or DEFAULT_BINARY_MEDIA_TYPE,
        filename=artifact.file_name or export_path.name,
    )