# Research: Reader MVP

## Decision: Evolve the existing `GET /api/v1/content-items/{id}/read` endpoint

### Rationale

- Backend already exposes a primitive `/read` route, so the cheapest path is to enrich that contract instead of inventing a parallel descriptor endpoint.
- This preserves URL shape already hinted at by current tests and keeps the reader slice narrow.
- A richer payload can still separate descriptor fields (`reader_type`, `status`, `chapters`) from renderable content.

### Alternatives considered

- **Add `/reader-descriptor` and `/reader-content` as separate endpoints immediately**: rejected for MVP because it adds coordination overhead before we have proven the basic browser reading flow.
- **Return raw file bytes and let frontend parse formats**: rejected because format logic belongs in backend contracts, not in the browser.

## Decision: Use persisted `content_texts` and `text_chunks` as the primary reader source

### Rationale

- The project constitution explicitly prefers persisted ingestion artifacts over ad hoc request-time reconstruction.
- `content_texts.full_text` already stores the canonical extracted text, and `text_chunks` already provide locator seeds (`chunk_index`, `char_start`, `char_end`, `locator_json`).
- This keeps reader output consistent with ingestion and future AI/citation features.

### Alternatives considered

- **Re-read `fb2`/`epub` source files on every request**: rejected because it bypasses persisted truth and duplicates extraction logic.
- **Build a chapter model first**: rejected because MVP only needs readable output, not production-grade navigation.

## Decision: Introduce explicit reader status alongside reader type

### Rationale

- `reader_type` alone does not explain whether a material is actually readable right now.
- MVP needs to distinguish at least `ready`, `fallback`, `pending`, and `unavailable` so the UI can show an honest state.
- This aligns with the spec requirement to communicate incomplete or unavailable reader capability.

### Alternatives considered

- **Infer readiness from `reader_type` only**: rejected because placeholders and fallbacks become ambiguous.
- **Mirror `embedding_status` directly**: rejected because embedding preparation and reading readiness are related but not identical.

## Decision: Support `fb2`, `epub`, and plain-text fallback with one simple browser reader UI

### Rationale

- The spec requires browser reading for `fb2` and `epub`, but persisted extracted text is already plain text oriented.
- MVP can still expose format-aware `reader_type` values such as `fb2-html` and `epub-html`, while rendering a common readable surface from persisted text.
- Unknown or simpler formats can fall back to `plain-text` when a usable text layer exists.

### Alternatives considered

- **Delay reader until format-specific HTML reconstruction exists**: rejected because it blocks user value behind polish.
- **Treat every readable format identically without `reader_type`**: rejected because the contract should stay extensible for future richer renderers.

## Decision: Use `text_chunks` as locator seeds, not full chapters

### Rationale

- `text_chunks` already exist and can seed future navigation without forcing a chapter extraction subsystem right now.
- The backend can expose chunk-based locators and keep `chapters` as an empty or lightly derived list for MVP.
- This satisfies the requirement that the API be extensible toward chapters/sections later.

### Alternatives considered

- **No locators at all**: rejected because it makes future evolution harder and wastes existing persisted structure.
- **Derive a full chapter tree during MVP**: rejected as unnecessary complexity for the first browser reader slice.
