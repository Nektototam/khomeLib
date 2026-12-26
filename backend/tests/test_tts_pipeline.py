from __future__ import annotations

import asyncio
import base64
import json
import shutil
import sys
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from sqlalchemy.orm import Session

from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.storage_root import StorageRoot
from app.services import auth as auth_service
from app.services.llm_usage_reporter import LLMUsageEvent
from app.services.tts import tts_service
from app.services.tts.audio_builder import (
    HEADING_PAUSE_MS,
    PARAGRAPH_PAUSE_MS,
    generate_silence_wav,
    get_wav_duration_ms,
    synthesize_and_build_chapter,
)
from app.services.tts.preprocessor import PreparedParagraph
from app.services.tts.provider import (
    GoogleChirp3Provider,
    TTSProviderError,
    TTSVoice,
    clear_voices_cache,
)


def _create_fake_ffmpeg_script(tmp_path: Path) -> str:
    """Create a tiny cross-platform Python executable stub simulating ffmpeg concat output."""
    if sys.platform == "win32":
        script = tmp_path / "fake_ffmpeg.py"
        script.write_text(
            "import sys\n"
            "from pathlib import Path\n"
            "out = Path(sys.argv[-1])\n"
            "out.parent.mkdir(parents=True, exist_ok=True)\n"
            "out.write_bytes(b'\\x00\\x00\\x00\\x18ftypM4A \\x00\\x00\\x00\\x00M4A ')\n",
            encoding="utf-8",
        )
        bat = tmp_path / "fake_ffmpeg.cmd"
        bat.write_text(f'@"{sys.executable}" "{script}" %*\r\n', encoding="utf-8")
        return str(bat)
    script = tmp_path / "fake_ffmpeg.sh"
    script.write_text(
        "#!/bin/sh\n"
        'for last; do true; done\n'
        'printf "\\000\\000\\000\\030ftypM4A \\000\\000\\000\\000M4A " > "$last"\n',
        encoding="utf-8",
    )
    script.chmod(0o755)
    return str(script)


def test_google_chirp3_provider_uses_header_auth_filters_and_caches_voices(monkeypatch) -> None:
    clear_voices_cache()
    monkeypatch.setattr(
        "app.services.tts.provider._read_voices_from_redis",
        lambda _lang: None,
    )
    monkeypatch.setattr(
        "app.services.tts.provider._write_voices_to_redis",
        lambda _lang, _voices, _ttl: None,
    )

    seen_requests: list[httpx.Request] = []
    api_key = "super-secret-tts-key"
    sample_wav = generate_silence_wav(250)

    def handler(request: httpx.Request) -> httpx.Response:
        seen_requests.append(request)
        assert api_key not in str(request.url)
        assert request.headers.get("x-goog-api-key") == api_key

        if request.url.path.endswith("/voices"):
            return httpx.Response(
                200,
                json={
                    "voices": [
                        {
                            "name": "ru-RU-Standard-A",
                            "languageCodes": ["ru-RU"],
                            "ssmlGender": "FEMALE",
                        },
                        {
                            "name": "ru-RU-Chirp3-HD-Kore",
                            "languageCodes": ["ru-RU"],
                            "ssmlGender": "FEMALE",
                        },
                        {
                            "name": "ru-RU-Chirp3-HD-Aoede",
                            "languageCodes": ["ru-RU"],
                            "ssmlGender": "FEMALE",
                        },
                        {
                            "name": "en-US-Chirp3-HD-Puck",
                            "languageCodes": ["en-US"],
                            "ssmlGender": "MALE",
                        },
                    ]
                },
            )

        if request.url.path.endswith("/text:synthesize"):
            body = json.loads(request.content.decode("utf-8"))
            assert body["audioConfig"]["audioEncoding"] == "LINEAR16"
            assert body["voice"]["languageCode"] == "ru-RU"
            return httpx.Response(
                200,
                json={"audioContent": base64.b64encode(sample_wav).decode("ascii")},
            )

        return httpx.Response(404)

    async def _run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
            provider = GoogleChirp3Provider(
                api_key=api_key,
                retry_base_delay_seconds=0.0,
                http_client=http_client,
            )
            voices_first = await provider.list_voices("ru-RU")
            voices_second = await provider.list_voices("ru-RU")
            assert [v.voice_id for v in voices_first] == [
                "ru-RU-Chirp3-HD-Aoede",
                "ru-RU-Chirp3-HD-Kore",
            ]
            assert voices_second == voices_first

            wav = await provider.synthesize_chunk(
                "Привет!",
                voice_id="ru-RU-Chirp3-HD-Aoede",
                language_code="ru-RU",
            )
            assert get_wav_duration_ms(wav) == 250

    asyncio.run(_run())
    voice_calls = [req for req in seen_requests if req.url.path.endswith("/voices")]
    assert len(voice_calls) == 1


def test_google_chirp3_provider_retries_on_429_and_503() -> None:
    attempts = 0
    sample_wav = generate_silence_wav(120)

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return httpx.Response(429, json={"error": {"message": "rate limited"}})
        if attempts == 2:
            return httpx.Response(503, json={"error": {"message": "unavailable"}})
        return httpx.Response(
            200,
            json={"audioContent": base64.b64encode(sample_wav).decode("ascii")},
        )

    async def _run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
            provider = GoogleChirp3Provider(
                api_key="test-key",
                retry_base_delay_seconds=0.0,
                max_attempts=3,
                http_client=http_client,
            )
            wav = await provider.synthesize_chunk(
                "Проверка повторов",
                voice_id="ru-RU-Chirp3-HD-Aoede",
                language_code="ru-RU",
            )
            assert get_wav_duration_ms(wav) == 120

    asyncio.run(_run())
    assert attempts == 3


def test_synthesize_and_build_chapter_resumes_from_tmp_without_rebilling(tmp_path: Path) -> None:
    calls: list[str] = []
    should_fail_second = True

    class FlakyFakeProvider:
        provider_id = "google_chirp3_hd"
        model_id = "chirp3-hd"

        async def list_voices(self, language_code: str) -> list[TTSVoice]:
            return [TTSVoice("ru-RU-Chirp3-HD-Aoede", language_code, "Aoede", "FEMALE")]

        async def synthesize_chunk(
            self,
            text: str,
            *,
            voice_id: str,
            language_code: str,
        ) -> bytes:
            calls.append(text)
            if should_fail_second and text == "Второй абзац":
                raise TTSProviderError("transient failure")
            return generate_silence_wav(400)

    paragraphs = [
        PreparedParagraph(paragraph_idx=0, is_heading=True, chunks=["Глава 1"]),
        PreparedParagraph(paragraph_idx=1, is_heading=False, chunks=["Второй абзац"]),
        PreparedParagraph(paragraph_idx=2, is_heading=False, chunks=["Третий абзац"]),
    ]
    fake_ffmpeg = _create_fake_ffmpeg_script(tmp_path)
    item_id = uuid4()
    provider = FlakyFakeProvider()

    async def _run() -> None:
        nonlocal should_fail_second
        with pytest.raises(TTSProviderError):
            await synthesize_and_build_chapter(
                provider=provider,
                cache_root=tmp_path / "cache",
                content_item_id=item_id,
                chapter_idx=0,
                voice_id="ru-RU-Chirp3-HD-Aoede",
                language_code="ru-RU",
                prepared_paragraphs=paragraphs,
                ffmpeg_command=fake_ffmpeg,
                max_concurrency=1,
            )

        assert calls.count("Глава 1") == 1
        should_fail_second = False

        built = await synthesize_and_build_chapter(
            provider=provider,
            cache_root=tmp_path / "cache",
            content_item_id=item_id,
            chapter_idx=0,
            voice_id="ru-RU-Chirp3-HD-Aoede",
            language_code="ru-RU",
            prepared_paragraphs=paragraphs,
            ffmpeg_command=fake_ffmpeg,
            max_concurrency=1,
        )

        # First chunk and third chunk from attempt 1 must be reused, never re-billed.
        assert calls.count("Глава 1") == 1
        assert calls.count("Третий абзац") == 1
        assert calls.count("Второй абзац") == 2
        assert built.cached_chunks_reused == 2
        assert built.newly_billed_chars == len("Второй абзац")

        assert built.audio_path.is_file()
        assert built.sync_path.is_file()
        # Monotonic timestamps with 900ms pause after heading and 350ms after body paragraph.
        entries = json.loads(built.sync_path.read_text(encoding="utf-8"))
        assert len(entries) == 3
        assert entries[0] == {"paragraph_idx": 0, "start_ms": 0, "end_ms": 400}
        assert entries[1] == {
            "paragraph_idx": 1,
            "start_ms": 400 + HEADING_PAUSE_MS,
            "end_ms": 400 + HEADING_PAUSE_MS + 400,
        }
        assert entries[2] == {
            "paragraph_idx": 2,
            "start_ms": entries[1]["end_ms"] + PARAGRAPH_PAUSE_MS,
            "end_ms": entries[1]["end_ms"] + PARAGRAPH_PAUSE_MS + 400,
        }
        tmp_dir = built.audio_path.parent / ".tmp"
        assert not tmp_dir.exists()

    asyncio.run(_run())


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed on host")
def test_real_ffmpeg_concat_produces_playable_m4a_and_sync(tmp_path: Path) -> None:
    class SyntheticProvider:
        provider_id = "google_chirp3_hd"
        model_id = "chirp3-hd"

        async def list_voices(self, language_code: str) -> list[TTSVoice]:
            return [TTSVoice("ru-RU-Chirp3-HD-Aoede", language_code, "Aoede", "FEMALE")]

        async def synthesize_chunk(self, text: str, *, voice_id: str, language_code: str) -> bytes:
            return generate_silence_wav(300)

    paragraphs = [
        PreparedParagraph(paragraph_idx=0, is_heading=True, chunks=["Заголовок"]),
        PreparedParagraph(paragraph_idx=1, is_heading=False, chunks=["Текст абзаца."]),
    ]
    built = asyncio.run(
        synthesize_and_build_chapter(
            provider=SyntheticProvider(),
            cache_root=tmp_path / "cache",
            content_item_id=uuid4(),
            chapter_idx=0,
            voice_id="ru-RU-Chirp3-HD-Aoede",
            language_code="ru-RU",
            prepared_paragraphs=paragraphs,
        )
    )
    data = built.audio_path.read_bytes()
    assert b"ftyp" in data[:64]
    assert b"moov" in data
    assert built.duration_ms == 300 + HEADING_PAUSE_MS + 300


def test_prepare_chapter_reports_ok_and_error_to_pasparto(
    db_session: Session,
    monkeypatch,
    tmp_path: Path,
) -> None:
    reported: list[LLMUsageEvent] = []

    async def fake_report(event: LLMUsageEvent) -> bool:
        reported.append(event)
        return True

    monkeypatch.setattr(tts_service, "report_llm_usage", fake_report)
    monkeypatch.setenv("KHOMELIB_TTS_ENABLED", "true")
    monkeypatch.setenv("KHOMELIB_GOOGLE_TTS_API_KEY", "test-key")
    monkeypatch.setenv("KHOMELIB_TTS_CACHE_DIR", str(tmp_path / "tts-cache"))
    monkeypatch.setenv("KHOMELIB_TTS_FFMPEG_COMMAND", _create_fake_ffmpeg_script(tmp_path))
    from app.core.config import get_settings

    get_settings.cache_clear()

    user, _ = auth_service.register_user(db_session, "telemetry-user", "password123")
    root = StorageRoot(name="Root", source_type="documents", root_path=str(tmp_path))
    db_session.add(root)
    db_session.flush()
    item = ContentItem(
        storage_root_id=root.id,
        content_type="book",
        title="Книга для телеметрии",
        language="ru",
        has_text=True,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.flush()
    db_session.add(
        ContentText(
            content_item_id=item.id,
            source_file_id=None,
            extraction_method="txt-plain",
            language="ru",
            full_text="Первый абзац для озвучки.",
            char_count=25,
            token_estimate=4,
        )
    )
    db_session.commit()

    class GoodProvider:
        provider_id = "google_chirp3_hd"
        model_id = "chirp3-hd"

        async def list_voices(self, language_code: str) -> list[TTSVoice]:
            return [TTSVoice("ru-RU-Chirp3-HD-Aoede", language_code, "Aoede", "FEMALE")]

        async def synthesize_chunk(self, text: str, *, voice_id: str, language_code: str) -> bytes:
            return generate_silence_wav(200)

    class FailingProvider(GoodProvider):
        async def synthesize_chunk(self, text: str, *, voice_id: str, language_code: str) -> bytes:
            raise TTSProviderError("upstream down")

    asyncio.run(
        tts_service.prepare_chapter(
            db_session,
            user=user,
            content_item=item,
            chapter_idx=0,
            provider=GoodProvider(),
        )
    )
    assert len(reported) == 1
    assert reported[0].app_name == "aristotle"
    assert reported[0].feature == "tts_chapter_synthesis"
    assert reported[0].status == "ok"
    assert reported[0].input_tokens == len("Первый абзац для озвучки.")

    # Second item to trigger failure telemetry
    item2 = ContentItem(
        storage_root_id=root.id,
        content_type="book",
        title="Книга с ошибкой",
        language="ru",
        has_text=True,
        ingest_status="indexed",
    )
    db_session.add(item2)
    db_session.flush()
    db_session.add(
        ContentText(
            content_item_id=item2.id,
            source_file_id=None,
            extraction_method="txt-plain",
            language="ru",
            full_text="Текст для ошибки.",
            char_count=17,
            token_estimate=3,
        )
    )
    db_session.commit()

    with pytest.raises(TTSProviderError):
        asyncio.run(
            tts_service.prepare_chapter(
                db_session,
                user=user,
                content_item=item2,
                chapter_idx=0,
                provider=FailingProvider(),
            )
        )

    assert len(reported) == 2
    assert reported[1].status == "error"
    assert reported[1].input_tokens == 0


def test_ffmpeg_concat_command_uses_nostdin_mp4_and_matching_silence_params(
    tmp_path: Path,
) -> None:
    captured_args: list[str] = []
    if sys.platform == "win32":
        args_file = tmp_path / "args.json"
        script = tmp_path / "capture_ffmpeg.py"
        script.write_text(
            "import json, sys\n"
            "from pathlib import Path\n"
            f"Path({str(args_file)!r}).write_text(json.dumps(sys.argv[1:]), encoding='utf-8')\n"
            "out = Path(sys.argv[-1])\n"
            "out.write_bytes(b'\\x00\\x00\\x00\\x18ftypM4A ')\n",
            encoding="utf-8",
        )
        bat = tmp_path / "capture_ffmpeg.cmd"
        bat.write_text(f'@"{sys.executable}" "{script}" %*\r\n', encoding="utf-8")
        ffmpeg_cmd = str(bat)
    else:
        args_file = tmp_path / "args.json"
        script = tmp_path / "capture_ffmpeg.sh"
        script.write_text(
            "#!/bin/sh\n"
            f'python3 -c "import json, sys; open({str(args_file)!r}, \'w\').write(json.dumps(sys.argv[1:]))" "$@"\n'
            'for last; do true; done\n'
            'printf "\\000\\000\\000\\030ftypM4A " > "$last"\n',
            encoding="utf-8",
        )
        script.chmod(0o755)
        ffmpeg_cmd = str(script)

    class CustomRateProvider:
        provider_id = "google_chirp3_hd"
        model_id = "chirp3-hd"

        async def list_voices(self, language_code: str) -> list[TTSVoice]:
            return [TTSVoice("ru-RU-Chirp3-HD-Aoede", language_code, "Aoede", "FEMALE")]

        async def synthesize_chunk(self, text: str, *, voice_id: str, language_code: str) -> bytes:
            # Non-default 22050 Hz WAV; silence files must match this exact rate.
            return generate_silence_wav(200, sample_rate=22050)

    paragraphs = [
        PreparedParagraph(paragraph_idx=0, is_heading=True, chunks=["Заголовок"]),
        PreparedParagraph(paragraph_idx=1, is_heading=False, chunks=["Абзац."]),
    ]
    built = asyncio.run(
        synthesize_and_build_chapter(
            provider=CustomRateProvider(),
            cache_root=tmp_path / "cache",
            content_item_id=uuid4(),
            chapter_idx=0,
            voice_id="ru-RU-Chirp3-HD-Aoede",
            language_code="ru-RU",
            prepared_paragraphs=paragraphs,
            ffmpeg_command=ffmpeg_cmd,
        )
    )
    captured_args = json.loads(args_file.read_text(encoding="utf-8"))
    assert "-nostdin" in captured_args
    assert "-f" in captured_args
    mp4_idx = captured_args.index("mp4")
    assert captured_args[mp4_idx - 1] == "-f"
    output_arg = captured_args[-1]
    assert output_arg.endswith(".m4a")
    assert not output_arg.endswith(".part")
    assert built.audio_path.name == "ch_0001.m4a"


def test_google_chirp3_provider_bisects_overlong_sentence_and_concats_wav() -> None:
    calls: list[str] = []
    half_wav = generate_silence_wav(150)

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        text = body["input"]["text"]
        assert "sampleRateHertz" not in body["audioConfig"]
        calls.append(text)
        if len(calls) == 1:
            return httpx.Response(
                400,
                json={
                    "error": {
                        "code": 400,
                        "status": "INVALID_ARGUMENT",
                        "message": "This request contains sentences that are too long.",
                    }
                },
            )
        return httpx.Response(
            200,
            json={"audioContent": base64.b64encode(half_wav).decode("ascii")},
        )

    async def _run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
            provider = GoogleChirp3Provider(
                api_key="test-key",
                retry_base_delay_seconds=0.0,
                http_client=http_client,
            )
            wav = await provider.synthesize_chunk(
                "Первая длинная часть предложения, вторая длинная часть предложения.",
                voice_id="ru-RU-Chirp3-HD-Aoede",
                language_code="ru-RU",
            )
            assert get_wav_duration_ms(wav) == 300

    asyncio.run(_run())
    assert len(calls) == 3


def test_google_chirp3_provider_surfaces_actionable_403_and_429_without_key_leak() -> None:
    secret_key = "AIzaSecretLeakCheck123"

    def handler_403(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            403,
            json={
                "error": {
                    "code": 403,
                    "status": "PERMISSION_DENIED",
                    "message": f"API key {secret_key} blocked",
                }
            },
        )

    def handler_429(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            429,
            headers={"Retry-After": "0"},
            json={"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "message": "quota"}},
        )

    async def _run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler_403)) as client_403:
            p403 = GoogleChirp3Provider(
                api_key=secret_key,
                retry_base_delay_seconds=0.0,
                http_client=client_403,
            )
            with pytest.raises(TTSProviderError) as exc_403:
                await p403.synthesize_chunk(
                    "Тест",
                    voice_id="ru-RU-Chirp3-HD-Aoede",
                    language_code="ru-RU",
                )
            assert "403" in str(exc_403.value)
            assert secret_key not in str(exc_403.value)

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler_429)) as client_429:
            p429 = GoogleChirp3Provider(
                api_key=secret_key,
                retry_base_delay_seconds=0.0,
                max_attempts=2,
                http_client=client_429,
            )
            with pytest.raises(TTSProviderError) as exc_429:
                await p429.synthesize_chunk(
                    "Тест",
                    voice_id="ru-RU-Chirp3-HD-Aoede",
                    language_code="ru-RU",
                )
            assert "429" in str(exc_429.value)

    asyncio.run(_run())


def test_settings_falls_back_to_google_tts_api_key_when_prefixed_key_empty(monkeypatch) -> None:
    from app.core.config import get_settings

    monkeypatch.setenv("KHOMELIB_TTS_ENABLED", "true")
    monkeypatch.setenv("KHOMELIB_GOOGLE_TTS_API_KEY", "")
    monkeypatch.setenv("GOOGLE_TTS_API_KEY", "fallback-tts-key")
    get_settings.cache_clear()
    settings = get_settings()
    assert settings.google_tts_api_key == "fallback-tts-key"
    assert settings.is_tts_configured is True

