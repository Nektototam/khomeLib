# Quickstart: Reader Chunked API

**Feature**: 008-reader-chunked-api

---

## Prerequisites

- `uv` available for backend commands
- Node.js 22+ for frontend commands
- Backend virtual environment synced
- Frontend dependencies installed

---

## 1. Run backend reader tests

```bash
cd backend
uv run pytest tests/test_reader_api.py -q
```

Expected outcome:
- reader API tests pass with chunked behavior, fallback behavior, and pagination edge cases covered.

---

## 2. Run the full backend test suite

```bash
cd backend
uv run pytest tests/ -q
```

Expected outcome:
- no regressions in `content-items`, reader, or adjacent catalog behavior.

---

## 3. Lint backend changes

```bash
cd backend
uv run ruff check app tests
```

---

## 4. Run frontend checks

```bash
cd frontend
npm run typecheck
npm run test
npm run build
```

Expected outcome:
- reader types compile,
- reader page smoke test passes,
- production build succeeds.

---

## 5. Start local app for manual reader smoke

Backend:

```bash
cd backend
uv run uvicorn app.main:app --reload
```

Frontend:

```bash
cd frontend
npm run dev
```

---

## 6. Validate the API contract manually

Open a known text-capable content item and request the first page:

```bash
curl -s "http://localhost:8000/api/v1/content-items/<CONTENT_ITEM_ID>/read?chunk_offset=0&chunk_limit=20"
```

Verify:
- `content` is `null` when chunks exist;
- `chunks` contains up to 20 items ordered by `chunk_index`;
- `total_chunks` is non-zero;
- `locator_seeds` correspond only to the returned chunk page.

---

## 7. Validate pagination edge cases

Past-the-end offset:

```bash
curl -s "http://localhost:8000/api/v1/content-items/<CONTENT_ITEM_ID>/read?chunk_offset=999999&chunk_limit=20"
```

Verify:
- HTTP status `200`;
- `chunks` is `[]`;
- `total_chunks`, `chunk_offset`, and `chunk_limit` are still present.

Invalid offset:

```bash
curl -i "http://localhost:8000/api/v1/content-items/<CONTENT_ITEM_ID>/read?chunk_offset=-1&chunk_limit=20"
```

Verify:
- HTTP status `422`.

---

## 8. Validate the browser flow

Open:

```text
http://localhost:3000/items/<CONTENT_ITEM_ID>/read?chunk_offset=0&chunk_limit=20
```

Verify:
- current page renders chunk bodies instead of one huge `content.text` blob;
- next/previous navigation changes `chunk_offset`;
- refresh preserves the current page from URL state;
- returning to the reader restores the last saved page from `localStorage` when applicable.
