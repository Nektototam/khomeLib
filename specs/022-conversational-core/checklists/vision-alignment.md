# Vision Alignment Checklist

Use this checklist when reviewing PRs, specs, or design changes for the conversational core (spec 022).
Every change must preserve the AI-first companion identity.

---

## Core Identity

- [ ] **Chat is the primary surface** — all new features default to conversational access, not new pages/tabs.
- [ ] **Personal context always highest priority** — Level 0 (notes, highlights, reading history) takes precedence over library-wide search.
- [ ] **Locality & privacy** — data stays local; no cloud dependencies for core functionality; logs never contain user content.

## Retrieval Integrity

- [ ] **Hierarchical retrieval preserved** — Personal (L0) → Coarse book-level (L1) → On-demand fine chunks (L2).
- [ ] **No naive RAG** — full-corpus chunking/embedding of 600k books is forbidden. On-demand only.
- [ ] **E.1 Knowledge level honesty** — every source carries a `knowledge_level` marker. The tone must match (no "we read this together" for `ondemand` sources).

## Tool Design (A.2)

- [ ] **4 orthogonal tools only** — `search_personal_context`, `search_library`, `retrieve_chunks`, `suggest_action`. Do not add overlapping tools.
- [ ] **Variations as parameters, not tools** — mood, depth, cross_book are parameters on existing tools, not new tool definitions.

## Polyphony (E.2)

- [ ] **Cross-book synthesis requires ≥ 2 attributed voices** — no anonymous blending.
- [ ] **Attribution per claim** — every synthesized statement links to a specific book + locator.
- [ ] **Divergences section** — when authors disagree, a "Где авторы расходятся:" section is present.

## Secondary Surfaces (E.3)

- [ ] **Fast path not penalized** — catalog and faceted search remain directly accessible (sidebar, `Ctrl+K`).
- [ ] **Reader is a supporting tool** — reader is reachable via `suggest_action(open_passage)` from chat, not a competing surface.
- [ ] **Seamless handoff** — reader → chat and chat → reader preserve conversation context.

## Security (A.1)

- [ ] **Identity from session only** — `user_id` never accepted from request body.
- [ ] **User-scoped queries** — every DB query filters by `user_id`; no cross-user data leakage.
- [ ] **Sanitized traces** — `tool_trace` stores counts/ids only; no user text in persisted traces.

## Data Model (A.3)

- [ ] **Server-authoritative history** — conversation state lives in PostgreSQL, not localStorage or client files.
- [ ] **Transient cache session-scoped with TTL** — on-demand chunks evicted after inactivity (B.3).
- [ ] **Cascade deletes** — deleting a conversation removes all turns + embeddings.
