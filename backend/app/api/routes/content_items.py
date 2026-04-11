import logging
from typing import Annotated, Literal, NoReturn
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db import get_db
from app.models.user_account import UserAccount
from app.schemas.common import (
    PaginationParams,
    build_error_detail,
    build_pagination_dependency,
)
from app.schemas.content_items import (
    ContentFileDto,
    ContentItemDetailDto,
    PaginatedContentItemsResponse,
    TextStatusDto,
)
from app.schemas.reader import ReaderDescriptorDto
from app.services import content_items as content_items_service
from app.services import reader as reader_service

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]
CatalogPagination = Annotated[PaginationParams, Depends(build_pagination_dependency())]
logger = logging.getLogger("app.catalog")


def _raise_api_error(
    *,
    status_code: int,
    code: str,
    message: str,
    details: dict[str, object] | None = None,
) -> NoReturn:
    raise HTTPException(
        status_code=status_code,
        detail=build_error_detail(code, message, details=details),
    )


@router.get("", response_model=PaginatedContentItemsResponse)
def get_content_items(
    db: DbSession,
    pagination: CatalogPagination,
    q: str | None = None,
    author: str | None = Query(default=None, max_length=160),
    series: str | None = Query(default=None, max_length=160),
    genre: str | None = Query(default=None, max_length=120),
    publication_year: int | None = Query(default=None, ge=0, le=3000),
    content_type: Literal["book", "document"] | None = None,
    language: str | None = Query(default=None, max_length=32),
    media_format: str | None = Query(default=None, max_length=32),
    has_text: bool | None = None,
    metadata_quality: Literal["raw", "normalized", "verified"] | None = None,
) -> PaginatedContentItemsResponse:
    try:
        items, total, facets, diagnostics = content_items_service.list_content_items(
            db,
            q=q,
            author=author,
            series=series,
            genre=genre,
            publication_year=publication_year,
            content_type=content_type,
            language=language,
            media_format=media_format,
            has_text=has_text,
            metadata_quality=metadata_quality,
            limit=pagination.limit,
            offset=pagination.offset,
        )
    except content_items_service.CatalogQueryTimeoutError:
        logger.warning(
            (
                "Catalog query timed out: q=%r author=%r series=%r genre=%r "
                "language=%r format=%r offset=%s limit=%s"
            ),
            q,
            author,
            series,
            genre,
            language,
            media_format,
            pagination.offset,
            pagination.limit,
        )
        _raise_api_error(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="catalog_query_timeout",
            message="Каталог не успел обработать запрос. Сузьте выборку и повторите попытку.",
            details={"scope": "content-items"},
        )
    headers = {
        "Server-Timing": (
            f"catalog.total;dur={diagnostics.total_ms:.1f}, "
            f"catalog.fetch;dur={diagnostics.db_fetch_ms:.1f}, "
            f"catalog.filter;dur={diagnostics.in_memory_filter_ms:.1f}, "
            f"catalog.facets;dur={diagnostics.facet_build_ms:.1f}"
        ),
        "X-Catalog-Query-Ms": f"{diagnostics.total_ms:.1f}",
    }

    if diagnostics.total_ms >= 250:
        logger.info(
            (
                "Slow catalog query: total_ms=%.1f fetch_ms=%.1f filter_ms=%.1f "
                "facets_ms=%.1f total=%s scanned=%s offset=%s limit=%s q=%r "
                "author=%r series=%r genre=%r language=%r format=%r"
            ),
            diagnostics.total_ms,
            diagnostics.db_fetch_ms,
            diagnostics.in_memory_filter_ms,
            diagnostics.facet_build_ms,
            diagnostics.matched_items,
            diagnostics.scanned_items,
            pagination.offset,
            pagination.limit,
            q,
            author,
            series,
            genre,
            language,
            media_format,
        )

    payload = PaginatedContentItemsResponse(
        items=[content_items_service.to_card_dto(item) for item in items],
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
        facets=facets,
    )
    return JSONResponse(content=payload.model_dump(mode="json"), headers=headers)


@router.get("/{content_item_id}", response_model=ContentItemDetailDto)
def get_content_item_detail(
    content_item_id: UUID,
    db: DbSession,
) -> ContentItemDetailDto:
    item = content_items_service.get_content_item(db, content_item_id)
    if item is None:
        _raise_api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="content_item_not_found",
            message="Content item not found.",
            details={"content_item_id": str(content_item_id)},
        )
    return content_items_service.to_detail_dto(item)


@router.get("/{content_item_id}/files", response_model=list[ContentFileDto])
def get_content_item_files(content_item_id: UUID, db: DbSession) -> list[ContentFileDto]:
    item = content_items_service.get_content_item(db, content_item_id)
    if item is None:
        _raise_api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="content_item_not_found",
            message="Content item not found.",
            details={"content_item_id": str(content_item_id)},
        )
    return [content_items_service.to_file_dto(content_file) for content_file in item.content_files]


@router.get("/{content_item_id}/text-status", response_model=TextStatusDto)
def get_content_item_text_status(content_item_id: UUID, db: DbSession) -> TextStatusDto:
    item = content_items_service.get_content_item(db, content_item_id)
    if item is None:
        _raise_api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="content_item_not_found",
            message="Content item not found.",
            details={"content_item_id": str(content_item_id)},
        )
    return content_items_service.get_text_status(item)


@router.get("/{content_item_id}/read", response_model=ReaderDescriptorDto)
def get_reader_descriptor(
    content_item_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> ReaderDescriptorDto:
    item = content_items_service.get_content_item(db, content_item_id)
    if item is None:
        _raise_api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="content_item_not_found",
            message="Content item not found.",
            details={"content_item_id": str(content_item_id)},
        )
    return reader_service.build_reader_descriptor(item, db=db, user=current_user)
