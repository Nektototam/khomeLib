from __future__ import annotations

import asyncio
import base64
import io
import json
import logging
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
        retry_base_delay_seconds: float = 0.5,
        max_attempts: int = 3,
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
                logger.warning(
                    "Google TTS returned retryable status %s on %s (attempt %s/%s)",
                    response.status_code,
                    path,
                    attempt,
                    self._max_attempts,
                )
                await asyncio.sleep(self._retry_base_delay_seconds * (2 ** (attempt - 1)))
                continue

            if response.status_code >= 400:
                logger.warning(
                    "Google TTS request failed path=%s status=%s",
                    path,
                    response.status_code,
                )
                raise TTSProviderError(
                    "Не удалось выполнить запрос к сервису озвучивания. Попробуйте позже."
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
    ) -> bytes:
        utf8_length = len(text.encode("utf-8"))
        if utf8_length > GOOGLE_TTS_MAX_UTF8_BYTES:
            raise TTSProviderError(
                "Фрагмент текста превышает допустимый лимит озвучивания Google TTS."
            )
        if not text.strip():
            raise TTSProviderError("Пустой фрагмент текста нельзя озвучить.")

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
                    "sampleRateHertz": GOOGLE_TTS_SAMPLE_RATE_HZ,
                },
            },
        )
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
