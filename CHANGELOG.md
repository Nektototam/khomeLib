# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.6.0] - 2026-12-30

### Added
- **Pasparto SSO Identity Hub integration** (`app_name = "aristotle"`):
  - Backend: `POST /api/v1/auth/sso/exchange` (`backend/app/services/sso_service.py`) exchanging one-time codes with Pasparto via `X-API-Key` (reusing `KHOMELIB_PASPARTO_BASE_URL` and `KHOMELIB_PASPARTO_API_KEY`), reusing the matching username, `KHOMELIB_PASPARTO_SSO_DEFAULT_USERNAME`, or sole active admin account (preserving reading progress/notes), or auto-provisioning SSO-only accounts (`password_hash="!"`), and issuing standard DB-backed `HttpOnly` `khomelib_session` cookies. Fail-soft status mapping (`503`/`401`/`502`).
  - Hardened `verify_password` in `backend/app/services/auth.py` to catch `UnknownHashError`/`ValueError` so SSO-only accounts fail password login with `401` instead of `500`.
  - Config & health: `KHOMELIB_PASPARTO_WEB_URL`, `KHOMELIB_PASPARTO_SSO_TIMEOUT_SECONDS` (`10.0`), and `KHOMELIB_PASPARTO_SSO_DEFAULT_USERNAME`; exposed `sso_enabled` and `pasparto_web_url` on `/api/v1/health/live` and `/api/v1/health/ready`.
  - Frontend: allowed `auth/sso/exchange` in internal auth proxy, added «Войти через Pasparto» button on `/login` (`LoginForm` with CSRF `state` and `return_to`), and added `/auth/sso` callback page (`SsoCallback`) supporting SP-initiated and IdP-initiated (`/sso/launch`) flows with React StrictMode double-invoke guard while preserving local login and OPDS Basic Auth.
  - Tests: `backend/tests/test_sso_api.py`, `frontend/tests/unit/sso-flow.spec.tsx`, and extended `frontend/tests/unit/auth-proxy-route.spec.ts`.

## [1.5.1] - 2026-12-28

### Fixed
- Replaced silent annotation/template fallbacks on LLM provider errors in `/api/v1/ai/chat/library` and `/api/v1/ai/chat/content-items/{id}` with fail-soft HTTP `503` responses carrying actionable Russian error messages, and updated template-mode replies to explicitly report `template` mode.
- Enriched book-card and Lyceum Q&A (`/api/v1/ai/chat/content-items/{id}`) to retrieve user notes/highlights and real book text chunks via `ConversationalRetrievalService` (personal copy first, then on-demand, with evenly sampled representative segments for broad summary queries) alongside catalog metadata within `ai_chat_context_budget_chars`.
- Added AI provider validation to `scripts/deploy/prepare_deploy.py` warning on `KHOMELIB_AI_CHAT_PROVIDER=template` and failing when `gemini` lacks `KHOMELIB_GEMINI_API_KEY` or `openai_compatible` lacks `KHOMELIB_OPENAI_COMPATIBLE_BASE_URL` (without leaking secret values).

## [1.5.0] - 2026-12-28

### Added
- Unified ecosystem version display in the frontend: internal `/api/internal/health` proxy to `health/live`, `BrandVersionHoverCard` on the header brand, clickable `vX.Y.Z` triggers in the header/library footer/operator footer and `AccountMenu` (`О приложении`), and `AppVersionDialog` with `Web`/`API` comparison, mismatch reload, clipboard diagnostic copy, and manual API recheck.

## [1.4.2] - 2026-12-27

### Fixed
- Marked TTS usage events (`tts_chapter_synthesis`) with `cost_is_authoritative=True` so free-tier `0.0` cost reports are not repriced as LLM tokens by Pasparto, and added `gemini-3.8-flash` to the local pricing table.
- Added `stream_options={"include_usage": True}` to `OpenAICompatibleAdapter` streaming calls so token usage is reported to Pasparto.
- Exposed `ai_usage_reporting_enabled` on `/api/v1/health/live` and `/api/v1/health/ready`.
- Corrected OPDS auth documentation (`docs/product/opds.md`), aligned `docs/DEVELOPMENT.md` push rule with `personal-ecosystem`, and synced `README.md`, `SECURITY.md`, and `AGENTS.md`.

## [1.4.1] - 2026-12-26

### Fixed
- Kept split parts of oversized sentences (`> 700` UTF-8 bytes) as separate TTS chunks instead of re-packing them together without sentence-ending punctuation, avoiding Google `Chirp 3: HD` `HTTP 400` (`sentences that are too long`) errors.
- Added automatic recursive bisection (up to depth 4) on `HTTP 400` `too long` responses with WAV frame concatenation as a safety net.
- Omitted `sampleRateHertz` from `Chirp 3: HD` `audioConfig` requests (sending `{"audioEncoding": "LINEAR16"}`) and aligned `voice.languageCode` with the selected voice ID locale.
- Lowered TTS chunk concurrency (`MAX_CONCURRENT_CHUNKS = 2`) and added `Retry-After`-aware retry backoff (`max_attempts = 4`, base delay `1.0s`).
- Improved Google TTS error logging (redacted API key) and returned actionable Russian error messages for `400`, `401`/`403`, and `429` responses.
- Treated an empty `KHOMELIB_GOOGLE_TTS_API_KEY=""` env override as unset so `GOOGLE_TTS_API_KEY` fallback works reliably.

## [1.4.0] - 2026-12-26

### Added
- TTS Audio Reader powered by Google Cloud Text-to-Speech (`Chirp 3: HD`) with local per-chapter `.m4a` + `sync.json` cache (`/data/runtime/tts`), `ffmpeg` concat pipeline with crash-safe `.tmp/` resume, dynamic `/v1/voices` caching, monthly free-tier quota guard (`950,000` chars) with over-quota confirmation dialog, fail-soft Pasparto usage telemetry, reader mini-player with `Media Session` lock-screen controls, `N+1` auto-prefetch, paragraph sync highlighting, and reading-position handoff (`POST /api/v1/content-items/{item_id}/tts/locate`).
- Dedicated plain-HTTP Caddy listener (`SETUP_TUNNEL_PORT=8081`) with `X-Forwarded-Proto: https` for Cloudflare Tunnel (`cloudflared`) without exposing LAN-only `/install` routes.
- Dev-host Ubuntu deploy preparation workflow (`scripts/deploy/prepare_deploy.py`, `setup/.env.prod.example`, `task deploy:env|check|build|stage|push|prepare`) with `linux/amd64` builds, LF/UTF-8-no-BOM bundle staging, SHA-256 verification, and Podman→Docker `localhost/*` image retagging.

### Changed
- `setup/scripts/deploy-prebuilt.sh` now skips the pre-upgrade PostgreSQL dump automatically when the database is already at the target Alembic head revision (override with `--backup` or `--skip-backup`) and verifies the active frontend `KHOMELIB_BUILD_ID` against `deploy-manifest.json`.

### Database
- Added Alembic migration `20261226_0026_add_tts_tables` creating `tts_usage_log` and `tts_playback_state`.

## [1.3.0] - 2026-12-21

### Added
- Vendored `foliate-js` e-book reader engine (FB2, FB2.ZIP/FBZ, EPUB, MOBI/AZW3/KF8, CBZ) with paginated/scrolled modes, TOC/search/notes/settings drawer, highlights, footnotes, and internal reader file proxy (`/api/internal/reader-file/[fileId]`).
- Right-side vertical page-turn controls (`↑`/`↓`) with compact header progress readout.

### Fixed
- Synchronous footnote event interception and isolated offscreen rendering, `?cfi=` deep-link restoration from notes/highlights, case-insensitive file extension handling (`.FB2`, `.FB2.ZIP`, `.CBZ`), and default `127.0.0.1`/`localhost` dev origins.

## [1.2.1] - 2026-12-15

### Performance
- Batched scan upserts, lazy INPX catalog loading, and bulk reconciliation during library ingestion (`664991a`).

### Database
- Added Alembic migration `20260418_0025_add_content_files_last_seen_index` indexing `content_files` last-seen timestamps for faster scan reconciliation.

## [1.2.0] - 2026-12-15

### Added
- Direct Google Gemini chat runtime (`google-genai` SDK) with two-tier `fast`/`strong` model routing, `ThinkingLevel` control, configurable context budget (`32000` chars), and structured JSON output for `llm_judge`.
- Prebuilt image export and gitless server deploy workflow (`deploy-prebuilt.sh`, `setup:export-images`, `setup:up-prebuilt`).

### Changed
- Replaced separate Ollama, OpenRouter, and nekto-ai chat adapters and startup warmup with direct `gemini` and a thin `openai_compatible` fallback chat provider.

## [1.1.0-beta] - 2026-08-17

### Added
- Chat last-turn regenerate and edit without conversation branching.
- Reader sticky chrome, zen as the single focus-mode, and notes/highlights via `/me/notes`.
- Author-first catalog workspace and operator `DataTable` on TanStack Table.
- INPX ingestion support, scan-job live status, and LLM stream/routing surfaces.
- Open-source bootstrap package: LICENSE, SECURITY, CONTRIBUTING, CODE_OF_CONDUCT, issue/PR templates, CI workflow.

### Changed
- Completed the staged frontend UI baseline: shell, catalog, reader, and operator forms/tables.
- Chat is the primary post-login destination; catalog and operator kickers are aligned with the product/operator split.
- License model switched from MIT to Apache-2.0 and added `NOTICE` for attribution continuity.

## [1.0.0-beta] - 2026-06-22

### Added
- Stable quality gates via `task quality`.
- Version surface validation via `task version:check`.
- Structured documentation hubs for product, operator, and developer audiences.
