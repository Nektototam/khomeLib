# Aristotle Development Guidelines

Auto-generated from all feature plans. Last updated: 2026-04-24

## Active Technologies
- Python 3.13 + FastAPI 0.115, SQLAlchemy 2, Alembic, pydantic-settings 2, psycopg3 (007-quality-improvements)
- PostgreSQL (pgvector/pgvector:pg17); SQLite for tests (007-quality-improvements)
- Python 3.13 + FastAPI 0.115, SQLAlchemy 2, Alembic, pydantic-settings 2, psycopg3, pgvector>=0.3 (NEW) (007-pgvector-native-column)
- PostgreSQL pgvector/pgvector:pg17 (production); SQLite in-memory (tests) (007-pgvector-native-column)
- Python 3.13, TypeScript 5.8, Node.js 22+ + FastAPI, SQLAlchemy 2, Pydantic, Redis-backed queue helpers, Next.js App Router, React 19, Vitest (009-scan-job-controls)
- PostgreSQL-backed persisted operational truth (`scan_jobs`, `ingest_events`, `content_items`, `content_files`, metadata-only `content_texts`), user-scoped reader copies in filesystem-backed personal artifacts, SQLite for tests, Redis for queue/control signaling (009-scan-job-controls)
- Python 3.13 for repo-level version helper and backend integration; TypeScript 5.x / Node.js 22 LTS for frontend integration; JSON as the canonical version manifest format + Taskfile, `uv`, FastAPI, Pydantic Settings, Next.js 16 App Router, React 19, Vitest, pytest, Python standard library JSON/TOML tooling (010-versioning-policy)
- Root `version.json` for canonical product version + declarative surface descriptors; existing PostgreSQL/Alembic, parser metadata, AI settings, and `infra/docker-compose.yml` remain validation surfaces rather than new persisted stores (010-versioning-policy)
- Python 3.13, TypeScript 5.8, Node.js 22 LTS + FastAPI, SQLAlchemy 2, Alembic, Pydantic Settings, psycopg3, Redis worker stack, Next.js 16 App Router, React 19, react-hook-form, Zod, Vitest, pytest, Argon2-capable password hashing library (`pwdlib[argon2]` or equivalent) (011-auth-personalization)
- PostgreSQL as primary persisted store for users/sessions/personalization; SQLite for backend tests; browser localStorage remains only a non-authoritative reader UX cache (011-auth-personalization)
- Python 3.13, TypeScript 5.8.3, Node.js 22+ + FastAPI 0.115+, SQLAlchemy 2, Alembic, psycopg3, pgvector (existing but not for global catalog search), Next.js 16.2, React 19, Zod, Vitest, pytest (012-personal-library-search)
- PostgreSQL as primary store; SQLite for backend tests; user-scoped filesystem artifacts under `data/runtime/users/`; storage roots may point to NAS/local/ZIP-backed source files (012-personal-library-search)
- Python 3.13, TypeScript 5.8.3, Node.js 22+ + FastAPI, SQLAlchemy 2, Alembic, Pydantic, psycopg3, Next.js 16 App Router, React 19, Vitest, pytest, plus external host/container CLI dependency `calibre` (`ebook-convert`) for conversion (014-reader-export-conversion)
- PostgreSQL for metadata/state, filesystem runtime cache under `data/runtime` for generated export artifacts, existing `content_files` and `storage_roots` as source-of-truth for original downloadable sources (014-reader-export-conversion)
- TypeScript 5.8.3, React 19, Next.js App Router 16.2, Node.js 22+ + existing reader hooks/components, DOM-based reader surfaces, Next.js App Router, Vitest, Testing Library; no new backend contract required for first slice (019-reader-in-book-search)
- Existing persisted `ReaderState` substrate remains unchanged; search state stays in client session memory and does not become backend-persisted user state in v1 (019-reader-in-book-search)
- TypeScript 5.8.3, React 19, Next.js App Router 16.2, Node.js 22+, Python 3.13 for minimal personalization fallback hardening + existing reader hooks/components, FastAPI personalization routes, Vitest, Testing Library, pytest (020-reader-preferences-v1)
- Existing PostgreSQL-backed `UserReaderState.view_preferences_json` substrate plus user-scoped effective defaults derived from existing reader-state/personal-context data; no new preferences entity in v1 (020-reader-preferences-v1)

- TypeScript 5.x, Node.js 22 LTS, Python 3.13 for backend enabling work + Next.js App Router, React 19, built-in `fetch`, FastAPI, SQLAlchemy 2 (002-catalog-frontend-mvp)

## Project Structure

```text
backend/
frontend/
tests/
```

## Commands

cd src; pytest; ruff check .

## Code Style

TypeScript 5.x, Node.js 22 LTS, Python 3.13 for backend enabling work: Follow standard conventions

## Recent Changes
- 020-reader-preferences-v1: Added TypeScript 5.8.3, React 19, Next.js App Router 16.2, Node.js 22+, Python 3.13 for minimal personalization fallback hardening + existing reader hooks/components, FastAPI personalization routes, Vitest, Testing Library, pytest
- 019-reader-in-book-search: Added TypeScript 5.8.3, React 19, Next.js App Router 16.2, Node.js 22+ + existing reader hooks/components, DOM-based reader surfaces, Next.js App Router, Vitest, Testing Library; no new backend contract required for first slice
- 014-reader-export-conversion: Added Python 3.13, TypeScript 5.8.3, Node.js 22+ + FastAPI, SQLAlchemy 2, Alembic, Pydantic, psycopg3, Next.js 16 App Router, React 19, Vitest, pytest, plus external host/container CLI dependency `calibre` (`ebook-convert`) for conversion
- 012-personal-library-search: Added Python 3.13, TypeScript 5.8.3, Node.js 22+ + FastAPI 0.115+, SQLAlchemy 2, Alembic, psycopg3, pgvector (existing but not for global catalog search), Next.js 16.2, React 19, Zod, Vitest, pytest


<!-- MANUAL ADDITIONS START -->
<!-- MANUAL ADDITIONS END -->
