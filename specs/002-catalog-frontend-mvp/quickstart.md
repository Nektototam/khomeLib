# Quickstart: Catalog frontend MVP

## Prerequisites

- Python environment for backend already configured via `uv`
- Node.js 22 LTS available locally
- Active branch: `002-catalog-frontend-mvp`

## 1. Start backend

From `D:\khomeLib\backend`:

- install/update dependencies via `uv sync --dev`
- run API via `uv run uvicorn app.main:app --reload`

Expected backend base URL:

- `http://127.0.0.1:8000/api/v1`

## 2. Prepare frontend

From `D:\khomeLib\frontend`:

- install frontend dependencies via `npm install`
- optionally copy `.env.example` to `.env.local`
- set `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000/api/v1` when overriding the default

Expected frontend env:

- `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000/api/v1`

## 3. Run frontend

- start Next.js dev server via `npm run dev`
- open `http://127.0.0.1:3000`

## 4. Smoke scenario

1. Open catalog home page
2. Verify first page of items loads from backend
3. Enter a simple text query and verify the result set changes
4. Move to the next page and back using standard pagination controls
5. Open a content detail page
6. Verify file metadata renders and available files expose download links
7. Verify text readiness/status is visible on the detail page

## 5. Validation targets

- Backend contract tests for `content-items` search and `content-files` download pass
- Frontend smoke/integration checks pass via `npm run test`
- Manual browse flow succeeds against local backend

## 6. Verified implementation checks

- `uv run pytest tests/test_content_items_api.py` ✅
- `npm run test` ✅
- `npm run typecheck` ✅
- `npm run build` ✅