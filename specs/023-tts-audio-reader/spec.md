# Feature Specification: TTS Audio Reader (Chirp 3 HD + Local NAS Cache)

**Feature Branch**: `[023-tts-audio-reader]`  
**Created**: 2026-12  
**Status**: Draft  
**Alignment**: Supports `specs/022-conversational-core` (Reader as a first-class supporting surface) and `specs/013-reader-continuity` / `specs/021-reader-redesign-refactor`.

## Context & Validated Decisions

- **Environment:** Single-user/family local NAS-backed library running on a CPU-only Linux host (`192.168.1.112`, no GPU, ~1 TB free disk).
- **Primary scenario:** Listening to whole books (Russian primary, plus English, Spanish, and German), including background playback on mobile (iOS/Android PWA) with seamless handoff between reading and listening.
- **Validated provider v1:** **Google Cloud Text-to-Speech (`Chirp 3: HD`)** via `https://texttospeech.googleapis.com/v1/text:synthesize`.
  - Already enabled on the `Pasparto` GCP project with active billing (Israel region — no payment/region restrictions).
  - **1,000,000 characters/month permanent free tier** (~2 full books/month at `$0`); post-quota `$30 / 1M chars` (~`$15` per 500k-char book).
  - *Cost guardrail note:* Do **not** default to `Gemini 3.1 Flash TTS (Preview)` — it has no free tier and bills by audio tokens (`$20 / 1M` audio tokens ≈ `~$18`/book). Subjective listening on Russian prose confirmed no meaningful quality gap over `Chirp 3: HD` for long-form reading.
- **Verified API behavior:**
  - Authenticate exclusively with the `X-Goog-Api-Key` HTTP header (never `?key=` query string, so keys never leak into Caddy/`httpx` logs).
  - Restricted API key `aristotle-tts` (scoped strictly to Cloud Text-to-Speech API) is stored in `d:\khomeLib\.env` as `GOOGLE_TTS_API_KEY`.
  - **Dynamic voice discovery is required:** `GET https://texttospeech.googleapis.com/v1/voices?languageCode={lang}` filtered to `*Chirp3-HD*` and cached in Redis/memory. Do not hardcode voice names — not all Chirp 3 voices exist on every locale in `v1` (verified: `ru-RU-Chirp3-HD-Achird` returns HTTP 400 in `v1`, while valid `ru-RU-Chirp3-HD-*` voices returned by `/v1/voices` synthesize successfully).
- **v2 extension points (out of v1 scope):**
  - Secondary provider `Azure AI Speech` (F0 tier: 500k free chars/month; Standard Neural overflow `$15 / 1M` chars — ~`$7.50`/book).
  - Background whole-book offline synthesis queue.
  - One-click `.m4b` audiobook export with chapters (`ffmpeg -c copy`).

## Architecture Grounded in `khomeLib`

### Source Text & Language
- Reuse `backend/app/services/reader.py` and `personal_content.ensure_personal_copy(...)` / `read_personal_copy_text(...)` on `ContentItem`.
- **Invariant:** Never write generated audio or temp files to `/library` (mounted read-only).

### Storage Layout (1 TB Local Server Disk)
- Reuse the shared writable volume `runtime-data:/data` already mounted in both `backend` and `worker` (`setup/docker-compose.yml`).
- Add `KHOMELIB_TTS_CACHE_DIR=/data/runtime/tts` and ensure `mkdir -p /data/runtime/tts` in `backend/Dockerfile` and `setup/docker-compose.yml`.
- Eternal cache (no aggressive LRU eviction needed on 1 TB):
  ```text
  /data/runtime/tts/
    {content_item_id}/
      {provider}_{voice_id}/
        manifest.json          # language, ready chapters, durations, total chars
        ch_0001.m4a            # continuous chapter audio (AAC 64 kbps mono, faststart)
        ch_0001.sync.json      # [{ "paragraph_idx": 0, "start_ms": 0, "end_ms": 4820 }, ...]
        .tmp/                  # crash-safe per-chunk WAVs for resumable synthesis
  ```
- **Why per-chapter `.m4a` instead of per-paragraph clips:**
  - Single continuous `.m4a` (`AAC 64 kbps mono`, `-movflags +faststart`) prevents iOS Safari/Android background playback drops between tracks and supports instant HTTP `Range` (`206 Partial Content`) seeking.
  - Storage footprint: ~28 MB/hour (~280–300 MB per 10-hour book → ~3,000+ books on 1 TB).

### Runtime / Container Dependency
- Add `ffmpeg` (`apt-get install -y --no-install-recommends ffmpeg`) to the runtime stage of `backend/Dockerfile` (keep pinned base `python:3.13-slim`; no `:latest` tags).

### Backend Pipeline (`backend/app/services/tts/`)
Follow the layered architecture (`API -> Services -> Models -> Utils`):
- `provider.py` — `TTSProvider` protocol (`list_voices(lang)`, `synthesize_chunk(text, voice_id, lang) -> bytes`) + `GoogleChirp3Provider`:
  - `httpx.AsyncClient`, `X-Goog-Api-Key` header.
  - Retries with exponential backoff on `429`/`503`.
  - Fail-soft `502`/`503` JSON responses with clear Russian user-facing error messages on upstream failure or missing key.
  - Cached voice discovery from `GET /v1/voices?languageCode=...` filtered to `*Chirp3-HD*` (TTL: `KHOMELIB_TTS_VOICES_CACHE_TTL_SECONDS=86400`).
- `preprocessor.py` — clean book text for speech:
  - Strip running headers, page numbers, footnote markers (`[12]`), raw URLs, and noisy formatting symbols.
  - Split chapter text into `(paragraph_idx, chunks[])` respecting Google's 5,000 UTF-8 byte limit per request: enforce **`len(chunk.encode("utf-8")) <= 4500`** (~1,800–2,000 Cyrillic characters).
- `audio_builder.py` — chapter assembly:
  - Parallel chunk synthesis bounded by `asyncio.Semaphore(4)`.
  - Request `LINEAR16` (WAV 24 kHz); compute exact chunk duration directly from WAV headers (no extra `ffprobe` calls).
  - Persist each chunk to `.tmp/{sha256(voice_id + text)}.wav` so retries after transient errors resume without re-billing already synthesized chunks.
  - Insert natural silence pauses in `ffmpeg` concat (0 chars billed): ~`350 ms` between paragraphs, ~`900 ms` after chapter headings.
  - Transcode to `.m4a` (`-c:a aac -b:a 64k -ac 1 -movflags +faststart`) via `asyncio.create_subprocess_exec`, atomically rename into place, emit `ch_XXXX.sync.json`, and remove `.tmp/`.
- `tts_service.py` — orchestration & guardrails:
  - Redis/per-chapter lock to prevent duplicate concurrent synthesis of the same chapter.
  - Optional Dramatiq background task in `backend/app/worker.py` for non-blocking chapter preparation/prefetch.
  - Monthly free-tier quota guard (`KHOMELIB_TTS_MONTHLY_CHAR_LIMIT=950000`, `allow_over_quota=false` default).
  - Fail-soft telemetry reporting to Pasparto via `backend/app/services/llm_usage_reporter.py` (`POST {KHOMELIB_PASPARTO_BASE_URL}/api/v1/ai-usage/ingest`, `app_name="aristotle"`, `feature="tts_chapter_synthesis"`).

### Database Models (Alembic Migration, PostgreSQL 18)
- **`tts_usage_log`**: `id`, `month_key` (`YYYY-MM`), `provider`, `model`, `voice_id`, `content_item_id`, `chapter_idx`, `chars_count`, `audio_seconds`, `estimated_cost_usd`, `created_at` — authoritative source for monthly quota enforcement and reporting.
- **`tts_playback_state`**: `user_id` + `content_item_id` (unique), `provider`, `voice_id`, `playback_rate`, `chapter_idx`, `position_ms`, `paragraph_idx`, `updated_at` — persists listening progress and voice/speed preferences.

### REST API (`backend/app/api/routes/tts.py`, registered in `backend/app/api/router.py`)
- `GET /api/v1/tts/config` — `enabled` flag, dynamically discovered & cached `Chirp3-HD` voices by language (`ru-RU`, `en-US`, `es-ES`, `de-DE`), current month characters used vs `monthly_char_limit`.
- `GET /api/v1/content-items/{item_id}/tts/status` — ready/processing/pending chapters, selected voice, saved playback state.
- `POST /api/v1/content-items/{item_id}/tts/chapters/{chapter_idx}/prepare` — idempotent chapter preparation (`allow_over_quota: bool = false`). Returns immediately if cached; returns `402`/`409` with exact `chars_required` and `chars_remaining` if crossing the monthly limit without explicit confirmation.
- `GET /api/v1/content-items/{item_id}/tts/chapters/{chapter_idx}/audio` — `FileResponse` with HTTP `Range` support.
- `GET /api/v1/content-items/{item_id}/tts/chapters/{chapter_idx}/sync` — returns `ch_XXXX.sync.json`.
- `PUT /api/v1/content-items/{item_id}/tts/state` — persists `chapter_idx`, `position_ms`, `paragraph_idx`, `voice_id`, `playback_rate`.
- `DELETE /api/v1/content-items/{item_id}/tts` — deletes cached TTS audio for the content item.

### Configuration (`backend/app/core/config.py`, `.env`, `setup/.env`)
- `KHOMELIB_TTS_ENABLED: bool = False` (default off until key is configured)
- `KHOMELIB_GOOGLE_TTS_API_KEY: str = ""` (accept alias/fallback `GOOGLE_TTS_API_KEY` for compatibility with the existing key in `d:\khomeLib\.env`)
- `KHOMELIB_TTS_CACHE_DIR: str = "/data/runtime/tts"`
- `KHOMELIB_TTS_MONTHLY_CHAR_LIMIT: int = 950_000`
- `KHOMELIB_TTS_VOICES_CACHE_TTL_SECONDS: int = 86_400`

*(Never commit real keys or print `.env` values. Ensure UTF-8 without BOM when editing `.env` files.)*

## Frontend UX (`frontend/`, Next.js 16 + React 19 + Shadcn UI)

- **Entry points:** "Слушать" button in the reader toolbar + paragraph context action "Слушать с этого места".
- **Sticky mini-player:** Play/Pause, `−15s / +15s`, playback speed (`0.75x–2.0x`), chapter scrubber, voice selector grouped by detected book language, and compact monthly quota indicator (e.g., `180k / 950k симв.`).
- **Over-quota confirmation dialog:** When `prepare` returns `402`/`409`, display estimated chars and approximate cost in Russian before retrying with `allow_over_quota: true`.
- **Text ↔ audio sync:** Binary search over `sync.json` to highlight the active paragraph while playing; debounced state save (~10s + on pause/seek).
- **Auto-prefetch:** At **50%** playback of chapter `N`, silently trigger `POST .../chapters/{N+1}/prepare`.
- **Mobile background playback:** Configure `navigator.mediaSession` (book title, author, chapter label, cover, play/pause/±15s controls on lock screen and headphones).

## Phased Implementation Plan

1. **Iteration 1 — Backend Core & Storage:**
   - Add `ffmpeg` to `backend/Dockerfile`, create `/data/runtime/tts` dir, add config settings (with `GOOGLE_TTS_API_KEY` alias).
   - Add Alembic migration for `tts_usage_log` and `tts_playback_state`.
   - Implement `provider.py`, `preprocessor.py`, `audio_builder.py`, `tts_service.py`, and `backend/app/api/routes/tts.py`.
   - Add unit/integration tests with mocked `GoogleChirp3Provider` and real `ffmpeg` assembly + `.tmp/` resume verification.
2. **Iteration 2 — Reader Mini-Player & Sync:**
   - Build sticky mini-player, voice picker, quota badge, over-quota confirmation dialog, `sync.json` paragraph highlight, auto-prefetch `N+1`, and `navigator.mediaSession`.
3. **Iteration 3 — Telemetry & Device Verification:**
   - Wire fail-soft Pasparto usage ingest reporting and cache deletion UI.
   - Verify end-to-end on a real book with iOS/Android lock-screen background playback.

## Verification Criteria

- `task quality` passes (`backend:lint`, `backend:test`, `frontend:typecheck`, `frontend:lint`, `frontend:test`).
- Unit tests verify UTF-8 byte chunking (`<= 4500` bytes on Cyrillic text), crash-safe `.tmp/` resume (no duplicate provider calls), dynamic `/v1/voices` caching, quota blocking at `950000`, and `X-Goog-Api-Key` header usage (no key in URLs/logs).
- Integration test runs real `ffmpeg` concat on synthetic WAV chunks producing playable `.m4a` + valid `sync.json` with monotonic timestamps.
- Audio endpoint serves `206 Partial Content` on `Range` requests.
- Manual smoke test on phone confirms lock-screen Media Session controls and continuous playback across screen lock.
