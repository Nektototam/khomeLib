# Quickstart: Reader MVP

## Prerequisites

- Backend dependencies installed via `uv`
- Frontend dependencies installed in `frontend/`
- Local PostgreSQL/Redis stack available when running against the full ingest flow
- Branch context prepared for `003-reader-mvp`

## 1. Start backend and frontend

From `backend/`:

- run migrations if needed via `uv run alembic upgrade head`
- start API via `uv run uvicorn app.main:app --reload`

From `frontend/`:

- ensure `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000/api/v1`
- start dev server via `npm run dev`

## 2. Prepare sample data

- create or reuse a `storage_root`
- run `POST /api/v1/admin/scan` against a folder containing at least one `fb2`, one `epub`, or one plain text document
- verify the item appears in the catalog detail page

## 3. Smoke scenario

1. Open the catalog
2. Open a detail page for a text-capable item
3. Click `Читать`
4. Verify a browser reader page opens without downloading the source file manually
5. Verify readable content is shown from persisted text
6. Verify fallback or pending state is shown honestly when persisted text is missing

## 4. Validation targets

- backend reader contract tests pass via `uv run pytest tests/test_content_items_api.py tests/test_reader_api.py`
- frontend reader smoke/integration test passes via `npm run test`
- `npm run typecheck` and `npm run build` pass in `frontend/`
- manual local reader flow is ready to verify against at least one `fb2` and one `epub`

## 5. Verified implementation checks

- `uv run pytest tests/test_content_items_api.py tests/test_reader_api.py` ✅
- `npm run test` ✅
- `npm run typecheck` ✅
- `npm run build` ✅
