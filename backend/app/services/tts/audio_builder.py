from __future__ import annotations

import asyncio
import hashlib
import io
import json
import logging
import re
import wave
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID

from app.core.config import get_settings
from app.services.tts.preprocessor import PreparedParagraph
from app.services.tts.provider import TTSProvider, TTSProviderError

logger = logging.getLogger(__name__)

PARAGRAPH_PAUSE_MS = 350
HEADING_PAUSE_MS = 900
# Keep concurrency low to avoid tripping Chirp 3 HD per-minute request limits on long chapters.
MAX_CONCURRENT_CHUNKS = 2
TTS_SAMPLE_RATE_HZ = 24_000
_UNSAFE_PATH_CHARS_RE = re.compile(r"[^A-Za-z0-9._-]+")


@dataclass(frozen=True, slots=True)
class SyncEntry:
    paragraph_idx: int
    start_ms: int
    end_ms: int


@dataclass(frozen=True, slots=True)
class BuiltChapterAudio:
    audio_path: Path
    sync_path: Path
    duration_ms: int
    sync_entries: list[SyncEntry]
    total_chars: int
    newly_billed_chars: int
    cached_chunks_reused: int


def sanitize_voice_dir_name(provider_id: str, voice_id: str) -> str:
    safe_provider = _UNSAFE_PATH_CHARS_RE.sub("_", provider_id).strip("._-") or "provider"
    safe_voice = _UNSAFE_PATH_CHARS_RE.sub("_", voice_id).strip("._-") or "voice"
    return f"{safe_provider}_{safe_voice}"


def chapter_stem(chapter_idx: int) -> str:
    return f"ch_{chapter_idx + 1:04d}"


def chapter_audio_path(chapter_dir: Path, chapter_idx: int) -> Path:
    return chapter_dir / f"{chapter_stem(chapter_idx)}.m4a"


def chapter_sync_path(chapter_dir: Path, chapter_idx: int) -> Path:
    return chapter_dir / f"{chapter_stem(chapter_idx)}.sync.json"


def build_chapter_dir(
    cache_root: Path,
    content_item_id: UUID,
    provider_id: str,
    voice_id: str,
) -> Path:
    return cache_root / str(content_item_id) / sanitize_voice_dir_name(provider_id, voice_id)


def chunk_cache_filename(voice_id: str, text: str) -> str:
    digest = hashlib.sha256(f"{voice_id}:{text}".encode("utf-8")).hexdigest()
    return f"{digest}.wav"


def get_wav_params(wav_bytes: bytes) -> tuple[int, int, int]:
    """Return (sample_rate, nchannels, sampwidth) from a WAV header."""
    with wave.open(io.BytesIO(wav_bytes), "rb") as wav_file:
        frame_rate = wav_file.getframerate()
        nchannels = wav_file.getnchannels()
        sampwidth = wav_file.getsampwidth()
    if frame_rate <= 0 or nchannels <= 0 or sampwidth <= 0:
        raise ValueError("WAV stream parameters must be positive")
    return frame_rate, nchannels, sampwidth


def get_wav_duration_ms(wav_bytes: bytes) -> int:
    with wave.open(io.BytesIO(wav_bytes), "rb") as wav_file:
        frame_rate = wav_file.getframerate()
        frame_count = wav_file.getnframes()
    if frame_rate <= 0:
        raise ValueError("WAV sample rate must be positive")
    return int(round((frame_count / frame_rate) * 1000.0))


def is_valid_wav_file(path: Path) -> bool:
    if not path.is_file():
        return False
    try:
        data = path.read_bytes()
        return get_wav_duration_ms(data) > 0
    except (OSError, wave.Error, ValueError, EOFError):
        return False


def generate_silence_wav(
    duration_ms: int,
    sample_rate: int = TTS_SAMPLE_RATE_HZ,
    *,
    nchannels: int = 1,
    sampwidth: int = 2,
) -> bytes:
    frame_count = max(1, int(round((duration_ms / 1000.0) * sample_rate)))
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(nchannels)
        wav_file.setsampwidth(sampwidth)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(b"\x00" * (frame_count * nchannels * sampwidth))
    return buffer.getvalue()


def _write_bytes_atomic(target: Path, data: bytes) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    part_path = target.with_name(f"{target.name}.part")
    part_path.write_bytes(data)
    part_path.replace(target)


def _write_text_atomic(target: Path, text: str) -> None:
    _write_bytes_atomic(target, text.encode("utf-8"))


def _escape_concat_path(path: Path) -> str:
    return path.resolve().as_posix().replace("'", r"'\''")


def estimate_uncached_chars(
    prepared_paragraphs: list[PreparedParagraph],
    tmp_dir: Path,
    voice_id: str,
) -> int:
    seen_files: set[str] = set()
    uncached_chars = 0
    for paragraph in prepared_paragraphs:
        for chunk in paragraph.chunks:
            filename = chunk_cache_filename(voice_id, chunk)
            if filename in seen_files:
                continue
            seen_files.add(filename)
            if not is_valid_wav_file(tmp_dir / filename):
                uncached_chars += len(chunk)
    return uncached_chars


async def _run_ffmpeg_concat(
    concat_file: Path,
    output_part_path: Path,
    *,
    ffmpeg_command: str,
) -> None:
    try:
        process = await asyncio.create_subprocess_exec(
            ffmpeg_command,
            "-nostdin",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_file),
            "-c:a",
            "aac",
            "-b:a",
            "64k",
            "-ac",
            "1",
            "-movflags",
            "+faststart",
            "-f",
            "mp4",
            str(output_part_path),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
    except FileNotFoundError as exc:
        raise TTSProviderError(
            "Кодировщик аудио ffmpeg не найден на сервере."
        ) from exc

    _, stderr = await process.communicate()
    if process.returncode != 0:
        err_tail = stderr.decode("utf-8", errors="replace").strip()[-500:]
        logger.error("ffmpeg concat failed rc=%s stderr=%s", process.returncode, err_tail)
        raise TTSProviderError("Не удалось собрать аудиофайл главы. Повторите попытку.")


async def synthesize_and_build_chapter(
    *,
    provider: TTSProvider,
    cache_root: Path,
    content_item_id: UUID,
    chapter_idx: int,
    voice_id: str,
    language_code: str,
    prepared_paragraphs: list[PreparedParagraph],
    ffmpeg_command: str | None = None,
    max_concurrency: int = MAX_CONCURRENT_CHUNKS,
) -> BuiltChapterAudio:
    if not prepared_paragraphs:
        raise TTSProviderError("В выбранной главе нет текста для озвучивания.")

    resolved_ffmpeg = ffmpeg_command or get_settings().tts_ffmpeg_command
    chapter_dir = build_chapter_dir(cache_root, content_item_id, provider.provider_id, voice_id)
    tmp_dir = chapter_dir / ".tmp"
    chapter_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    unique_chunks: dict[str, str] = {}
    total_chars = 0
    for paragraph in prepared_paragraphs:
        for chunk in paragraph.chunks:
            total_chars += len(chunk)
            filename = chunk_cache_filename(voice_id, chunk)
            unique_chunks.setdefault(filename, chunk)

    semaphore = asyncio.Semaphore(max(1, max_concurrency))
    chunk_durations: dict[str, int] = {}
    wav_params: tuple[int, int, int] | None = None
    newly_billed_chars = 0
    cached_chunks_reused = 0
    created_tmp_files: set[Path] = set()

    async def _fetch_chunk(filename: str, text: str) -> None:
        nonlocal newly_billed_chars, cached_chunks_reused, wav_params
        chunk_path = tmp_dir / filename
        created_tmp_files.add(chunk_path)
        if chunk_path.is_file():
            try:
                existing_bytes = chunk_path.read_bytes()
                duration_ms = get_wav_duration_ms(existing_bytes)
                if duration_ms > 0:
                    if wav_params is None:
                        wav_params = get_wav_params(existing_bytes)
                    chunk_durations[filename] = duration_ms
                    cached_chunks_reused += 1
                    return
            except (OSError, wave.Error, ValueError, EOFError):
                pass

        async with semaphore:
            wav_bytes = await provider.synthesize_chunk(
                text,
                voice_id=voice_id,
                language_code=language_code,
            )
        try:
            duration_ms = get_wav_duration_ms(wav_bytes)
            chunk_wav_params = get_wav_params(wav_bytes)
        except (wave.Error, ValueError, EOFError) as exc:
            raise TTSProviderError(
                "Сервис озвучивания вернул повреждённый WAV-фрагмент."
            ) from exc

        if wav_params is None:
            wav_params = chunk_wav_params
        _write_bytes_atomic(chunk_path, wav_bytes)
        chunk_durations[filename] = duration_ms
        newly_billed_chars += len(text)

    await asyncio.gather(
        *(_fetch_chunk(filename, text) for filename, text in unique_chunks.items())
    )

    sample_rate, nchannels, sampwidth = wav_params or (TTS_SAMPLE_RATE_HZ, 1, 2)
    param_suffix = f"{sample_rate}hz_{nchannels}ch_{sampwidth}b"
    silence_para_path = tmp_dir / f"silence_{PARAGRAPH_PAUSE_MS}ms_{param_suffix}.wav"
    silence_head_path = tmp_dir / f"silence_{HEADING_PAUSE_MS}ms_{param_suffix}.wav"
    if not silence_para_path.is_file():
        _write_bytes_atomic(
            silence_para_path,
            generate_silence_wav(
                PARAGRAPH_PAUSE_MS,
                sample_rate,
                nchannels=nchannels,
                sampwidth=sampwidth,
            ),
        )
    if not silence_head_path.is_file():
        _write_bytes_atomic(
            silence_head_path,
            generate_silence_wav(
                HEADING_PAUSE_MS,
                sample_rate,
                nchannels=nchannels,
                sampwidth=sampwidth,
            ),
        )

    concat_lines: list[str] = []
    sync_entries: list[SyncEntry] = []
    cursor_ms = 0

    for p_pos, paragraph in enumerate(prepared_paragraphs):
        start_ms = cursor_ms
        for chunk in paragraph.chunks:
            filename = chunk_cache_filename(voice_id, chunk)
            chunk_path = tmp_dir / filename
            concat_lines.append(f"file '{_escape_concat_path(chunk_path)}'")
            cursor_ms += chunk_durations[filename]
        end_ms = cursor_ms
        sync_entries.append(
            SyncEntry(
                paragraph_idx=paragraph.paragraph_idx,
                start_ms=start_ms,
                end_ms=end_ms,
            )
        )

        is_last = p_pos == len(prepared_paragraphs) - 1
        if not is_last:
            if paragraph.is_heading:
                concat_lines.append(f"file '{_escape_concat_path(silence_head_path)}'")
                cursor_ms += HEADING_PAUSE_MS
            else:
                concat_lines.append(f"file '{_escape_concat_path(silence_para_path)}'")
                cursor_ms += PARAGRAPH_PAUSE_MS

    stem = chapter_stem(chapter_idx)
    concat_file = tmp_dir / f"{stem}.concat.txt"
    _write_text_atomic(concat_file, "\n".join(concat_lines) + "\n")

    final_audio_path = chapter_audio_path(chapter_dir, chapter_idx)
    # Keep the .m4a extension so ffmpeg and container tools always recognize MP4/M4A output.
    part_audio_path = final_audio_path.with_name(f"{stem}.part.m4a")
    final_sync_path = chapter_sync_path(chapter_dir, chapter_idx)

    try:
        await _run_ffmpeg_concat(
            concat_file,
            part_audio_path,
            ffmpeg_command=resolved_ffmpeg,
        )
        if not part_audio_path.is_file():
            raise TTSProviderError("Кодировщик аудио не создал итоговый файл главы.")
        part_audio_path.replace(final_audio_path)

        sync_payload = [
            {
                "paragraph_idx": entry.paragraph_idx,
                "start_ms": entry.start_ms,
                "end_ms": entry.end_ms,
            }
            for entry in sync_entries
        ]
        _write_text_atomic(final_sync_path, json.dumps(sync_payload, ensure_ascii=False))
    except Exception:
        part_audio_path.unlink(missing_ok=True)
        raise

    # Clean up only this chapter's temp files after atomic commit so other concurrent
    # chapters sharing .tmp/ do not lose resumable WAV chunks.
    for path in created_tmp_files:
        path.unlink(missing_ok=True)
    concat_file.unlink(missing_ok=True)
    try:
        remaining = [p for p in tmp_dir.iterdir() if not p.name.startswith("silence_")]
        if not remaining:
            for silence_file in tmp_dir.glob("silence_*.wav"):
                silence_file.unlink(missing_ok=True)
            tmp_dir.rmdir()
    except OSError:
        pass

    return BuiltChapterAudio(
        audio_path=final_audio_path,
        sync_path=final_sync_path,
        duration_ms=cursor_ms,
        sync_entries=sync_entries,
        total_chars=total_chars,
        newly_billed_chars=newly_billed_chars,
        cached_chunks_reused=cached_chunks_reused,
    )
