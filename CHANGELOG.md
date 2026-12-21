# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
