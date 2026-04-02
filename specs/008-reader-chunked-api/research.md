# Research: Reader Chunked API

**Feature**: 008-reader-chunked-api  
**Date**: 2026-04-02

---

## Decision: Evolve the existing `GET /api/v1/content-items/{id}/read` endpoint

### Rationale

- Reader MVP already exposes `/read`, and both backend and frontend are wired to that route.
- Extending the existing descriptor preserves URL shape and keeps backward compatibility simpler than introducing a second endpoint.
- The change remains a narrow vertical slice: query params on the same route, richer DTO, updated UI.

### Alternatives considered

- **Introduce `/reader/chunks` as a second endpoint immediately**: rejected because it duplicates descriptor logic and creates migration overhead for the frontend.
- **Replace `/read` with a breaking new payload**: rejected because the current reader page and tests still depend on `content` fallback semantics.

---

## Decision: Page over persisted `text_chunks` and avoid request-time reconstruction

### Rationale

- `text_chunks` already contain the persisted reader truth required for pagination: `chunk_index`, `section_label`, `chunk_text`, `char_start`, `char_end`, `locator_json`.
- This aligns directly with the constitution rule that durable user-facing behavior must build on persisted artifacts.
- Chunked mode should not require `full_text` reconstruction when chunks already exist; otherwise the feature would reintroduce expensive request-time extraction.

### Alternatives considered

- **Slice `content_texts.full_text` on every request**: rejected because it bypasses the canonical chunk structure and makes locators harder to keep consistent.
- **Trigger `extract_text_on_demand()` in chunked mode**: rejected because chunked reader should get value from already indexed artifacts, not from lazy full-text filling.

---

## Decision: Keep `content` nullable for backward compatibility and use it only when chunks are absent

### Rationale

- The current frontend and tests already understand `content`, so keeping it in the contract avoids a breaking rollout.
- The chunked path can return `content=null` while fallback items without chunks continue to expose the old full-text behavior.
- This keeps the transition incremental: frontend can support chunk pages first and still render legacy text-only items.

### Alternatives considered

- **Remove `content` entirely in the same slice**: rejected because it forces a coordinated breaking change across backend, frontend, and tests.
- **Always return both full text and chunks**: rejected because it defeats the payload-size goal of the feature.

---

## Decision: Scope `locator_seeds` to the current chunk page

### Rationale

- Returning all locator seeds on every page would keep payload size tied to the whole book, undermining the main performance goal.
- Page-scoped locator seeds still preserve navigational metadata for the visible chunk window.
- This keeps the door open for a later dedicated navigation contract if the reader grows richer than simple prev/next paging.

### Alternatives considered

- **Return all locator seeds unconditionally**: rejected because large books would still ship large navigation arrays on every request.
- **Drop locator seeds entirely in chunked mode**: rejected because they remain useful for diagnostics, navigation, and future progress restoration.

---

## Decision: Use validation-driven pagination semantics

### Rationale

- `chunk_offset < 0` and `chunk_limit > 100` should fail at the API boundary with `422`, matching normal FastAPI query validation behavior.
- `chunk_offset >= total_chunks` should return `200 OK` with `chunks=[]`, which is predictable for offset pagination and easy for the frontend to interpret as end-of-book.
- These rules make backend tests deterministic and prevent silent coercion of invalid inputs.

### Alternatives considered

- **Clamp negative or oversized values automatically**: rejected because hidden normalization makes bugs harder to spot.
- **Treat past-the-end offset as `404` or `422`**: rejected because the content item still exists; only the requested page window is empty.

---

## Decision: Keep reader page state URL-addressable and restore it locally

### Rationale

- `chunk_offset` and `chunk_limit` belong in the URL so SSR and refreshes load the same page deterministically.
- `localStorage` can remember the most recent page for the content item and restore it when the user returns to the reader route.
- URL-first state plus local restoration keeps the UX simple without introducing server-side progress sync.

### Alternatives considered

- **Store reader position only in `localStorage`**: rejected because page refreshes and shared links lose deterministic navigation state.
- **Add persisted progress storage in this slice**: rejected because it expands scope beyond chunked delivery.

---

## Decision: Deliver the slice in backend-contract-first order

### Rationale

- The smallest safe implementation path is schema → service → route → backend tests → frontend types/client → frontend UI/tests.
- Backend-first delivery keeps API behavior explicit before UI code depends on it.
- This order matches the constitution requirement for contract-driven, test-backed delivery of vertical slices.

### Alternatives considered

- **Frontend-first mock implementation**: rejected because it would duplicate contract assumptions that already belong in the backend.
- **Implement UI and backend simultaneously without contract checkpoint**: rejected because debugging regressions becomes noisy and less attributable.
