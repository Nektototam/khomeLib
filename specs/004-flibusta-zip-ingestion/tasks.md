# Tasks: Flibusta ZIP ingestion

**Input**: Design documents from `/specs/004-flibusta-zip-ingestion/`
**Prerequisites**: `spec.md`, `research.md`

## Phase 1: Discovery and identity

- [x] T001 Add archive-aware discovered file model in `backend/app/services/ingestion.py`
- [x] T002 Extend discovery to scan `.zip` archives for supported inner `fb2` entries in `backend/app/services/ingestion.py`
- [x] T003 Persist archive-aware `relative_path` / metadata for zip-backed files in `backend/app/services/ingestion.py`

## Phase 2: Extraction and persisted artifacts

- [x] T004 Add metadata extraction for zip-backed `fb2` in `backend/app/services/ingestion.py`
- [x] T005 Add text extraction and chunk creation for zip-backed `fb2` in `backend/app/services/ingestion.py`
- [x] T006 Prevent archive-backed entries from advertising direct download availability in `backend/app/services/ingestion.py`

## Phase 3: Validation

- [x] T007 Add metadata scan test for zip-backed `fb2` in `backend/tests/test_ingestion_metadata.py`
- [x] T008 Add text extraction test for zip-backed `fb2` in `backend/tests/test_ingestion_text.py`
- [x] T009 Run relevant backend tests
- [x] T010 Update ingestion docs/spec notes for archive-backed support

## Validation

- `uv run pytest tests/test_admin_api.py tests/test_content_items_api.py tests/test_ingestion_metadata.py tests/test_ingestion_text.py` ✅
