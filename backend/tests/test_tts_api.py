from __future__ import annotations

import sys
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.storage_root import StorageRoot
from app.models.tts import TtsUsageLog
from app.services.tts import tts_service
from app.services.tts.audio_builder import generate_silence_wav
from app.services.tts.provider import TTSVoice


def _create_fake_ffmpeg_script(tmp_path: Path) -> str:
    payload = b"\x00\x00\x00\x18ftypM4A \x00\x00\x00\x00M4A 0123456789abcdef"
    if sys.platform == "win32":
        script = tmp_path / "fake_ffmpeg_api.py"
        script.write_text(
            "import sys\n"
            "from pathlib import Path\n"
            "out = Path(sys.argv[-1])\n"
            "out.parent.mkdir(parents=True, exist_ok=True)\n"
            f"out.write_bytes({payload!r})\n",
            encoding="utf-8",
        )
        bat = tmp_path / "fake_ffmpeg_api.cmd"
        bat.write_text(f'@"{sys.executable}" "{script}" %*\r\n', encoding="utf-8")
        return str(bat)
    script = tmp_path / "fake_ffmpeg_api.sh"
    script.write_text(
        f'#!/bin/sh\nfor last; do true; done\npython3 -c "import pathlib; pathlib.Path(\'$last\').write_bytes({payload!r})"\n',
        encoding="utf-8",
    )
    script.chmod(0o755)
    return str(script)


class FakeTtsProvider:
    provider_id = "google_chirp3_hd"
    model_id = "chirp3-hd"

    def __init__(self) -> None:
        self.synth_calls: list[str] = []

    async def list_voices(self, language_code: str) -> list[TTSVoice]:
        return [
            TTSVoice(
                voice_id=f"{language_code}-Chirp3-HD-Aoede",
                language_code=language_code,
                display_name="Aoede",
                gender="FEMALE",
            )
        ]

    async def synthesize_chunk(self, text: str, *, voice_id: str, language_code: str) -> bytes:
        self.synth_calls.append(text)
        return generate_silence_wav(350)


def _seed_book(db_session: Session, tmp_path: Path, text: str | None = None) -> ContentItem:
    root = StorageRoot(name="TTS Root", source_type="documents", root_path=str(tmp_path))
    db_session.add(root)
    db_session.flush()
    item = ContentItem(
        storage_root_id=root.id,
        content_type="book",
        title="Война и мир",
        language="ru",
        has_text=True,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.flush()
    body = text or "Глава 1\n\nПервый абзац романа.\n\nВторой абзац романа."
    db_session.add(
        ContentText(
            content_item_id=item.id,
            source_file_id=None,
            extraction_method="txt-plain",
            language="ru",
            full_text=body,
            char_count=len(body),
            token_estimate=10,
        )
    )
    db_session.commit()
    return item


def _enable_tts(monkeypatch, tmp_path: Path, limit: int = 950_000) -> FakeTtsProvider:
    provider = FakeTtsProvider()
    monkeypatch.setenv("KHOMELIB_TTS_ENABLED", "true")
    monkeypatch.setenv("KHOMELIB_GOOGLE_TTS_API_KEY", "test-api-key")
    monkeypatch.setenv("KHOMELIB_TTS_CACHE_DIR", str(tmp_path / "tts-cache"))
    monkeypatch.setenv("KHOMELIB_TTS_MONTHLY_CHAR_LIMIT", str(limit))
    monkeypatch.setenv("KHOMELIB_TTS_FFMPEG_COMMAND", _create_fake_ffmpeg_script(tmp_path))
    get_settings.cache_clear()
    monkeypatch.setattr(tts_service, "get_tts_provider", lambda: provider)
    return provider


def test_tts_endpoints_require_authentication(client, db_session: Session, tmp_path: Path) -> None:
    item = _seed_book(db_session, tmp_path)
    assert client.get("/api/v1/tts/config").status_code == 401
    assert client.get(f"/api/v1/content-items/{item.id}/tts/status").status_code == 401
    assert (
        client.post(f"/api/v1/content-items/{item.id}/tts/chapters/0/prepare", json={}).status_code
        == 401
    )
    assert client.get(f"/api/v1/content-items/{item.id}/tts/chapters/0/audio").status_code == 401
    assert client.get(f"/api/v1/content-items/{item.id}/tts/chapters/0/sync").status_code == 401
    assert client.put(f"/api/v1/content-items/{item.id}/tts/state", json={}).status_code == 401
    assert client.delete(f"/api/v1/content-items/{item.id}/tts").status_code == 401


def test_tts_config_when_disabled(auth_client) -> None:
    response = auth_client.get("/api/v1/tts/config")
    assert response.status_code == 200
    payload = response.json()
    assert payload["enabled"] is False
    assert payload["voices_by_language"] == {}
    assert payload["monthly_char_limit"] == 950_000


def test_tts_prepare_audio_range_sync_state_and_delete_flow(
    auth_client,
    db_session: Session,
    monkeypatch,
    tmp_path: Path,
) -> None:
    provider = _enable_tts(monkeypatch, tmp_path)
    item = _seed_book(db_session, tmp_path)

    cfg = auth_client.get("/api/v1/tts/config")
    assert cfg.status_code == 200
    assert cfg.json()["enabled"] is True
    assert cfg.json()["voices_by_language"]["ru-RU"][0]["voice_id"] == "ru-RU-Chirp3-HD-Aoede"

    status_before = auth_client.get(f"/api/v1/content-items/{item.id}/tts/status")
    assert status_before.status_code == 200
    assert status_before.json()["chapters"][0]["status"] == "pending"

    prepare_first = auth_client.post(
        f"/api/v1/content-items/{item.id}/tts/chapters/0/prepare",
        json={"voice_id": "ru-RU-Chirp3-HD-Aoede"},
    )
    assert prepare_first.status_code == 200
    first_data = prepare_first.json()
    assert first_data["cached"] is False
    assert first_data["chars_billed"] > 0
    calls_after_first = len(provider.synth_calls)
    assert calls_after_first == 3

    # Idempotent second call must return cached=True without calling provider again.
    prepare_second = auth_client.post(
        f"/api/v1/content-items/{item.id}/tts/chapters/0/prepare",
        json={"voice_id": "ru-RU-Chirp3-HD-Aoede"},
    )
    assert prepare_second.status_code == 200
    assert prepare_second.json()["cached"] is True
    assert prepare_second.json()["chars_billed"] == 0
    assert len(provider.synth_calls) == calls_after_first

    # Range request returns 206 Partial Content.
    audio_range = auth_client.get(
        f"/api/v1/content-items/{item.id}/tts/chapters/0/audio",
        headers={"Range": "bytes=0-15"},
    )
    assert audio_range.status_code == 206
    assert audio_range.headers.get("accept-ranges") == "bytes"
    assert audio_range.headers.get("content-range", "").startswith("bytes 0-15/")
    assert len(audio_range.content) == 16

    sync_resp = auth_client.get(f"/api/v1/content-items/{item.id}/tts/chapters/0/sync")
    assert sync_resp.status_code == 200
    sync_entries = sync_resp.json()["entries"]
    assert len(sync_entries) == 3
    assert sync_entries[0]["start_ms"] == 0

    state_resp = auth_client.put(
        f"/api/v1/content-items/{item.id}/tts/state",
        json={
            "voice_id": "ru-RU-Chirp3-HD-Aoede",
            "playback_rate": 1.25,
            "chapter_idx": 0,
            "position_ms": 1500,
            "paragraph_idx": 1,
        },
    )
    assert state_resp.status_code == 200
    assert state_resp.json()["position_ms"] == 1500
    assert state_resp.json()["playback_rate"] == 1.25

    delete_resp = auth_client.delete(f"/api/v1/content-items/{item.id}/tts")
    assert delete_resp.status_code == 204

    # Audio & playback state are removed, usage log is preserved for quota accuracy.
    assert (
        auth_client.get(f"/api/v1/content-items/{item.id}/tts/chapters/0/audio").status_code == 404
    )
    usage_count = db_session.scalar(select(func.count()).select_from(TtsUsageLog))
    assert usage_count == 1


def test_tts_quota_guard_blocks_and_allows_explicit_override(
    auth_client,
    db_session: Session,
    monkeypatch,
    tmp_path: Path,
) -> None:
    _enable_tts(monkeypatch, tmp_path, limit=950_000)
    item = _seed_book(db_session, tmp_path, text="Короткий тестовый текст для квоты.")

    db_session.add(
        TtsUsageLog(
            month_key=tts_service.current_month_key(),
            provider="google_chirp3_hd",
            model="chirp3-hd",
            voice_id="ru-RU-Chirp3-HD-Aoede",
            content_item_id=None,
            chapter_idx=0,
            chars_count=949_990,
            audio_seconds=100.0,
            estimated_cost_usd=0.0,
        )
    )
    db_session.commit()

    blocked = auth_client.post(
        f"/api/v1/content-items/{item.id}/tts/chapters/0/prepare",
        json={"allow_over_quota": False},
    )
    assert blocked.status_code == 409
    err = blocked.json()["error"]
    assert err["code"] == "tts_quota_exceeded"
    assert err["details"]["chars_remaining"] == 10
    assert err["details"]["chars_required"] == len("Короткий тестовый текст для квоты.")

    allowed = auth_client.post(
        f"/api/v1/content-items/{item.id}/tts/chapters/0/prepare",
        json={"allow_over_quota": True},
    )
    assert allowed.status_code == 200
    assert allowed.json()["status"] == "ready"


def test_tts_locate_endpoint_resolves_chapter_and_paragraph(
    auth_client,
    db_session: Session,
    tmp_path: Path,
) -> None:
    book_text = (
        "Глава 1\n\n"
        "Самое начало первой главы романа.\n\n"
        "Глава 2\n\n"
        "Уникальная фраза внутри второй главы книги."
    )
    item = _seed_book(db_session, tmp_path, text=book_text)

    unauth_resp = auth_client.post(
        f"/api/v1/content-items/{item.id}/tts/locate",
        json={"excerpt": "Уникальная фраза внутри второй главы"},
    )
    assert unauth_resp.status_code == 200
    data = unauth_resp.json()
    assert data["match_strategy"] == "excerpt"
    assert data["chapter_idx"] == 1
    assert data["paragraph_idx"] == 1


def test_tts_prepare_matches_language_code_to_selected_voice_locale(
    auth_client,
    db_session: Session,
    monkeypatch,
    tmp_path: Path,
) -> None:
    seen_locales: list[str] = []

    class LocaleCapturingProvider(FakeTtsProvider):
        async def synthesize_chunk(self, text: str, *, voice_id: str, language_code: str) -> bytes:
            seen_locales.append(language_code)
            return await super().synthesize_chunk(text, voice_id=voice_id, language_code=language_code)

    provider = LocaleCapturingProvider()
    monkeypatch.setenv("KHOMELIB_TTS_ENABLED", "true")
    monkeypatch.setenv("KHOMELIB_GOOGLE_TTS_API_KEY", "test-api-key")
    monkeypatch.setenv("KHOMELIB_TTS_CACHE_DIR", str(tmp_path / "tts-cache"))
    monkeypatch.setenv("KHOMELIB_TTS_FFMPEG_COMMAND", _create_fake_ffmpeg_script(tmp_path))
    get_settings.cache_clear()
    monkeypatch.setattr(tts_service, "get_tts_provider", lambda: provider)

    item = _seed_book(db_session, tmp_path, text="Короткий текст для проверки локали.")
    resp = auth_client.post(
        f"/api/v1/content-items/{item.id}/tts/chapters/0/prepare",
        json={"voice_id": "en-US-Chirp3-HD-Aoede"},
    )
    assert resp.status_code == 200
    assert seen_locales and all(loc == "en-US" for loc in seen_locales)
