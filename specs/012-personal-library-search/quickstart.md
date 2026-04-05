# Quickstart: Поиск по метаданным и полнотекстовый поиск в личной библиотеке

## Goal

Проверить, что feature `012-personal-library-search` удерживает глобальный поиск строго в metadata-only режиме, расширяет FB2 bibliographic coverage и даёт полнотекстовый поиск только внутри user-scoped personal library.

## Prerequisites

- PostgreSQL доступен для backend runtime и миграций.
- Backend зависимости установлены в `backend/.venv`.
- Frontend зависимости установлены в `frontend/node_modules`.
- Есть хотя бы один FB2 sample с расширенными metadata (genres, translators, original title, ISBN/keywords) и возможность изменить source signature для stale-copy smoke path.

## Setup

### 1. Apply database migrations

From `backend/`:

```text
.venv/Scripts/python.exe -m alembic upgrade head
```

### 2. Start backend

From `backend/`:

```text
uv run uvicorn app.main:app --reload
```

### 3. Start frontend

From `frontend/`:

```text
npm run dev
```

## Manual smoke flow

### 1. Verify richer FB2 metadata extraction

1. Run ingestion for an FB2 file that contains original title, translators, genres, keywords, source language, raw publication date, and identifier metadata.
2. Verify the catalog card/detail surfaces show richer bibliographic metadata without exposing whole-book text.
3. Verify debug/detail output still preserves explainable raw metadata tails for fields not lifted into first-class card fields.

### 2. Verify global catalog search stays metadata-only

1. Open `/catalog`.
2. Search by translator, original title, genre, and ISBN.
3. Verify the item is found even if the current user has no personal copy.
4. Search for a phrase that exists only inside the book body and not in metadata.
5. Verify the item is **not** returned by the global catalog query and the UI still labels the mode as metadata-only.

### 3. Verify explicit separation between catalog and personal full-text search

1. Stay in `/catalog` and verify the page explains that it searches the shared library by metadata only.
2. Open the dedicated personal search surface (for example `/me/search`).
3. Verify the empty state explains that full-text search requires opening or adding books into the personal library first.

### 4. Verify personal copy materialization and full-text search

1. Sign in as `user-a`.
2. Open a catalog item in the reader or explicitly add it to the personal library.
3. Verify a personal copy status appears as `ready` for `user-a`.
4. Run a personal full-text search for a phrase from the body text.
5. Verify a snippet hit is returned from `user-a`’s personal library only.

### 5. Verify multi-user isolation

1. In a fresh session, sign in as `user-b`.
2. Open the same personal full-text search screen without adding the book.
3. Verify `user-b` does not see `user-a`’s hit, snippets, or personal copy status.
4. Add the book for `user-b` and verify the search now works independently for that user.

### 6. Verify stale personal copy behavior

1. Modify the source file or otherwise change the canonical source signature.
2. Return as `user-a` to the reader or personal full-text search.
3. Verify the system either refreshes the personal artifact or marks it as stale with an explicit explanation.
4. Verify there is no hidden fallback to global `content_texts` / `text_chunks` search during this state.

## Validation commands

### Backend targeted tests

From `backend/`:

```text
.venv/Scripts/python.exe -m pytest tests/test_personal_library_search_api.py tests/test_auth_guards.py tests/test_personalization_api.py tests/test_reader_api.py tests/test_content_items_api.py tests/test_opds_api.py tests/test_ingestion_metadata.py -q
```

### Backend full suite

From `backend/`:

```text
.venv/Scripts/python.exe -m pytest
```

### Frontend typecheck

From `frontend/`:

```text
npm run typecheck
```

### Frontend tests

From `frontend/`:

```text
npm run test -- --run tests/integration/catalog-list.spec.ts tests/integration/content-item-detail.spec.ts tests/integration/content-item-text-status.spec.ts tests/integration/personalization-flow.spec.ts tests/integration/personal-library-search.spec.ts tests/unit/personalization-api.spec.ts tests/unit/auth-proxy-route.spec.ts tests/unit/app-nav.spec.tsx
```

### Frontend build

From `frontend/`:

```text
npm run build
```

## Expected outcome

- Глобальный каталог находит материалы только по metadata, включая richer FB2 fields, и не подмешивает hidden full-text fallback.
- Полнотекстовый поиск доступен только в user-scoped personal library и даёт понятные empty/stale states.
- Канонический текст остаётся в storage roots / ZIP / исходных файлах; searchable text materialization живёт только в пользовательских артефактах.
- Multi-user isolation подтверждается как для hit-выдачи, так и для статусов личных копий.

## Validation delta captured during implementation

- Backend targeted regression slice passed locally on Windows: `33 passed`.
- Backend full suite passed locally on Windows: `126 passed, 1 skipped`.
- Frontend typecheck passed locally on Windows: `tsc --noEmit` without errors.
- Frontend targeted regression slice passed locally on Windows: `16 passed`.
- Frontend full suite passed locally on Windows: `45 passed`.
- Frontend production build passed locally on Windows via `npm run build`.
- One implementation nuance was clarified during validation: `can_search_full_text` now depends on a ready personal copy with non-empty text (`char_count > 0`), а не на наличие reader navigation segments.
