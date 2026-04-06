# Research: Reader Export Conversion

## Decision 1: Use `calibre` `ebook-convert` as the primary MVP conversion engine

- **Decision**: MVP conversion should use the local `calibre` CLI command `ebook-convert` as the main engine for format generation.
- **Rationale**:
  - official calibre documentation shows one CLI can convert between multiple e-book formats and exposes dedicated input/output options for `FB2`, `EPUB`, `TXT`, `AZW3`, `MOBI`, `KEPUB` and others;
  - calibre also exposes device-oriented `--output-profile` values, including Kindle and Kobo-class devices, which fits the product goal of reader-specific exports;
  - it keeps the implementation local-first and does not require a cloud conversion service.
- **Alternatives considered**:
  - **Pandoc** — useful for generic document conversion, but less aligned with rich e-book-specific formats and Kindle-oriented outputs.
  - **Custom parser/render pipeline** — gives maximum control but is disproportionately expensive for MVP and would duplicate mature ebook conversion logic.
  - **Remote conversion service** — conflicts with local-first/privacy-first principles and adds operational complexity.

## Decision 2: Treat `EPUB` as the universal export target and `AZW3` as the explicit direct-Kindle target

- **Decision**: The first target matrix should prioritize:
  - `EPUB` as the universal downloadable export for most external readers and for Amazon Send to Kindle;
  - `AZW3` as an explicit Kindle direct-download / USB-sideload profile;
  - `MOBI` should not be marketed as the primary Kindle path in MVP.
- **Rationale**:
  - Amazon’s official Send to Kindle page currently lists `EPUB` among supported file types and does not list `MOBI` in the supported upload set;
  - calibre explicitly supports `AZW3` output, giving a direct Kindle-oriented artifact for users who sideload instead of using Amazon ingestion;
  - this avoids baking legacy `MOBI` expectations into the UI while still leaving room for optional compatibility follow-up work.
- **Alternatives considered**:
  - **MOBI as the main Kindle target** — legacy-friendly, but misleading as a primary recommendation for current Kindle flows.
  - **KFX as MVP target** — attractive in theory, but not straightforward as a stable local CLI-first export contract here.
  - **EPUB only** — simpler, but misses the direct-sideload Kindle use case the user explicitly cares about.

## Decision 3: Start with synchronous on-demand generation plus persisted cache metadata

- **Decision**: MVP should prepare text-first exports on demand inside the backend request path, using a bounded timeout, and persist artifact metadata/cache so later requests can reuse ready results.
- **Rationale**:
  - the current download flow is synchronous and direct, so this is the smallest extension that preserves simplicity;
  - a cache-hit path removes the biggest repeated cost after the first successful conversion;
  - keeping explicit statuses (`ready`, `pending`, `error`, `unsupported`, `stale`) in the contract leaves room for future worker-based preparation without redesigning the API.
- **Alternatives considered**:
  - **Worker-first asynchronous design** — operationally cleaner for heavy conversions, but too much complexity for the first slice.
  - **Pure streaming conversion without persisted artifacts** — simpler to wire, but poor for reuse, stale detection, and observability.

## Decision 4: Store converted artifacts in shared runtime storage, not in PostgreSQL and not in user-scoped personal copies

- **Decision**: Converted files should live under shared runtime storage such as `data/runtime/exports/content-files/...`, with metadata rows linking artifacts to the source file and source signature.
- **Rationale**:
  - current runtime conventions already use filesystem-backed artifacts under `data/runtime`, while PostgreSQL stores metadata/state;
  - converted downloads are derived from the source file itself, not from a specific user’s personal reading state, so they should not live beside `user_content_artifacts`;
  - filesystem storage keeps large binary outputs out of DB blobs and aligns with local file-serving/download semantics.
- **Alternatives considered**:
  - **Store binary exports in PostgreSQL** — hurts simplicity and operational clarity.
  - **Generate temp files only** — makes cache reuse and staleness tracking much weaker.
  - **Reuse user-scoped personal artifact directories** — semantically wrong because exported files are shared source derivatives, not personal workspace assets.

## Decision 5: Add explicit offer discovery before download instead of overloading the current original download endpoint

- **Decision**: Preserve `GET /api/v1/content-files/{id}/download` for original bytes and add explicit API surfaces for:
  - discovering available original/converted offers;
  - preparing a converted artifact;
  - downloading a prepared converted artifact.
- **Rationale**:
  - the current endpoint already has a clean and narrow meaning: return the original file or archive member stream;
  - the UI needs to know what is supported before the user clicks, including unsupported reasons and cache status;
  - explicit endpoints keep contracts debuggable and easier to evolve toward async generation.
- **Alternatives considered**:
  - **Single endpoint with `?format=` query param** — tempting, but mixes discovery, generation, and binary transfer semantics into one opaque route.
  - **Frontend hardcoded format logic** — would drift from backend capabilities and violate contract-driven design.

## Decision 6: Scope the first source matrix to text-first formats already central to Aristotle

- **Decision**: MVP source formats should start with `fb2`, `epub`, and `txt`, including archive-backed members when they can be safely materialized into a local temp workspace.
- **Rationale**:
  - these formats already matter in the current reader/download experience;
  - calibre explicitly documents support for these input types;
  - this keeps the slice focused on the highest-value and most realistic sources instead of dragging in OCR or scan-heavy conversion immediately.
- **Alternatives considered**:
  - **Include PDF reflow from day one** — high complexity and weak quality guarantees for MVP.
  - **Format-agnostic promise for all downloadable files** — user-friendly on paper, but unrealistic and likely to produce unsupported or broken flows.

## Verified References

- Calibre `ebook-convert` manual: confirms multi-format conversion, input/output format families, device output profiles, and format-specific options.
- Amazon Send to Kindle page: confirms supported upload formats include `EPUB` and do not advertise `MOBI` in the supported upload list.
