# Tasks: Conversational Core — AI Knowledge Companion

**Branch**: `022-conversational-core`  
**Spec**: [spec.md](spec.md)  
**Plan**: [plan.md](plan.md)  
**Date**: 2025-06 (updated after process refinement)

**Process note**: This is Tier 1 planning work for a Tier 2 guiding feature. Tracked primarily via this file + worklog/ + commits (lightweight per docs/process.md). Beads (jsonl) used optionally for visibility on large sub-items. Full SDD artifacts only where needed for complexity/scale.

Follow the tiered model:
- Small implementation slices → Tier 1 (short plan in commit or here, worklog entry).
- Large architectural pieces → promote to explicit sub-plan/research.

## Locked design decisions (2026-06 review)

> Все решения зафиксированы в [spec.md → Design Decisions Log](spec.md). Контракты: [chat-api.md](contracts/chat-api.md), [chat-tools.md](contracts/chat-tools.md), [data-model.md](data-model.md). Реализация ниже обязана им следовать.

**Honest status (2026-06):** существует skeleton (`backend/app/services/conversational/`, `frontend/app/chat/page.tsx`), но он **не production-ready** вопреки прежним записям в worklog. Открытые implementation gaps, найденные при ревью:

| Gap | Где | Решение-якорь |
|-----|-----|---------------|
| 🔴 IDOR: `user_id` из тела запроса без auth | `backend/app/api/routes/ai.py`, `schemas/ai.py` | A.1 |
| 🟡 use-before-assignment `trace` | `backend/app/services/conversational/chat_service.py` | — |
| 🟡 логирование контента (`message[:80]`, `query[:120]`) | `chat_service.py`, `retrieval_service.py` | privacy NFR |
| 🟡 transient-кэш per-book без TTL/consent | `retrieval_service.py` | B.3 |
| 🟡 localStorage как источник истории | `frontend/app/chat/page.tsx` | D.4, A.1 |
| 🟡 нет маркировки уровня знания источника | `retrieval_service.py`, contract | E.1 |

## Integrity Workstream — порядок реализации (E.1 → E.3 → E.2)

Реализует P1–P3 / NFR E.1–E.3. Порядок обязателен (см. [plan.md](plan.md)).

### Slice 1 — E.1 Честность глубины знания + A.1 auth (СНАЧАЛА)
- [ ] A.1: убрать `user_id` из `ConversationalChatRequest`; брать из `Depends(get_current_user)`; 401 для неаутентифицированных; `db` обязателен.
- [ ] Fix bug: определить `trace` до использования в `chat_service.py`.
- [ ] Privacy: убрать логирование контента (`message[:80]`, `query[:120]`).
- [ ] E.1: enum уровня знания на каждом источнике — `personal_read` / `personal_owned` / `ondemand` / `metadata_only`; расширить `RetrievalHit.source` и контракт `sources[]`.
- [ ] System prompt: не использовать «компаньонский» тон для `ondemand`/`metadata_only`.
- [ ] Frontend: бейдж уровня на карточке источника; убрать localStorage как источник истины (D.4).
- [ ] Тесты: переписать `tests/test_ai_api.py` conversational под A.1 (auth-scoped, без `user_id` в теле); тест что источник без артефакта не помечается `personal_read`.

### Slice 2 — E.3 Быстрый путь не наказывается (frontend)
- [ ] Persistent sidebar/command + `Ctrl+K` фасетный поиск мимо разговора.
- [ ] Intent routing: known-item → прямая карточка без полного tool-loop.
- [ ] Каталог/`/me/search` остаются first-class роутами (D.1).

### Slice 3 — E.2 Полифония (вместе с cross-book синтезом, Phase 3)
- [ ] `retrieve_chunks(cross_book=true)` (B.4, max_books=5) возвращает «голос → книга/автор → локатор → фрагмент»; запрет синтеза без ≥2 атрибутированных источников.
- [ ] System prompt «модератор спора»; frontend рендер расхождений.
- [ ] Тест: cross-book-ответ без атрибуции отклоняется.

## Phase 0: Alignment & Foundation (1-2 weeks)

**Goal**: Get the project aligned on the new AI-first vision. Basic chat works with personal context. No regressions.

**Constitution gate**: Re-check after this phase (local-first, vertical slices, persisted truth, contracts/tests, simplicity/observability).

### Tasks
- [ ] Audit remaining key specs using /spec-evolution + /khome-review (e.g. 003-reader, 001-ingestion, 007, 010, 013-020 cluster). Add "Evolution for Conversational Core (spec 022)" sections where relevant. Update deps/skills references. (See prior audits of 006/012/021 as model.)
- [ ] Update high-level docs if gaps: `docs/roadmap.md`, `docs/vision.md` (cross-check), main architecture.md.
- [ ] Prototype basic conversational backend:
  - Skeleton `backend/app/services/conversational/` (chat_service.py, retrieval_service.py stub, memory_service.py stub).
  - 1-2 minimal tools: `search_personal_context` (reuse existing 012/personal), simple "echo + recall" using current semantic/personal.
  - Wire a basic `/chat` or internal endpoint that accepts query + user context and returns response + sources.
- [ ] Quickstart: Local chat UI stub (or reuse existing AI chat surface temporarily) + backend endpoint. Document in `specs/022-conversational-core/quickstart.md`.
- [ ] Smoke test: Chat can recall from personal context (notes/highlights/opened books) with citations. No breakage in reader/catalog/ingestion.
- [ ] Update existing code/docs/comments with "per 022" references where the conversational lens applies.
- [ ] Constitution re-check + manual smoke. Update this tasks.md with status.
- [ ] Light tracking: worklog entry + optional jsonl note for the phase.

**Exit criteria**: Basic chat surface exists, personal context is highest priority in responses, everything pushes cleanly, gates pass.

## Phase 1: Core Conversational Backend + Tools (3-4 weeks)

**Goal**: Hierarchical retrieval (personal first → coarse → on-demand), on-demand materialization for unread, agentic tool use, memory injection, observability. Evolve existing layers.

**Integration notes**: Evolve semantic (006) per prior audit; reader (021+) as tool surface; personal artifacts as Level 0.

### Retrieval & On-Demand
- [ ] Implement `retrieval_service.py`:
  - `_get_personal_hits` (Level 0 — highest priority, boost notes/highlights/history).
  - `_coarse_book_search` (Level 1 — book-level vectors over 600k, reuse/evolve semantic.py + pgvector).
  - `_ensure_chunks_for_books` + on-demand pipeline (fetch from storage_roots via Library Connector, chunk with improved `build_search_segments`, embed, conversation-hot cache).
  - `_fine_chunk_retrieval`, merge/rerank.
  - Caching tiers: conversation-hot (ephemeral), user-warm, promote to personal permanent only on consent.
- [ ] On-demand materialization (reuse/adapt personal_content logic, per /on-demand-materialization skill). Temp cache in `data/conversation-caches/`. Tests for fetch+chunk+embed flow on unread books.
- [ ] Cost/latency observability: per-turn traces (num books touched, chunks injected, on-demand count, est tokens, time). Metrics in chat responses (internal).

### Tools & Agent Loop
- [ ] Define tool schemas (per [contracts/chat-tools.md](contracts/chat-tools.md), A.2 — 4 orthogonal tools):
  - `search_personal_context` (Level 0)
  - `search_library` (Level 1, coarse; themes/moods via params)
  - `retrieve_chunks(book_ids, query, limit, cross_book?, depth?)` (Level 2; absorbs synthesis)
  - `suggest_action(type, ...)` (generalizes open_passage/open_book/create_note/highlight/add_to_selection)
  - Migrate away from prior 6-tool sketch (`synthesize_across_books`, `get_book_metadata` folded into params).
- [ ] Evolve `ai.py` / new `chat_service.py` to agentic loop: tool calling (Ollama compatible), parallel where safe, result summarization before final LLM, graceful degradation.
- [ ] Memory injection: personal context + recent conv history into prompts. Long-term recall basics.
- [ ] Evolve existing:
  - semantic.py: personal boost, on-demand hooks.
  - personal_content.py: expose for tools.
  - Ingestion: better summaries for coarse Level 1 (per /knowledge-prep).
- [ ] Tests: characterization for key flows (mood rec + personal + suggest open; deep dive on unread with citations). Golden retrieval sets (personal priority + on-demand). On-demand unit tests. LLM-as-judge for citation faithfulness (light).

**Exit criteria**: Chat can do personal recall + on-demand deep dive on unread books, return cited sources + suggested reader actions. Cost-aware (no full corpus). Gates + human smoke pass.

## Phase 2: Chat Frontend + Reader Integration (2-3 weeks)

**Goal**: Chat as primary surface. Evolutionary repositioning of catalog/reader as tools. Seamless handoff.

### Frontend
- [ ] New `frontend/app/chat/` (or evolve existing AI surfaces): main page as chat, persistent + contextual library access (sidebar or summonable).
- [ ] Components: `ChatInterface`, `Message`, `SuggestedActions` (render/execute: open_passage with locator+conv context, create_note, etc.).
- [ ] Tool results UI (e.g. book suggestions from search_library link to catalog or suggest open).
- [ ] Loading states for on-demand ( "thinking deeper..." ).
- [ ] Onboarding: examples from vision (mood/light/cosmic, "I saw something similar", Nietzsche discussion). Progressive disclosure to chat-first.

### Reader Integration (tight loop)
- [ ] "Discuss with AI" entrypoint from reader (pass current locator, notes, conv context if any).
- [ ] Seamless handoff back: reader receives actions with preserved conversation context.
- [ ] Characterization tests for flows (chat → reader → back with context).
- [ ] Evolve reader specs (021 cluster) with "as supporting tool for companion" notes if not already done.

**Exit criteria**: User can stay in chat for most interaction; dip into reader naturally via suggestions. Existing UIs still work. Full conversational loop with citations and actions. No UX drift.

## Phase 3: Advanced Features & Polish (ongoing)

**Goal**: Rich memory, cost-aware cross-book synthesis, agentic depth, full eval, scale optimizations. Production-ready on 600k+.

- [ ] Memory layer: full conv history + personal profile building; long-term recall across sessions. UI for memory if needed.
- [ ] Synthesis: implement staged strategy per cost research (`research/cost-cross-book-synthesis.md`): retrieval-time default (in-prompt), targeted on-demand clustering (tool with depth), selective precompute only for personal engaged + small canon (lazy, consent-based backfill worker).
- [ ] Richer agentic tools + recovery (thematic links, mood recs, parallel calls).
- [ ] Eval framework (per /evaluation-and-testing):
  - Retrieval quality (personal boost, on-demand faithfulness).
  - Citation accuracy (LLM-as-judge + human).
  - Cost/latency benchmarks (per-turn).
  - Human eval for synthesis/UX/companion "feel".
  - Golden sets + regression for conversational flows.
- [ ] Scale: optimize on-demand (parallel, better chunking), caching, embeddings backfill for frequent/personal. Context window management for small models (qwen3.5:4b baseline).
- [ ] Further evolution: semantic to full agentic multi-stage; ingestion for idea extraction; personalization feeds memory.
- [ ] Polish: cost indicators (internal), advanced memory views, inline AI hints in reader (if value > cost), onboarding refinement.
- [ ] Full human + automated evals. Production readiness on real library scale.

**Exit criteria**: Companion handles complex multi-turn cross-book with citations and personal memory shining. Measurable quality/cost. All new work passes /khome-review + vision alignment. Existing surfaces enhanced as tools.

## Cross-Cutting & Tracking

- **Skills to load on relevant work**: /aristotle (vision guardian), /khome-review (comprehensive reviewer), /retrieval-design, /synthesis-strategy, /on-demand-materialization, /ai-companion-ux, /frontend-evolution, /conversational-memory, /knowledge-prep, /tool-calling-reliability, /evaluation-and-testing, /spec-evolution.
- **Quality gates** (always for code changes): `task version:check`, backend:lint, frontend:lint, relevant tests, release:check where applicable.
- **Session discipline** (per docs/process.md): quality gates → update tracking (worklog + this file or light jsonl) → commit → `git pull --rebase` → `git push` → verify "up to date" → handoff note in worklog (use the template: Tier, focus, decisions, next, artifacts, gates, skills to load next).
- **Beads (light)**: Use for large sub-epics if visibility helps (e.g. one bead per phase). Prefer worklog + this tasks.md for day-to-day. jsonl as fallback source of truth.
- **Risks / open** (carry from plan): scale/latency of on-demand, quality of citations from unread, UX chat-vs-reader drift, local model limits, cost creep. Mitigate with observability + evals.
- **Dependencies**: Existing ingestion/personal/semantic/reader, Ollama, pgvector, skills.

## Status & Next

- [ ] Phase 0 start (after this tasks.md is reviewed/claimed).
- Update this file as work progresses (mark items, add sub-bullets).
- After each phase: constitution re-check, push, worklog handoff, update roadmap if needed.

**Success**: User spends majority time in chat; library feels like talking to a wise companion who knows the books deeply (including unread via on-demand) and remembers the user's personal context. Responsive + economical at 600k+ scale. All work strengthens the conversational experience.

---

*This tasks.md was generated from plan.md per the ordered list and 022-plan tracking. Evolved for the lightweight solo+AI process.*