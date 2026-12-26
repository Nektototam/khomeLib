from __future__ import annotations

import asyncio
import base64
import io
import json
import logging
import re
import time
import wave
from dataclasses import asdict, dataclass
from typing import Protocol

import httpx
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.services import scan_queue

logger = logging.getLogger(__name__)

SUPPORTED_TTS_LANGUAGES: tuple[str, ...] = ("ru-RU", "en-US", "es-ES", "de-DE")
GOOGLE_TTS_BASE_URL = "https://texttospeech.googleapis.com/v1"
GOOGLE_TTS_MAX_UTF8_BYTES = 5000
GOOGLE_TTS_SAMPLE_RATE_HZ = 24_000
_VOICES_REDIS_PREFIX = "khomelib:tts:voices:"
_RETRYABLE_STATUS_CODES = {429, 503}

# In-process fallback cache keyed by language_code -> (expires_monotonic, voices)
_MEMORY_VOICES_CACHE: dict[str, tuple[float, list[TTSVoice]]] = {}


class TTSServiceError(Exception):
    """Base error for TTS pipeline failures."""


class TTSConfigError(TTSServiceError):
    """Raised when TTS is disabled or misconfigured."""


class TTSProviderError(TTSServiceError):
    """Raised when the upstream TTS provider fails."""


class _TTSSentenceTooLongError(TTSProviderError):
    """Internal signal that Google TTS rejected a chunk for overly long sentences."""


class TTSChapterNotFoundError(TTSServiceError):
    """Raised when a requested chapter index does not exist."""


class TTSAudioNotReadyError(TTSServiceError):
    """Raised when chapter audio or sync data has not been prepared yet."""


class TTSQuotaExceededError(TTSServiceError):
    """Raised when preparing a chapter would exceed the monthly free character limit."""

    def __init__(
        self,
        message: str,
        *,
        chars_required: int,
        chars_used: int,
        chars_remaining: int,
        monthly_limit: int,
        estimated_cost_usd: float,
    ) -> None:
        super().__init__(message)
        self.chars_required = chars_required
        self.chars_used = chars_used
        self.chars_remaining = chars_remaining
        self.monthly_limit = monthly_limit
        self.estimated_cost_usd = estimated_cost_usd


@dataclass(frozen=True, slots=True)
class TTSVoice:
    voice_id: str
    language_code: str
    display_name: str
    gender: str | None = None


class TTSProvider(Protocol):
    provider_id: str
    model_id: str

    async def list_voices(self, language_code: str) -> list[TTSVoice]: ...

    async def synthesize_chunk(
        self,
        text: str,
        *,
        voice_id: str,
        language_code: str,
    ) -> bytes: ...


def clear_voices_cache() -> None:
    _MEMORY_VOICES_CACHE.clear()


def _extract_chirp3_display_name(voice_id: str) -> str:
    marker = "Chirp3-HD-"
    if marker in voice_id:
        suffix = voice_id.split(marker, 1)[1].strip()
        if suffix:
            return suffix
    return voice_id


def _ensure_wav_container(
    audio_bytes: bytes,
    sample_rate_hz: int = GOOGLE_TTS_SAMPLE_RATE_HZ,
) -> bytes:
    """Wrap raw 16-bit mono PCM in a RIFF/WAVE header if the provider returned headerless PCM."""
    if len(audio_bytes) >= 12 and audio_bytes[:4] == b"RIFF" and audio_bytes[8:12] == b"WAVE":
        return audio_bytes
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate_hz)
        wav_file.writeframes(audio_bytes)
    return buffer.getvalue()


def _read_voices_from_redis(language_code: str) -> list[TTSVoice] | None:
    try:
        raw = scan_queue.get_redis_client().get(f"{_VOICES_REDIS_PREFIX}{language_code}")
    except (RedisError, OSError):
        return None
    if not raw:
        return None
    try:
        payload = json.loads(raw)
        if not isinstance(payload, list):
            return None
        return [
            TTSVoice(
                voice_id=str(item["voice_id"]),
                language_code=str(item["language_code"]),
                display_name=str(item["display_name"]),
                gender=str(item["gender"]) if item.get("gender") else None,
            )
            for item in payload
            if isinstance(item, dict) and item.get("voice_id")
        ]
    except (TypeError, KeyError, json.JSONDecodeError):
        return None


def _write_voices_to_redis(language_code: str, voices: list[TTSVoice], ttl_seconds: int) -> None:
    try:
        scan_queue.get_redis_client().set(
            f"{_VOICES_REDIS_PREFIX}{language_code}",
            json.dumps([asdict(voice) for voice in voices], ensure_ascii=False),
            ex=max(60, ttl_seconds),
        )
    except (RedisError, OSError):
        return


_CLAUSE_BISECT_RE = re.compile(r"[.;:!?—–,]")
_MAX_BISECT_DEPTH = 4
_MAX_RETRY_AFTER_SECONDS = 10.0


def _extract_google_error(response: httpx.Response, api_key: str) -> tuple[str | None, str]:
    google_status: str | None = None
    detail = ""
    try:
        payload = response.json()
        err = payload.get("error") if isinstance(payload, dict) else None
        if isinstance(err, dict):
            raw_status = err.get("status")
            if isinstance(raw_status, str) and raw_status.strip():
                google_status = raw_status.strip()
            raw_message = err.get("message")
            if isinstance(raw_message, str) and raw_message.strip():
                detail = raw_message.strip()
    except ValueError:
        detail = response.text.strip()

    if api_key and api_key in detail:
        detail = detail.replace(api_key, "[REDACTED]")
    detail = " ".join(detail.split())
    if len(detail) > 240:
        detail = f"{detail[:237]}..."
    return google_status, detail


def _parse_retry_after_seconds(response: httpx.Response, fallback_delay: float) -> float:
    raw = response.headers.get("retry-after", "").strip()
    if raw:
        try:
            return min(_MAX_RETRY_AFTER_SECONDS, max(0.0, float(raw)))
        except ValueError:
            pass
    return fallback_delay


def _concat_wav_bytes(first_wav: bytes, second_wav: bytes) -> bytes:
    with wave.open(io.BytesIO(first_wav), "rb") as w1:
        params1 = (w1.getnchannels(), w1.getsampwidth(), w1.getframerate())
        frames1 = w1.readframes(w1.getnframes())
    with wave.open(io.BytesIO(second_wav), "rb") as w2:
        params2 = (w2.getnchannels(), w2.getsampwidth(), w2.getframerate())
        frames2 = w2.readframes(w2.getnframes())
    if params1 != params2:
        raise TTSProviderError("Google TTS вернул фрагменты с несовместимым форматом аудио.")
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(params1[0])
        out.setsampwidth(params1[1])
        out.setframerate(params1[2])
        out.writeframes(frames1 + frames2)
    return buffer.getvalue()


def _bisect_text_for_tts(text: str) -> tuple[str, str] | None:
    stripped = text.strip()
    if not stripped or " " not in stripped:
        return None
    midpoint = len(stripped) // 2
    low = max(1, midpoint - len(stripped) // 3)
    high = min(len(stripped) - 1, midpoint + len(stripped) // 3)

    best_idx: int | None = None
    best_dist = len(stripped)
    for match in _CLAUSE_BISECT_RE.finditer(stripped, low, high):
        split_at = match.end()
        if split_at >= len(stripped):
            continue
        dist = abs(split_at - midpoint)
        if dist < best_dist:
            best_dist = dist
            best_idx = split_at

    if best_idx is None:
        left_space = stripped.rfind(" ", 1, midpoint + 1)
        right_space = stripped.find(" ", midpoint)
        candidates = [idx for idx in (left_space, right_space) if 0 < idx < len(stripped) - 1]
        if not candidates:
            return None
        best_idx = min(candidates, key=lambda idx: abs(idx - midpoint))

    left = stripped[:best_idx].strip()
    right = stripped[best_idx:].strip()
    if not left or not right:
        return None
    return left, right


class GoogleChirp3Provider:
    provider_id = "google_chirp3_hd"
    model_id = "chirp3-hd"

    def __init__(
        self,
        api_key: str | None = None,
        *,
        base_url: str = GOOGLE_TTS_BASE_URL,
        timeout_seconds: float = 30.0,
        voices_cache_ttl_seconds: int | None = None,
        retry_base_delay_seconds: float = 1.0,
        max_attempts: int = 4,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        settings = get_settings()
        self._api_key = (api_key if api_key is not None else settings.google_tts_api_key).strip()
        self._base_url = base_url.rstrip("/")
        self._timeout_seconds = timeout_seconds
        self._voices_cache_ttl_seconds = (
            voices_cache_ttl_seconds
            if voices_cache_ttl_seconds is not None
            else settings.tts_voices_cache_ttl_seconds
        )
        self._retry_base_delay_seconds = retry_base_delay_seconds
        self._max_attempts = max(1, max_attempts)
        self._http_client = http_client

    def _require_api_key(self) -> str:
        if not self._api_key:
            raise TTSConfigError(
                "Озвучивание не настроено: отсутствует ключ Google Cloud Text-to-Speech."
            )
        return self._api_key

    def _headers(self) -> dict[str, str]:
        return {
            "X-Goog-Api-Key": self._require_api_key(),
            "Accept": "application/json",
        }

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, str] | None = None,
        json_body: dict[str, object] | None = None,
    ) -> httpx.Response:
        url = f"{self._base_url}{path}"
        headers = self._headers()
        last_error: Exception | None = None

        async def _send(client: httpx.AsyncClient) -> httpx.Response:
            return await client.request(
                method,
                url,
                params=params,
                headers=headers,
                json=json_body,
            )

        for attempt in range(1, self._max_attempts + 1):
            try:
                if self._http_client is not None:
                    response = await _send(self._http_client)
                else:
                    async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                        response = await _send(client)
            except httpx.TransportError as exc:
                last_error = exc
                logger.warning(
                    "Google TTS transport error on %s %s (attempt %s/%s): %s",
                    method,
                    path,
                    attempt,
                    self._max_attempts,
                    exc.__class__.__name__,
                )
                if attempt < self._max_attempts:
                    await asyncio.sleep(self._retry_base_delay_seconds * (2 ** (attempt - 1)))
                    continue
                raise TTSProviderError(
                    "Сервис озвучивания временно недоступен. Повторите попытку позже."
                ) from exc

            if response.status_code in _RETRYABLE_STATUS_CODES and attempt < self._max_attempts:
                fallback_delay = self._retry_base_delay_seconds * (2 ** (attempt - 1))
                delay = _parse_retry_after_seconds(response, fallback_delay)
                logger.warning(
                    "Google TTS returned retryable status %s on %s (attempt %s/%s, sleep=%.2fs)",
                    response.status_code,
                    path,
                    attempt,
                    self._max_attempts,
                    delay,
                )
                await asyncio.sleep(delay)
                continue

            if response.status_code >= 400:
                google_status, detail = _extract_google_error(response, self._api_key)
                logger.warning(
                    "Google TTS request failed path=%s status=%s google_status=%s detail=%s",
                    path,
                    response.status_code,
                    google_status,
                    detail,
                )
                if response.status_code in {401, 403}:
                    raise TTSProviderError(
                        f"Доступ к Google TTS отклонён (HTTP {response.status_code}). "
                        "Проверьте API-ключ и права Cloud Text-to-Speech API."
                    )
                if response.status_code == 429:
                    raise TTSProviderError(
                        "Превышен лимит запросов Google TTS (HTTP 429). "
                        "Подождите немного и повторите попытку."
                    )
                if response.status_code == 400:
                    if "too long" in detail.casefold():
                        raise _TTSSentenceTooLongError(detail)
                    if detail:
                        raise TTSProviderError(
                            f"Google TTS отклонил запрос (HTTP 400): {detail}"
                        )
                    raise TTSProviderError(
                        "Google TTS отклонил запрос (HTTP 400). Проверьте голос и текст главы."
                    )
                raise TTSProviderError(
                    f"Сервис озвучивания вернул ошибку (HTTP {response.status_code}). "
                    "Попробуйте позже."
                )

            return response

        raise TTSProviderError(
            "Сервис озвучивания временно недоступен. Повторите попытку позже."
        ) from last_error

    async def list_voices(self, language_code: str) -> list[TTSVoice]:
        now = time.monotonic()
        cached_entry = _MEMORY_VOICES_CACHE.get(language_code)
        if cached_entry is not None and cached_entry[0] > now:
            return list(cached_entry[1])

        redis_voices = _read_voices_from_redis(language_code)
        if redis_voices is not None:
            _MEMORY_VOICES_CACHE[language_code] = (
                now + self._voices_cache_ttl_seconds,
                redis_voices,
            )
            return list(redis_voices)

        response = await self._request(
            "GET",
            "/voices",
            params={"languageCode": language_code},
        )
        try:
            payload = response.json()
        except ValueError as exc:
            raise TTSProviderError(
                "Сервис озвучивания вернул некорректный список голосов."
            ) from exc

        raw_voices = payload.get("voices") if isinstance(payload, dict) else None
        if not isinstance(raw_voices, list):
            raise TTSProviderError("Сервис озвучивания вернул пустой ответ по голосам.")

        voices: list[TTSVoice] = []
        seen_ids: set[str] = set()
        for entry in raw_voices:
            if not isinstance(entry, dict):
                continue
            voice_name = str(entry.get("name") or "").strip()
            if not voice_name or "Chirp3-HD" not in voice_name or voice_name in seen_ids:
                continue
            language_codes = entry.get("languageCodes")
            if not isinstance(language_codes, list) or language_code not in language_codes:
                continue
            seen_ids.add(voice_name)
            gender_raw = entry.get("ssmlGender")
            gender = str(gender_raw).strip() if isinstance(gender_raw, str) and gender_raw else None
            voices.append(
                TTSVoice(
                    voice_id=voice_name,
                    language_code=language_code,
                    display_name=_extract_chirp3_display_name(voice_name),
                    gender=gender,
                )
            )

        voices.sort(key=lambda voice: (voice.display_name.casefold(), voice.voice_id))
        _MEMORY_VOICES_CACHE[language_code] = (
            now + self._voices_cache_ttl_seconds,
            voices,
        )
        _write_voices_to_redis(language_code, voices, self._voices_cache_ttl_seconds)
        return list(voices)

    async def synthesize_chunk(
        self,
        text: str,
        *,
        voice_id: str,
        language_code: str,
        _depth: int = 0,
    ) -> bytes:
        utf8_length = len(text.encode("utf-8"))
        if utf8_length > GOOGLE_TTS_MAX_UTF8_BYTES:
            raise TTSProviderError(
                "Фрагмент текста превышает допустимый лимит озвучивания Google TTS."
            )
        if not text.strip():
            raise TTSProviderError("Пустой фрагмент текста нельзя озвучить.")

        try:
            response = await self._request(
                "POST",
                "/text:synthesize",
                json_body={
                    "input": {"text": text},
                    "voice": {
                        "languageCode": language_code,
                        "name": voice_id,
                    },
                    "audioConfig": {
                        "audioEncoding": "LINEAR16",
                    },
                },
            )
        except _TTSSentenceTooLongError:
            if _depth >= _MAX_BISECT_DEPTH:
                raise TTSProviderError(
                    "Не удалось разбить слишком длинное предложение для озвучивания."
                ) from None
            parts = _bisect_text_for_tts(text)
            if parts is None:
                raise TTSProviderError(
                    "Не удалось разбить слишком длинное предложение для озвучивания."
                ) from None
            left_text, right_text = parts
            left_wav = await self.synthesize_chunk(
                left_text,
                voice_id=voice_id,
                language_code=language_code,
                _depth=_depth + 1,
            )
            right_wav = await self.synthesize_chunk(
                right_text,
                voice_id=voice_id,
                language_code=language_code,
                _depth=_depth + 1,
            )
            return _concat_wav_bytes(left_wav, right_wav)
        try:
            payload = response.json()
        except ValueError as exc:
            raise TTSProviderError(
                "Сервис озвучивания вернул некорректные аудиоданные."
            ) from exc

        encoded_audio = payload.get("audioContent") if isinstance(payload, dict) else None
        if not isinstance(encoded_audio, str) or not encoded_audio.strip():
            raise TTSProviderError("Сервис озвучивания не вернул аудиоконтент.")

        try:
            audio_bytes = base64.b64decode(encoded_audio)
        except ValueError as exc:
            raise TTSProviderError(
                "Не удалось декодировать аудиопоток от сервиса озвучивания."
            ) from exc

        if not audio_bytes:
            raise TTSProviderError("Сервис озвучивания вернул пустой аудиопоток.")

        return _ensure_wav_container(audio_bytes, GOOGLE_TTS_SAMPLE_RATE_HZ)
