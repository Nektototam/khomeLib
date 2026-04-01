from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.schemas.admin import ScanJobDto
from app.schemas.ai import AiChatResponse, AiSourceDto
from app.schemas.content_items import (
    BookDetailsDto,
    ContentFileDto,
    ContentItemCardDto,
    ContentItemDetailDto,
    ContributorDto,
    TextStatusDto,
)
from app.schemas.storage_roots import StorageRootDto, StorageRootStatsDto

NAS_ROOT_ID = UUID("11111111-1111-1111-1111-111111111111")
BOOK_ID = UUID("22222222-2222-2222-2222-222222222222")
FILE_ID = UUID("33333333-3333-3333-3333-333333333333")
SESSION_ID = UUID("44444444-4444-4444-4444-444444444444")
MESSAGE_ID = UUID("55555555-5555-5555-5555-555555555555")
CHUNK_ID = UUID("66666666-6666-6666-6666-666666666666")


def list_storage_roots() -> list[StorageRootDto]:
    return [
        StorageRootDto(
            id=NAS_ROOT_ID,
            name="Main NAS Library",
            source_type="nas",
            root_path=r"\\nas\books",
            is_enabled=True,
            scan_mode="scheduled",
            trust_level="high",
            priority=100,
            last_scan_at=datetime.now(UTC),
        )
    ]


def get_storage_root_stats(storage_root_id: UUID) -> StorageRootStatsDto:
    return StorageRootStatsDto(
        storage_root_id=storage_root_id,
        files_count=1200,
        books_count=1084,
        documents_count=116,
        parse_errors_count=4,
        last_scan_at=datetime.now(UTC),
    )


def list_content_items() -> list[ContentItemCardDto]:
    return [
        ContentItemCardDto(
            id=BOOK_ID,
            content_type="book",
            title="Пикник на обочине",
            language="ru",
            publication_year=1972,
            summary="Философская научная фантастика о Зоне и её последствиях.",
            has_text=True,
            has_cover=True,
            metadata_quality="normalized",
            contributors=[
                ContributorDto(
                    person_id=uuid4(),
                    display_name="Аркадий Стругацкий",
                    role="author",
                )
            ],
            primary_file={
                "id": FILE_ID,
                "media_format": "fb2",
                "storage_root_id": NAS_ROOT_ID,
            },
            cover_url=f"/api/v1/content-items/{BOOK_ID}/cover",
        )
    ]


def get_content_item(content_item_id: UUID) -> ContentItemDetailDto:
    return ContentItemDetailDto(
        id=content_item_id,
        content_type="book",
        title="Пикник на обочине",
        summary="Роман о встрече человечества с непостижимыми следами чужой цивилизации.",
        annotation="Один из ключевых текстов философской советской НФ.",
        description="Demo-запись для backend skeleton.",
        metadata_quality="normalized",
        contributors=[
            ContributorDto(
                person_id=uuid4(),
                display_name="Аркадий Стругацкий",
                role="author",
            )
        ],
        genres=["science-fiction", "philosophical-fiction"],
        tags=["demo", "classic"],
        book_details=BookDetailsDto(book_kind="fiction"),
        files=[
            ContentFileDto(
                id=FILE_ID,
                storage_root_id=NAS_ROOT_ID,
                file_name="piknik_na_obochine.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
            )
        ],
    )


def get_text_status(content_item_id: UUID) -> TextStatusDto:
    return TextStatusDto(
        content_item_id=content_item_id,
        has_text=True,
        chunk_count=412,
        embedding_status="pending",
    )


def enqueue_scan(storage_root_id: UUID | None = None) -> ScanJobDto:
    return ScanJobDto(
        id=uuid4(),
        storage_root_id=storage_root_id,
        job_type="scan",
        status="queued",
        started_at=datetime.now(UTC),
        stats={},
    )


def chat_over_library() -> AiChatResponse:
    return AiChatResponse(
        session_id=SESSION_ID,
        message_id=MESSAGE_ID,
        content=(
            "В skeleton-режиме я пока отвечаю по demo-данным, "
            "но маршрут и формат источников уже готовы."
        ),
        sources=[
            AiSourceDto(
                content_item_id=BOOK_ID,
                title="Пикник на обочине",
                source_file_id=FILE_ID,
                chunk_id=CHUNK_ID,
                reason="Demo source for API contract validation",
                snippet="Философская научная фантастика о Зоне и её последствиях.",
                locator={"section": "Аннотация"},
            )
        ],
    )
