from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse, Response, StreamingResponse
from sqlalchemy.orm import Session

from app.db import get_db
from app.services import content_files as content_files_service

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]


@router.get("/{content_file_id}/download")
def download_content_file(content_file_id: UUID, db: DbSession = None) -> Response:
    content_file = content_files_service.get_content_file(db, content_file_id)
    if content_file is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content file not found.")

    download_target = content_files_service.resolve_download_target(content_file)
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
            media_type=content_file.mime_type or "application/octet-stream",
            headers=content_files_service.build_download_headers(
                content_file.file_name,
                file_size_bytes=download_target.file_size_bytes,
            ),
        )

    return FileResponse(
        path=download_target.path,
        media_type=content_file.mime_type or "application/octet-stream",
        filename=content_file.file_name,
    )