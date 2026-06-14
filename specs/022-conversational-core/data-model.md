# Data Model: Conversational Core Memory & Retrieval

**Spec**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md) · **Architecture**: [../../docs/architecture-ai-conversational.md](../../docs/architecture-ai-conversational.md)
**Status**: Implemented (migration `20260408_0020`, ORM in `models/conversation.py`, store in `conversational/conversation_store.py`)

This document defines where conversational state lives and — equally important — what
must **never** enter the database. It is the authoritative reference for the memory
storage decision.

---

## A.3 — Where conversational memory lives (DECIDED)

**Decision date**: 2026-06-13

> **Conversational memory is stored in PostgreSQL.**

Rationale:
- The original design intent ("store full sessions in DB") is restored; the current
  JSONL-file implementation (`data/conversation-history/{user_id}.jsonl`) was a
  prototype shortcut and is superseded.
- Volume is tiny (~10 users, text-only) — no scale concern (see storage budget below).
- A.1 requires a real `conversation_id` (threads); files-per-user cannot express threads
  or be queried/joined.
- Puts conversation embeddings in the same pgvector store as Level 0/1, enabling
  **joint retrieval** (personal artifacts + past conversations + book vectors).
- Gives ACID writes (no concurrent-append file races), backups, and a clean
  retention/delete story for a privacy-first companion.

---

## CRITICAL CONSTRAINT — What is NOT stored in the database

The library is ~**700 GB zipped** on NAS (~600k items). The database **never** holds the
full corpus. This is a hard architectural rule (NFR: "Наивный RAG по всему корпусу
запрещён").

| Data | Where it lives | In DB? |
|------|----------------|--------|
| Original book files (700 GB zipped) | NAS / `StorageRoot` (metadata-only catalog) | ❌ NO |
| Full text of all books | Extracted lazily, never bulk-stored | ❌ NO |
| Chunks of all 600k books | NOT materialized | ❌ NO |
| Chunk embeddings for the whole library | NOT computed in bulk | ❌ NO |
| **Book-level (Level 1) vectors** — 1 per book | `chunk_embeddings` / pgvector | ✅ YES (~150 MB) |
| **Personal (Level 0) chunks** — only opened books | personal copies + pgvector | ✅ YES (small subset) |
| **On-demand (Level 2) chunks** — unread books the AI "touched" | **temporary files** `data/conversation-caches/...` + their vectors in pgvector (ephemeral / consent-promoted) | ⚠️ vectors only, transient |
| **Conversational memory** — turns + summaries + embeddings | PostgreSQL + pgvector | ✅ YES (tiny) |

### Storage budget (order-of-magnitude, to lock the constraint)

- Level 1 book vectors: `600k × 64 dims × 4 bytes ≈ ~150 MB`. Trivial for local Postgres.
- Why full-corpus chunking is forbidden: avg book ≈ hundreds of chunks → **hundreds of
  millions of chunks** for 600k books → tens of GB of vectors + TB of text + full-corpus
  embedding cost. This is exactly the naive RAG the design rejects.
- On-demand path keeps the 700 GB **zipped on NAS**; only 5–30 books per conversation are
  ever extracted/chunked/embedded, into a transient cache.

---

## Proposed tables (PostgreSQL)

Conventions follow existing models (`Base`, `Mapped`/`mapped_column`, `Uuid` PKs,
`DateTime(timezone=True)`, FK `ondelete="CASCADE"`, pgvector `VECTOR(64)` per migration
`20260404_0007`). All tables are **user-scoped**; every query filters by `user_id`.

### `conversations` — a thread

| Column | Type | Notes |
|--------|------|-------|
| `id` | `Uuid` PK | `conversation_id` used by the API (A.1) |
| `user_id` | `Uuid` FK → `user_accounts.id` `CASCADE` | owner; all access filtered by this |
| `title` | `Text` nullable | auto-derived from first turn / topic |
| `content_item_id` | `Uuid` FK → `content_items.id` `SET NULL` nullable | optional book this thread centers on |
| `created_at` / `updated_at` | `DateTime(tz)` | |
| `last_activity_at` | `DateTime(tz)` | for recency + proactivity triggers |
| `is_archived` | `bool` default false | soft-archive without delete |

### `conversation_turns` — one exchange

| Column | Type | Notes |
|--------|------|-------|
| `id` | `Uuid` PK | |
| `conversation_id` | `Uuid` FK → `conversations.id` `CASCADE` | |
| `user_id` | `Uuid` FK → `user_accounts.id` `CASCADE` | denormalized for fast user-scoped queries |
| `role` | `Text` check in (`user`,`assistant`) | |
| `content` | `Text` | the message text |
| `tool_trace` | `JSONB` nullable | tool calls + costs (counts/ids only, **no user text beyond the turn itself**) |
| `sources` | `JSONB` nullable | citations/locators surfaced this turn |
| `created_at` | `DateTime(tz)` | ordering |

### `conversation_turn_embeddings` — semantic recall

| Column | Type | Notes |
|--------|------|-------|
| `turn_id` | `Uuid` FK → `conversation_turns.id` `CASCADE` PK | |
| `user_id` | `Uuid` FK | user-scoped vector search |
| `embedding` | `VECTOR(64)` | pgvector, same dims/provider as 007 |

> Reuses the existing embedding provider/config (`KHOMELIB_SEMANTIC_EMBEDDING_*`,
> `vector_backend`). No new embedding infra.

### `user_profile` — derived long-term signal (optional, Phase 3)

| Column | Type | Notes |
|--------|------|-------|
| `user_id` | `Uuid` PK FK | one row per user |
| `profile_json` | `JSONB` | recurring themes, preferences, engagement signals |
| `updated_at` | `DateTime(tz)` | rebuilt periodically from turns + artifacts |

> Currently the profile is computed on the fly in `memory_service.py` and not persisted.
> Persisting is a Phase 3 optimization, not required for the storage decision.

---

## Memory recall strategy — DECIDED (C.1–C.5)

How DB-backed memory is pulled into each turn's context. Canonical source for block C.

**Recall window (C.1) — bounded hybrid:**
- **Recency:** last **8 turns** verbatim from `conversation_turns` (ordered by `created_at`).
- **Semantic:** **top-5** most similar past turns via `conversation_turn_embeddings`
  (pgvector cosine, user-scoped), excluding those already in the recency window.
- Both are merged under a hard **token budget**. The full history is **never** loaded —
  this satisfies the "no naive RAG" NFR even for very long threads.

**What is embedded (C.2):** every turn (`user` and `assistant`) is embedded on write.
No "salience" heuristic for MVP — volume is tiny and the provider is already present.

**User profile (C.3):** computed on the fly for MVP; persisting `user_profile` is a Phase 3
optimization (see table above), not part of the storage decision.

**Proactivity model (C.4) — in-conversation only for MVP:**
- The assistant may add follow-up questions and `suggest_action` items **within a reply**.
- **No background / push proactivity** (no "you haven't read X", no unsolicited notifications).
  Cross-session proactivity is out of scope, gated behind explicit consent and a future spec.
- Consequence: no background job initiates contact; nothing writes to the user unprompted.

**Proactivity triggers (C.5):** reactive only, decided by the model per turn from retrieval
context (ties into `suggest_action`, A.2). `conversations.last_activity_at` is retained as a
hook for future cross-session proactivity but is **not used on MVP**.

---

## Sub-decisions (proposed defaults — confirm or adjust)

These were the remaining A.3 sub-questions. Defaults below are aligned with the DB
decision and privacy-first principle; flag any you want changed.

| Topic | Proposed default | Status |
|-------|------------------|--------|
| **Semantic recall over past conversations** | YES — see **Memory recall strategy (C.1)** above: recency-8 + semantic top-5, bounded by token budget. | DECIDED (C.1) |
| **On-demand chunks of unread books** | **Transient files** (session-scoped, see B.3 below) + vectors in pgvector (transient namespace); promoted to permanent personal layer only on explicit user consent. Full text never bulk-stored. | DECIDED (B.3) |
| **Retention (conversational memory)** | Indefinite by default; user can delete a conversation or all memory (cascade deletes turns + embeddings). No automatic TTL **for memory** (TTL applies only to the transient cache). | proposed |

---

## Migration from current (file-based) implementation

`memory_service.py` today writes/reads:
- `data/conversation-history/{user_id}.jsonl` → replaced by `conversations` +
  `conversation_turns` (+ embeddings).
- `data/conversation-caches/{user_id}/{content_item_id}.json` → **restructured** to the
  session-scoped layout in the Transient cache section below (current per-user-per-book,
  no-TTL layout violates B.3 and must be migrated). Only its vectors go to pgvector.

Steps:
1. Alembic migration: create the three tables (+ optional `user_profile`), pgvector index
   on `conversation_turn_embeddings.embedding`.
2. ORM models under `backend/app/models/` following existing conventions.
3. Rewrite `MemoryService` to read/write DB; keep a one-shot importer for any existing
   JSONL (best-effort, dev data only).
4. Update `ChatService` to use `conversation_id` (A.1) instead of per-user file append.
5. Tests: user-scoping (no cross-user leakage), thread isolation, semantic recall.

---

## Transient on-demand cache (chunks of unread books) — DECIDED (B.1–B.4)

NOT a database concern — documented here as the authoritative storage model for the
ephemeral retrieval layer that complements the DB-backed memory above.

**Layout (B.3 — session-scoped):**

```
data/conversation-caches/<user_id>/<conversation_id>/<content_item_id>/
    segments.json        # paragraph chunks (B.1: build_search_segments)
    meta.json            # { source_content_hash, created_at, last_access_at }
```

- **Scope:** keyed by `conversation_id` (not just `user_id`). No cross-conversation reuse.
- **TTL:** evicted after **30–60 min of inactivity** (`last_access_at`), by a background sweep.
- **Beyond one conversation:** only on **explicit user consent** → promote to a permanent
  `UserContentArtifact`. Indefinite per-user-per-book caching is forbidden (privacy + scale).

**Chunking (B.1):** paragraph segments via `build_search_segments`. Retrieval quality comes
from chunk embeddings in pgvector under a transient namespace, not from a heavier chunker.
Semantic/recursive chunking is a future optional improvement.

**Invalidation (B.2 — no versioning):** cache key includes `source_content_hash`. When the
source file hash changes, the old `segments.json` and its pgvector vectors are deleted and
re-materialized. No chunk version history is kept.

**Cross-book synthesis (B.4):** default is retrieval-time synthesis in the final prompt.
Targeted clustering runs only on an explicit `retrieve_chunks(cross_book=true)` signal,
bounded by **max_books = 5**. See [contracts/chat-tools.md](contracts/chat-tools.md).

> Implementation gap: `retrieval_service.py` currently writes
> `data/conversation-caches/{user_id}/{content_item_id}.json` (per-book, no TTL, no consent,
> lexical scoring only). This must be migrated to the layout above when implementing.

---

## Privacy & security notes

- Every table is user-scoped; all reads/writes filter by `user_id` from the session (A.1).
- Transient cache paths are user- and conversation-scoped; the sweep job enforces TTL eviction.
- `tool_trace` stores counts/ids/costs only — never excerpts, secrets, or other users' data.
- Logs never contain turn `content` (project privacy rule).
- Deleting a `UserAccount` cascades to all conversational memory.
- Deleting a `conversation` cascades to its turns + embeddings (user-initiated erase).
