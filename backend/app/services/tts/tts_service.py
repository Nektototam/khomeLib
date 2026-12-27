from __future__ import annotations

import asyncio
import json
import logging
import re
import shutil
import time
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID

from redis.exceptions import RedisError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.models.tts import TtsPlaybackState, TtsUsageLog
from app.models.user_account import UserAccount
from app.schemas.tts import (
    TtsBookStatusDto,
    TtsChapterStatusDto,
    TtsChapterSyncDto,
    TtsConfigDto,
    TtsLocateRequest,
    TtsLocateResponseDto,
    TtsPlaybackStateDto,
    TtsPlaybackStateUpdateRequest,
    TtsPrepareChapterResponseDto,
    TtsSyncEntryDto,
    TtsVoiceDto,
)
from app.services import scan_queue
from app.services.llm_usage_reporter import LLMUsageEvent, report_llm_usage
from app.services.tts.audio_builder import (
    build_chapter_dir,
    chapter_audio_path,
    chapter_sync_path,
    estimate_uncached_chars,
    synthesize_and_build_chapter,
)
from app.services.tts.preprocessor import (
    BookChaptersResult,
    extract_book_chapters,
    locate_in_chapters,
    prepare_chapter_paragraphs,
)
from app.services.tts.provider import (
    SUPPORTED_TTS_LANGUAGES,
    GoogleChirp3Provider,
    TTSAudioNotReadyError,
    TTSChapterNotFoundError,
    TTSConfigError,
    TTSProvider,
    TTSProviderError,
    TTSQuotaExceededError,
    TTSVoice,
)

logger = logging.getLogger(__name__)

CHIRP3_FREE_TIER_CHARS = 1_000_000
CHIRP3_PRICE_PER_1M_CHARS_USD = 30.0
_LOCK_TTL_SECONDS = 300
_REDIS_LOCK_PREFIX = "khomelib:tts:lock:"

_IN_PROCESS_LOCKS: dict[tuple[UUID, str, str, int], asyncio.Lock] = {}
_ACTIVE_CHAPTER_JOBS: set[tuple[UUID, str, str, int]] = set()


def get_tts_provider() -> TTSProvider:
    return GoogleChirp3Provider()


def current_month_key() -> str:
    return datetime.now(UTC).strftime("%Y-%m")


def get_monthly_chars_used(db: Session, month_key: str | None = None) -> int:
    resolved_month = month_key or current_month_key()
    total = db.scalar(
        select(func.coalesce(func.sum(TtsUsageLog.chars_count), 0)).where(
            TtsUsageLog.month_key == resolved_month
        )
    )
    return int(total or 0)


def calculate_tts_cost_usd(chars_used_before: int, chars_billed: int) -> float:
    if chars_billed <= 0:
        return 0.0
    free_remaining = max(0, CHIRP3_FREE_TIER_CHARS - max(0, chars_used_before))
    billable_chars = max(0, chars_billed - free_remaining)
    return round((billable_chars / 1_000_000.0) * CHIRP3_PRICE_PER_1M_CHARS_USD, 6)


def estimate_over_quota_cost_usd(chars_required: int) -> float:
    if chars_required <= 0:
        return 0.0
    return round((chars_required / 1_000_000.0) * CHIRP3_PRICE_PER_1M_CHARS_USD, 6)


def _get_playback_state_row(
    db: Session,
    *,
    user_id: UUID,
    content_item_id: UUID,
) -> TtsPlaybackState | None:
    return db.scalar(
        select(TtsPlaybackState).where(
            TtsPlaybackState.user_id == user_id,
            TtsPlaybackState.content_item_id == content_item_id,
        )
    )


def _to_playback_state_dto(row: TtsPlaybackState) -> TtsPlaybackStateDto:
    return TtsPlaybackStateDto(
        provider=row.provider,
        voice_id=row.voice_id,
        playback_rate=float(row.playback_rate),
        chapter_idx=int(row.chapter_idx),
        position_ms=int(row.position_ms),
        paragraph_idx=int(row.paragraph_idx),
        updated_at=row.updated_at,
    )


def _manifest_path(chapter_dir: Path) -> Path:
    return chapter_dir / "manifest.json"


def _read_manifest(chapter_dir: Path) -> dict[str, Any]:
    path = _manifest_path(chapter_dir)
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def _write_manifest(chapter_dir: Path, payload: dict[str, Any]) -> None:
    chapter_dir.mkdir(parents=True, exist_ok=True)
    path = _manifest_path(chapter_dir)
    part_path = path.with_name("manifest.json.part")
    part_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    part_path.replace(path)


def _update_manifest_chapter(
    chapter_dir: Path,
    *,
    language: str,
    chapter_idx: int,
    duration_ms: int,
    chars_count: int,
) -> None:
    manifest = _read_manifest(chapter_dir)
    chapters_map = manifest.get("chapters")
    if not isinstance(chapters_map, dict):
        chapters_map = {}
    chapters_map[str(chapter_idx)] = {
        "duration_ms": duration_ms,
        "chars_count": chars_count,
        "updated_at": datetime.now(UTC).isoformat(),
    }
    total_chars = sum(
        int(entry.get("chars_count", 0))
        for entry in chapters_map.values()
        if isinstance(entry, dict)
    )
    manifest["language"] = language
    manifest["chapters"] = chapters_map
    manifest["total_chars"] = total_chars
    manifest["updated_at"] = datetime.now(UTC).isoformat()
    _write_manifest(chapter_dir, manifest)


def _read_sync_entries(path: Path) -> list[TtsSyncEntryDto]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise TTSAudioNotReadyError(
            "Данные синхронизации главы повреждены или недоступны."
        ) from exc
    if not isinstance(payload, list):
        raise TTSAudioNotReadyError("Некорректный формат данных синхронизации.")
    entries: list[TtsSyncEntryDto] = []
    for item in payload:
        if not isinstance(item, dict):
            continue
        entries.append(
            TtsSyncEntryDto(
                paragraph_idx=int(item["paragraph_idx"]),
                start_ms=int(item["start_ms"]),
                end_ms=int(item["end_ms"]),
            )
        )
    return entries


def _get_chapter_duration_ms(chapter_dir: Path, chapter_idx: int) -> int | None:
    manifest = _read_manifest(chapter_dir)
    chapters_map = manifest.get("chapters")
    if isinstance(chapters_map, dict):
        entry = chapters_map.get(str(chapter_idx))
        if isinstance(entry, dict) and isinstance(entry.get("duration_ms"), (int, float)):
            return int(entry["duration_ms"])
    sync_path = chapter_sync_path(chapter_dir, chapter_idx)
    if sync_path.is_file():
        try:
            entries = _read_sync_entries(sync_path)
            if entries:
                return max(entry.end_ms for entry in entries)
        except TTSAudioNotReadyError:
            return None
    return None


@asynccontextmanager
async def _chapter_lock(lock_key: tuple[UUID, str, str, int]):
    lock = _IN_PROCESS_LOCKS.setdefault(lock_key, asyncio.Lock())
    async with lock:
        redis_key = (
            f"{_REDIS_LOCK_PREFIX}{lock_key[0]}:{lock_key[1]}:{lock_key[2]}:{lock_key[3]}"
        )
        redis_acquired = False
        try:
            redis_client = scan_queue.get_redis_client()
            redis_acquired = bool(
                redis_client.set(redis_key, "1", nx=True, ex=_LOCK_TTL_SECONDS)
            )
        except (RedisError, OSError):
            redis_acquired = False

        _ACTIVE_CHAPTER_JOBS.add(lock_key)
        try:
            yield
        finally:
            _ACTIVE_CHAPTER_JOBS.discard(lock_key)
            if redis_acquired:
                try:
                    scan_queue.get_redis_client().delete(redis_key)
                except (RedisError, OSError):
                    pass


def _has_any_item_cache(cache_root: Path, content_item_id: UUID) -> bool:
    item_dir = cache_root / str(content_item_id)
    if not item_dir.is_dir():
        return False
    return any(item_dir.rglob("*.m4a"))


_VOICE_LOCALE_RE = re.compile(r"^([a-z]{2}-[A-Z]{2})-")


def _extract_locale_from_voice_id(voice_id: str | None) -> str | None:
    if not voice_id:
        return None
    match = _VOICE_LOCALE_RE.match(voice_id.strip())
    return match.group(1) if match else None


def _resolve_language_voice(
    voices: list[TTSVoice],
    preferred_voice_id: str | None,
    language_code: str,
) -> str:
    if preferred_voice_id:
        for voice in voices:
            if voice.voice_id == preferred_voice_id:
                return voice.voice_id
        # Allow explicitly requested voice_id matching the locale if voice listing is stale.
        if preferred_voice_id.startswith(f"{language_code}-"):
            return preferred_voice_id
    if voices:
        return voices[0].voice_id
    raise TTSProviderError(
        f"Для языка {language_code} не найдено ни одного доступного голоса Chirp 3 HD."
    )


def _find_cached_voice_dir(
    cache_root: Path,
    content_item_id: UUID,
    provider_id: str,
    voice_id: str | None,
    chapter_idx: int,
) -> tuple[str, Path] | None:
    if voice_id:
        chapter_dir = build_chapter_dir(cache_root, content_item_id, provider_id, voice_id)
        if chapter_audio_path(chapter_dir, chapter_idx).is_file():
            return voice_id, chapter_dir
        return None
    item_dir = cache_root / str(content_item_id)
    if not item_dir.is_dir():
        return None
    for candidate in sorted(item_dir.iterdir()):
        if not candidate.is_dir():
            continue
        if chapter_audio_path(candidate, chapter_idx).is_file():
            prefix = f"{provider_id}_"
            resolved_voice = (
                candidate.name[len(prefix) :]
                if candidate.name.startswith(prefix)
                else candidate.name
            )
            return resolved_voice, candidate
    return None


async def get_tts_config(
    db: Session,
    *,
    provider: TTSProvider | None = None,
) -> TtsConfigDto:
    settings = get_settings()
    resolved_provider = provider or get_tts_provider()
    month_key = current_month_key()
    chars_used = get_monthly_chars_used(db, month_key)

    voices_by_language: dict[str, list[TtsVoiceDto]] = {}
    if settings.is_tts_configured:
        for language_code in SUPPORTED_TTS_LANGUAGES:
            try:
                voices = await resolved_provider.list_voices(language_code)
            except (TTSConfigError, TTSProviderError) as exc:
                logger.warning("Failed to list TTS voices for %s: %s", language_code, exc)
                voices = []
            voices_by_language[language_code] = [
                TtsVoiceDto(
                    voice_id=voice.voice_id,
                    language_code=voice.language_code,
                    display_name=voice.display_name,
                    gender=voice.gender,
                )
                for voice in voices
            ]

    return TtsConfigDto(
        enabled=settings.is_tts_configured,
        provider=resolved_provider.provider_id,
        model=resolved_provider.model_id,
        voices_by_language=voices_by_language,
        monthly_chars_used=chars_used,
        monthly_char_limit=settings.tts_monthly_char_limit,
        month_key=month_key,
    )


async def get_book_tts_status(
    db: Session,
    *,
    user: UserAccount,
    content_item: ContentItem,
    voice_id: str | None = None,
    provider: TTSProvider | None = None,
) -> TtsBookStatusDto:
    settings = get_settings()
    resolved_provider = provider or get_tts_provider()
    cache_root = settings.resolved_tts_cache_dir
    playback_row = _get_playback_state_row(db, user_id=user.id, content_item_id=content_item.id)
    month_key = current_month_key()
    chars_used = get_monthly_chars_used(db, month_key)

    extracted: BookChaptersResult = extract_book_chapters(
        db,
        user=user,
        content_item=content_item,
    )
    selected_voice_id = (voice_id or "").strip() or (
        playback_row.voice_id if playback_row is not None else None
    )
    if not selected_voice_id and settings.is_tts_configured:
        try:
            voices = await resolved_provider.list_voices(extracted.language)
            if voices:
                selected_voice_id = voices[0].voice_id
        except (TTSConfigError, TTSProviderError):
            selected_voice_id = None

    chapter_dir = (
        build_chapter_dir(
            cache_root,
            content_item.id,
            resolved_provider.provider_id,
            selected_voice_id,
        )
        if selected_voice_id
        else None
    )

    chapter_statuses: list[TtsChapterStatusDto] = []
    for chapter in extracted.chapters:
        state = "pending"
        duration_ms: int | None = None
        if selected_voice_id and chapter_dir is not None:
            lock_key = (
                content_item.id,
                resolved_provider.provider_id,
                selected_voice_id,
                chapter.chapter_idx,
            )
            audio_exists = chapter_audio_path(chapter_dir, chapter.chapter_idx).is_file()
            sync_exists = chapter_sync_path(chapter_dir, chapter.chapter_idx).is_file()
            if audio_exists and sync_exists:
                state = "ready"
                duration_ms = _get_chapter_duration_ms(chapter_dir, chapter.chapter_idx)
            elif lock_key in _ACTIVE_CHAPTER_JOBS:
                state = "processing"
        chapter_statuses.append(
            TtsChapterStatusDto(
                chapter_idx=chapter.chapter_idx,
                title=chapter.title,
                char_count=chapter.char_count,
                status=state,
                duration_ms=duration_ms,
            )
        )

    return TtsBookStatusDto(
        enabled=settings.is_tts_configured,
        content_item_id=content_item.id,
        provider=resolved_provider.provider_id,
        language=extracted.language,
        selected_voice_id=selected_voice_id,
        has_cache=_has_any_item_cache(cache_root, content_item.id),
        chapters=chapter_statuses,
        playback_state=_to_playback_state_dto(playback_row) if playback_row is not None else None,
        monthly_chars_used=chars_used,
        monthly_char_limit=settings.tts_monthly_char_limit,
    )


async def prepare_chapter(
    db: Session,
    *,
    user: UserAccount,
    content_item: ContentItem,
    chapter_idx: int,
    voice_id: str | None = None,
    allow_over_quota: bool = False,
    provider: TTSProvider | None = None,
) -> TtsPrepareChapterResponseDto:
    settings = get_settings()
    if not settings.is_tts_configured:
        raise TTSConfigError(
            "Озвучивание сейчас отключено. Настройте KHOMELIB_TTS_ENABLED и GOOGLE_TTS_API_KEY."
        )

    resolved_provider = provider or get_tts_provider()
    cache_root = settings.resolved_tts_cache_dir
    extracted = extract_book_chapters(db, user=user, content_item=content_item)
    if chapter_idx < 0 or chapter_idx >= len(extracted.chapters):
        raise TTSChapterNotFoundError("Указанная глава не найдена.")

    playback_row = _get_playback_state_row(db, user_id=user.id, content_item_id=content_item.id)
    preferred_voice_id = (voice_id or "").strip() or (
        playback_row.voice_id if playback_row is not None else None
    )
    voice_language_code = _extract_locale_from_voice_id(preferred_voice_id) or extracted.language
    voices = await resolved_provider.list_voices(voice_language_code)
    resolved_voice_id = _resolve_language_voice(
        voices,
        preferred_voice_id,
        voice_language_code,
    )
    voice_language_code = _extract_locale_from_voice_id(resolved_voice_id) or voice_language_code

    chapter_dir = build_chapter_dir(
        cache_root,
        content_item.id,
        resolved_provider.provider_id,
        resolved_voice_id,
    )
    audio_path = chapter_audio_path(chapter_dir, chapter_idx)
    sync_path = chapter_sync_path(chapter_dir, chapter_idx)
    month_key = current_month_key()

    if audio_path.is_file() and sync_path.is_file():
        duration_ms = _get_chapter_duration_ms(chapter_dir, chapter_idx) or 0
        return TtsPrepareChapterResponseDto(
            content_item_id=content_item.id,
            chapter_idx=chapter_idx,
            voice_id=resolved_voice_id,
            language=extracted.language,
            cached=True,
            duration_ms=duration_ms,
            chars_billed=0,
            estimated_cost_usd=0.0,
            monthly_chars_used=get_monthly_chars_used(db, month_key),
            monthly_char_limit=settings.tts_monthly_char_limit,
        )

    chapter = extracted.chapters[chapter_idx]
    prepared_paragraphs = prepare_chapter_paragraphs(chapter.paragraphs)
    if not prepared_paragraphs:
        raise TTSProviderError("В выбранной главе нет текста для озвучивания.")

    lock_key = (content_item.id, resolved_provider.provider_id, resolved_voice_id, chapter_idx)
    async with _chapter_lock(lock_key):
        # Re-check cache after acquiring lock so concurrent callers do not double-synthesize.
        if audio_path.is_file() and sync_path.is_file():
            duration_ms = _get_chapter_duration_ms(chapter_dir, chapter_idx) or 0
            return TtsPrepareChapterResponseDto(
                content_item_id=content_item.id,
                chapter_idx=chapter_idx,
                voice_id=resolved_voice_id,
                language=extracted.language,
                cached=True,
                duration_ms=duration_ms,
                chars_billed=0,
                estimated_cost_usd=0.0,
                monthly_chars_used=get_monthly_chars_used(db, month_key),
                monthly_char_limit=settings.tts_monthly_char_limit,
            )

        chars_used_before = get_monthly_chars_used(db, month_key)
        chars_required = estimate_uncached_chars(
            prepared_paragraphs,
            chapter_dir / ".tmp",
            resolved_voice_id,
        )
        chars_remaining = max(0, settings.tts_monthly_char_limit - chars_used_before)
        if (
            chars_used_before + chars_required > settings.tts_monthly_char_limit
            and not allow_over_quota
        ):
            over_chars = chars_used_before + chars_required - settings.tts_monthly_char_limit
            estimated_cost = estimate_over_quota_cost_usd(over_chars)
            raise TTSQuotaExceededError(
                "Превышен месячный бесплатный лимит символов озвучивания.",
                chars_required=chars_required,
                chars_used=chars_used_before,
                chars_remaining=chars_remaining,
                monthly_limit=settings.tts_monthly_char_limit,
                estimated_cost_usd=estimated_cost,
            )

        started_at = time.monotonic()
        try:
            built = await synthesize_and_build_chapter(
                provider=resolved_provider,
                cache_root=cache_root,
                content_item_id=content_item.id,
                chapter_idx=chapter_idx,
                voice_id=resolved_voice_id,
                language_code=voice_language_code,
                prepared_paragraphs=prepared_paragraphs,
                ffmpeg_command=settings.tts_ffmpeg_command,
            )
        except Exception:
            elapsed_ms = int((time.monotonic() - started_at) * 1000)
            await report_llm_usage(
                LLMUsageEvent(
                    provider=resolved_provider.provider_id,
                    model=resolved_provider.model_id,
                    feature="tts_chapter_synthesis",
                    input_tokens=0,
                    output_tokens=0,
                    cost_usd=0.0,
                    latency_ms=elapsed_ms,
                    status="error",
                    cost_is_authoritative=True,
                )
            )
            raise

        elapsed_ms = int((time.monotonic() - started_at) * 1000)
        actual_cost_usd = calculate_tts_cost_usd(chars_used_before, built.newly_billed_chars)

        if built.newly_billed_chars > 0:
            db.add(
                TtsUsageLog(
                    month_key=month_key,
                    provider=resolved_provider.provider_id,
                    model=resolved_provider.model_id,
                    voice_id=resolved_voice_id,
                    content_item_id=content_item.id,
                    chapter_idx=chapter_idx,
                    chars_count=built.newly_billed_chars,
                    audio_seconds=round(built.duration_ms / 1000.0, 3),
                    estimated_cost_usd=actual_cost_usd,
                )
            )
            db.commit()

        _update_manifest_chapter(
            chapter_dir,
            language=extracted.language,
            chapter_idx=chapter_idx,
            duration_ms=built.duration_ms,
            chars_count=built.total_chars,
        )

        await report_llm_usage(
            LLMUsageEvent(
                provider=resolved_provider.provider_id,
                model=resolved_provider.model_id,
                feature="tts_chapter_synthesis",
                input_tokens=built.newly_billed_chars,
                output_tokens=0,
                cost_usd=actual_cost_usd,
                latency_ms=elapsed_ms,
                status="ok",
                cost_is_authoritative=True,
            )
        )

        return TtsPrepareChapterResponseDto(
            content_item_id=content_item.id,
            chapter_idx=chapter_idx,
            voice_id=resolved_voice_id,
            language=extracted.language,
            cached=False,
            duration_ms=built.duration_ms,
            chars_billed=built.newly_billed_chars,
            estimated_cost_usd=actual_cost_usd,
            monthly_chars_used=get_monthly_chars_used(db, month_key),
            monthly_char_limit=settings.tts_monthly_char_limit,
        )


def resolve_chapter_audio_path(
    db: Session,
    *,
    user: UserAccount,
    content_item: ContentItem,
    chapter_idx: int,
    voice_id: str | None = None,
    provider_id: str = "google_chirp3_hd",
) -> Path:
    cache_root = get_settings().resolved_tts_cache_dir
    preferred_voice = (voice_id or "").strip() or None
    if preferred_voice is None:
        playback_row = _get_playback_state_row(db, user_id=user.id, content_item_id=content_item.id)
        if playback_row is not None and playback_row.voice_id:
            preferred_voice = playback_row.voice_id

    found = _find_cached_voice_dir(
        cache_root,
        content_item.id,
        provider_id,
        preferred_voice,
        chapter_idx,
    )
    if found is None and preferred_voice is not None:
        found = _find_cached_voice_dir(
            cache_root,
            content_item.id,
            provider_id,
            None,
            chapter_idx,
        )
    if found is None:
        raise TTSAudioNotReadyError("Аудио для этой главы ещё не подготовлено.")
    _, chapter_dir = found
    return chapter_audio_path(chapter_dir, chapter_idx)


def read_chapter_sync(
    db: Session,
    *,
    user: UserAccount,
    content_item: ContentItem,
    chapter_idx: int,
    voice_id: str | None = None,
    provider_id: str = "google_chirp3_hd",
) -> TtsChapterSyncDto:
    cache_root = get_settings().resolved_tts_cache_dir
    preferred_voice = (voice_id or "").strip() or None
    if preferred_voice is None:
        playback_row = _get_playback_state_row(db, user_id=user.id, content_item_id=content_item.id)
        if playback_row is not None and playback_row.voice_id:
            preferred_voice = playback_row.voice_id

    found = _find_cached_voice_dir(
        cache_root,
        content_item.id,
        provider_id,
        preferred_voice,
        chapter_idx,
    )
    if found is None and preferred_voice is not None:
        found = _find_cached_voice_dir(
            cache_root,
            content_item.id,
            provider_id,
            None,
            chapter_idx,
        )
    if found is None:
        raise TTSAudioNotReadyError("Синхронизация для этой главы ещё не подготовлена.")
    resolved_voice, chapter_dir = found
    sync_path = chapter_sync_path(chapter_dir, chapter_idx)
    if not sync_path.is_file():
        raise TTSAudioNotReadyError("Файл синхронизации главы не найден.")
    return TtsChapterSyncDto(
        content_item_id=content_item.id,
        chapter_idx=chapter_idx,
        voice_id=resolved_voice,
        entries=_read_sync_entries(sync_path),
    )


def upsert_playback_state(
    db: Session,
    *,
    user: UserAccount,
    content_item: ContentItem,
    payload: TtsPlaybackStateUpdateRequest,
) -> TtsPlaybackStateDto:
    row = _get_playback_state_row(db, user_id=user.id, content_item_id=content_item.id)
    now = datetime.now(UTC)
    provider_id = (payload.provider or "google_chirp3_hd").strip() or "google_chirp3_hd"
    voice_id = payload.voice_id.strip() if payload.voice_id and payload.voice_id.strip() else None

    if row is None:
        row = TtsPlaybackState(
            user_id=user.id,
            content_item_id=content_item.id,
            provider=provider_id,
            voice_id=voice_id,
            playback_rate=float(payload.playback_rate),
            chapter_idx=int(payload.chapter_idx),
            position_ms=int(payload.position_ms),
            paragraph_idx=int(payload.paragraph_idx),
            updated_at=now,
        )
        db.add(row)
    else:
        row.provider = provider_id
        if voice_id is not None:
            row.voice_id = voice_id
        row.playback_rate = float(payload.playback_rate)
        row.chapter_idx = int(payload.chapter_idx)
        row.position_ms = int(payload.position_ms)
        row.paragraph_idx = int(payload.paragraph_idx)
        row.updated_at = now

    db.commit()
    db.refresh(row)
    return _to_playback_state_dto(row)


def locate_reading_position(
    db: Session,
    *,
    user: UserAccount,
    content_item: ContentItem,
    payload: TtsLocateRequest,
) -> TtsLocateResponseDto:
    extracted = extract_book_chapters(db, user=user, content_item=content_item)
    located = locate_in_chapters(
        extracted.chapters,
        excerpt=payload.excerpt,
        toc_label=payload.toc_label,
        fraction=payload.fraction,
    )
    return TtsLocateResponseDto(
        content_item_id=content_item.id,
        chapter_idx=located.chapter_idx,
        paragraph_idx=located.paragraph_idx,
        chapter_fraction=located.chapter_fraction,
        match_strategy=located.match_strategy,
    )


def delete_book_tts_cache(
    db: Session,
    *,
    user: UserAccount,
    content_item: ContentItem,
) -> None:
    cache_root = get_settings().resolved_tts_cache_dir.resolve()
    item_dir = (cache_root / str(content_item.id)).resolve()
    # Guard against accidental path traversal outside the configured TTS cache root.
    if item_dir.parent == cache_root and item_dir.exists():
        shutil.rmtree(item_dir)

    playback_row = _get_playback_state_row(db, user_id=user.id, content_item_id=content_item.id)
    if playback_row is not None:
        db.delete(playback_row)
        db.commit()
