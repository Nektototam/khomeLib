from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse, Response
from sqlalchemy.orm import Session

from app.core.auth import verify_opds_access
from app.db import get_db
from app.services import content_files as content_files_service
from app.services import opds as opds_service

router = APIRouter(dependencies=[Depends(verify_opds_access)])
DbSession = Annotated[Session, Depends(get_db)]


@router.get("", name="opds_root")
def opds_root(request: Request) -> Response:
    return Response(
        content=opds_service.render_root_feed(request),
        media_type=opds_service.opds_media_type("navigation"),
    )


@router.get("/navigation/recent", name="opds_recent")
def opds_recent(request: Request, db: DbSession) -> Response:
    items = opds_service.list_recent_items(db)
    return Response(
        content=opds_service.render_recent_feed(request, items),
        media_type=opds_service.opds_media_type("acquisition"),
    )


@router.get("/navigation/authors", name="opds_navigation_authors")
def opds_navigation_authors(request: Request) -> Response:
    return Response(
        content=opds_service.render_navigation_placeholder_feed(
            request,
            title="Authors",
            feed_id=str(request.url_for("opds_navigation_authors")),
            message=(
                "Авторская навигация будет обогащена после появления "
                "нормализованного contributor index."
            ),
        ),
        media_type=opds_service.opds_media_type("navigation"),
    )


@router.get("/navigation/series", name="opds_navigation_series")
def opds_navigation_series(request: Request) -> Response:
    return Response(
        content=opds_service.render_navigation_placeholder_feed(
            request,
            title="Series",
            feed_id=str(request.url_for("opds_navigation_series")),
            message=(
                "Серийная навигация появится после расширения metadata "
                "normalization в следующем срезе."
            ),
        ),
        media_type=opds_service.opds_media_type("navigation"),
    )


@router.get("/search", name="opds_search")
def opds_search(
    request: Request,
    db: DbSession,
    q: str = Query(default="", min_length=0),
) -> Response:
    items = opds_service.search_items(db, q)
    return Response(
        content=opds_service.render_search_feed(request, q, items),
        media_type=opds_service.opds_media_type("acquisition"),
    )


@router.get("/acquisition/{content_item_id}", name="opds_acquisition")
def opds_acquisition(
    content_item_id: UUID,
    request: Request,
    db: DbSession,
) -> RedirectResponse:
    item = opds_service.get_content_item_for_opds(db, content_item_id)
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content item not found.",
        )

    primary_file = content_files_service.get_primary_file(item)
    if primary_file is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content item has no downloadable file.",
        )

    download_target = content_files_service.resolve_download_target(
        primary_file
    )
    if download_target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content item is not available for download.",
        )

    return RedirectResponse(
        url=str(
            request.url_for(
                "download_content_file",
                content_file_id=primary_file.id,
            )
        ),
        status_code=status.HTTP_307_TEMPORARY_REDIRECT,
    )