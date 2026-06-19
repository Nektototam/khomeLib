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

**Honest status (2026-06-15):** Phase 0–2 реализованы в `backend/app/services/conversational/` и `frontend/components/app/chat-experience.tsx`. Код функционален и проходит конверсационные тесты, но **еще не production-ready** — остаются gaps Phase 3 (evals, true async streaming, embeddings-based chunk retrieval).

Исправленные на этой итерации gaps:

| Gap | Где | Решение-якорь | Статус |
|-----|-----|---------------|--------|
| IDOR: `user_id` из тела запроса | `backend/app/api/routes/ai.py` | A.1 | ✅ исправлено |
| `db: DbSession = None` в новых endpoints | `backend/app/api/routes/ai.py` | A.1 / контракт | ✅ исправлено |
| Backend lint errors (I001, F401, F811, B004, E501) | conversational модули, `schemas/ai.py`, `models/conversation.py` | quality gates | ✅ исправлено |
| use-before-assignment `trace` | `chat_service.py` | — | ✅ исправлено |
| localStorage как источник истории | `frontend/app/chat/page.tsx` | D.4 | ✅ исправлено |
| transient-кэш без TTL/consent | `retrieval_service.py` | B.3 | ✅ исправлено (conversation cache + TTL + hash invalidation) |
| маркировка уровня знания источника | `retrieval_service.py`, contract, frontend | E.1 | ✅ исправлено |

Оставшиеся gaps (Phase 3):

| Gap | Где | Решение-якорь | Статус |
|-----|-----|---------------|--------|
| Eval framework (golden sets, LLM-as-judge, faithfulness) | `tests/test_conversational_eval.py` | Phase 3 | ✅ golden tests (attribution, retrieval quality, knowledge level) |
| True async streaming для Ollama (urllib → httpx.AsyncClient) | `llm_client.py` | E.3 / Phase 3 | ✅ httpx.AsyncClient (true per-token streaming) |
| Cost/latency observability dashboards | `metrics.py`, `retrieval_trace` | Phase 3 | ✅ structured TurnMetrics + log emission per turn |
| Embeddings-based on-demand chunk retrieval (сейчас лексический score) | `retrieval_service.py` | B.1–B.4 | ✅ batch embeddings via build_embeddings + cosine_similarity |
| Long-term memory / user profile persistence | `memory_service.py`, `user_profile.py`, `chat_service.py` | C.3 / Phase 3 | ✅ UserProfile model + migration + rebuild/persist/stale logic + prompt injection via `ChatService` |
| Cost-aware cross-book synthesis strategy | `synthesis.py`, `chat_service.py`, `research/cost-cross-book-synthesis.md` | E.2 / Phase 3 | ✅ Staged strategy (Stage 1 in-prompt, Stage 2 on-demand with depth, Stage 3 reserved) + planner tests |
| LLM-as-judge eval framework | `eval.py`, `tests/test_conversational_eval_judges.py` | Phase 3 | ✅ Deterministic MVP judges: citation faithfulness + synthesis quality |
| Scale: parallel on-demand materialization | `retrieval_service.py` | Phase 3 | ✅ `_ensure_chunks_for_books_async` with `asyncio.gather` |
| Scale: context window management | `context_window.py`, `chat_service.py` | Phase 3 | ✅ Priority-based context trimming with token budget |
| Scale: improved chunking | `chunking.py`, `retrieval_service.py` | Phase 3 | ✅ Sentence-aware chunks with overlap and max size |
| Richer agentic tools + recovery | `llm_client.py`, `chat_service.py`, `retrieval_service.py` | Phase 3 | ✅ Parallel tool execution, retry, thematic links, mood search, recovery loop |

## Integrity Workstream — порядок реализации (E.1 → E.3 → E.2)

Реализует P1–P3 / NFR E.1–E.3. Порядок обязателен (см. [plan.md](plan.md)).

### Slice 1 — E.1 Честность глубины знания + A.1 auth ✅
- [x] A.1: убрать `user_id` из `ConversationalChatRequest`; брать из `Depends(get_current_user)`; 401 для неаутентифицированных; `db` обязателен.
- [x] Fix bug: определить `trace` до использования в `chat_service.py`.
- [x] Privacy: убрать логирование контента (`message[:80]`, `query[:120]`).
- [x] E.1: enum уровня знания на каждом источнике — `personal_read` / `personal_owned` / `ondemand` / `metadata_only`; расширить `RetrievalHit.source` и контракт `sources[]`.
- [x] System prompt: не использовать «компаньонский» тон для `ondemand`/`metadata_only`.
- [x] Frontend: бейдж уровня на карточке источника; убрать localStorage как источник истины (D.4).
- [x] Тесты: `tests/test_ai_api.py` conversational под A.1 (auth-scoped, без `user_id` в теле).

### Slice 2 — E.3 Быстрый путь не наказывается (frontend) ✅
- [x] Persistent sidebar/command + `Ctrl+K` фасетный поиск мимо разговора.
- [x] Intent routing: known-item → прямая карточка без полного tool-loop.
- [x] Каталог/`/me/search` остаются first-class роутами (D.1).

### Slice 3 — E.2 Полифония (cross-book синтез) ✅
- [x] `retrieve_chunks(cross_book=true)` (B.4, max_books=5) возвращает «голос → книга/автор → локатор → фрагмент».
- [x] System prompt «модератор спора»; frontend рендер расхождений.
- [x] Тест: cross-book-ответ без атрибуции отклоняется (golden eval in `tests/test_conversational_eval.py`).

## Phase 0: Alignment & Foundation ✅

**Goal**: Get the project aligned on the new AI-first vision. Basic chat works with personal context. No regressions.

**Constitution gate**: Re-check after this phase (local-first, vertical slices, persisted truth, contracts/tests, simplicity/observability).

### Tasks
- [x] Audit remaining key specs using /spec-evolution + /khome-review.
- [x] Update high-level docs if gaps: `docs/roadmap.md`, `docs/vision.md`, main architecture.md.
- [x] Prototype basic conversational backend:
  - Skeleton `backend/app/services/conversational/` (chat_service.py, retrieval_service.py, memory_service.py).
  - Tools: `search_personal_context`, `search_library`, `retrieve_chunks`, `suggest_action`.
  - Wire `/chat` endpoint.
- [x] Quickstart: Local chat UI stub documented in `specs/022-conversational-core/quickstart.md`.
- [x] Smoke test: Chat can recall from personal context.
- [x] Update existing code/docs/comments with "per 022" references.
- [x] Constitution re-check + manual smoke.

**Exit criteria**: Basic chat surface exists, personal context is highest priority in responses, everything pushes cleanly, gates pass.

## Phase 1: Core Conversational Backend + Tools ✅

**Goal**: Hierarchical retrieval (personal first → coarse → on-demand), on-demand materialization for unread, agentic tool use, memory injection, observability.

### Retrieval & On-Demand
- [x] Implement `retrieval_service.py`:
  - `_get_personal_hits` (Level 0 — highest priority, boost notes/highlights/history).
  - `_coarse_book_search` (Level 1 — book-level vectors).
  - `_ensure_chunks_for_books` + on-demand pipeline (fetch from storage roots, chunk, cache).
  - `_fine_chunk_retrieval`, merge/rerank.
  - Caching tiers: conversation-hot (ephemeral), user-warm, promote to personal on consent.
- [x] On-demand materialization in `data/conversation-caches/`.
- [x] Cost/latency observability: per-turn `retrieval_trace`.

### Tools & Agent Loop
- [x] Define 4 orthogonal tool schemas per [contracts/chat-tools.md](contracts/chat-tools.md).
- [x] Agentic loop in `chat_service.py` / `llm_client.py`.
- [x] Memory injection: personal context + recent conv history.
- [x] Evolve existing: semantic boost, personal_content hooks.
- [x] Tests: characterization flows in `tests/test_ai_api.py`.

**Exit criteria**: Chat can do personal recall + on-demand deep dive on unread books, return cited sources + suggested reader actions.

## Phase 2: Chat Frontend + Reader Integration ✅

**Goal**: Chat as primary surface. Evolutionary repositioning of catalog/reader as tools. Seamless handoff.

### Frontend
- [x] `frontend/app/chat/page.tsx` + `frontend/components/app/chat-experience.tsx`.
- [x] Components: messages, sources, suggested actions, voice blocks.
- [x] Tool results UI (book suggestions, open passage).
- [x] Loading states for on-demand.
- [x] Onboarding: `frontend/components/app/chat-onboarding.tsx`.

### Reader Integration (tight loop)
- [x] "Discuss with AI" entrypoint from reader.
- [x] Seamless handoff back with conversation context.
- [x] Characterization tests for flows.

**Exit criteria**: User can stay in chat for most interaction; dip into reader naturally via suggestions.

## Phase 3: Advanced Features & Polish (ongoing)

**Goal**: Rich memory, cost-aware cross-book synthesis, agentic depth, full eval, scale optimizations. Production-ready on 600k+.

- [x] Memory layer: full conv history + long-term recall across sessions.
- [x] `UserProfile` persistence (C.3): model, migration `20260416_0023`, lazy rebuild with 24h stale TTL.
- [x] Integrate `UserProfile` into `ChatService` prompt: top authors/languages/note themes injected as "ДОЛГОСРОЧНЫЙ ПРОФИЛЬ ЧИТАТЕЛЯ".
- [x] Embeddings-based chunk retrieval: `_batch_score_segments()` uses `build_embeddings` + `cosine_similarity` for all chunk scoring; lexical fallback on failure.
- [x] True async streaming: `NativeOllamaAdapter` rewritten with `httpx.AsyncClient` for genuine per-token streaming (no thread-blocking urllib).
- [x] Cost/latency observability: `TurnMetrics` dataclass + `extract_metrics_from_trace` + `log_turn_metrics` structured logging per turn.
- [x] Eval framework (golden tests): `tests/test_conversational_eval.py` — cross-book attribution guard, knowledge level mapping, embedding quality, personal-first priority.
- [x] Synthesis: implement staged strategy per cost research (`research/cost-cross-book-synthesis.md`): retrieval-time default (in-prompt), targeted on-demand clustering (tool with depth). `SynthesisPlanner` + `SynthesisDepth` + integration in `ChatService` + `tests/test_synthesis.py`.
- [x] Stage 3 selective precompute for personal engaged + small canon: `precompute.py` + `app/conversational_precompute.py` CLI + topic clustering with connected components + `tests/test_precompute.py`.
- [x] LLM-as-judge eval (MVP): `eval.py` with deterministic `CitationFaithfulnessJudge` and `SynthesisQualityJudge` + golden tests in `tests/test_conversational_eval_judges.py`.
- [x] Scale: parallel on-demand materialization (`_ensure_chunks_for_books_async` with `asyncio.gather`), improved sentence-aware chunking with overlap (`chunking.py`), context window trimming (`context_window.py`).
- [x] Richer agentic tools + recovery: parallel tool execution with `asyncio.gather`, one-retry recovery, thematic links via `retrieve_thematic_links`, mood parameter in `search_library`, `tests/test_agentic_tools.py`.
- [x] Full LLM-as-judge eval + admin eval UI: `backend/app/services/conversational/llm_judge.py` wrapping `LlmClient` with deterministic `template` fallback, golden dataset in `eval_dataset.py`, `POST /api/v1/admin/eval/conversational`, frontend `/admin/eval`, tests in `tests/test_llm_judge.py` and `tests/test_eval_service.py`.
- [ ] Human eval for synthesis/UX/companion "feel".
- [ ] Further evolution: semantic to full agentic multi-stage; ingestion for idea extraction; personalization feeds memory.
- [ ] Polish: cost indicators (internal), advanced memory views, inline AI hints in reader (if value > cost), onboarding refinement.
- [ ] Full human + automated evals. Production readiness on real library scale.

**Exit criteria**: Companion handles complex multi-turn cross-book with citations and personal memory shining. Measurable quality/cost. All new work passes /khome-review + vision alignment. Existing surfaces enhanced as tools.

## Cross-Cutting & Tracking

- **Skills to load on relevant work**: /aristotle (vision guardian), /khome-review (comprehensive reviewer), /retrieval-design, /synthesis-strategy, /on-demand-materialization, /ai-companion-ux, /frontend-evolution, /conversational-memory, /knowledge-prep, /tool-calling-reliability, /evaluation-and-testing, /spec-evolution.
- **Quality gates** (always for code changes): `task version:check`, backend:lint, frontend:lint, relevant tests, release:check where applicable.
- **Session discipline** (per docs/process.md): quality gates → update tracking (worklog + this file or light jsonl) → commit → `git pull --rebase` → `git push` → verify "up to date" → handoff note in worklog.
- **Beads (light)**: Use for large sub-epics if visibility helps.
- **Risks / open**: scale/latency of on-demand, quality of citations from unread, UX chat-vs-reader drift, local model limits, cost creep. Mitigate with observability + evals.
- **Dependencies**: Existing ingestion/personal/semantic/reader, Ollama, pgvector, skills.

## Status & Next

- [x] Phase 0 — done.
- [x] Phase 1 — done.
- [x] Phase 2 — done.
- [ ] Phase 3 — next focus: eval framework + true async streaming + embeddings-based chunk retrieval.
- Update this file as work progresses.
- After Phase 3 slices: constitution re-check, push, worklog handoff, update roadmap if needed.

**Success**: User spends majority time in chat; library feels like talking to a wise companion who knows the books deeply (including unread via on-demand) and remembers the user's personal context. Responsive + economical at 600k+ scale. All work strengthens the conversational experience.

---

*This tasks.md was generated from plan.md per the ordered list and 022-plan tracking. Evolved for the lightweight solo+AI process.*
