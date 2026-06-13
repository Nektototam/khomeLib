# Implementation Plan: Conversational Core — AI Knowledge Companion

**Branch**: `[022-conversational-core]` | **Date**: 2026-06 | **Spec**: [spec.md](spec.md)

**Input**: Guiding spec 022, updated vision.md, architecture-ai-conversational.md, project skills (aristotle, khome-review, etc.), prior audits of 006/012/021/etc.

## Summary

This plan outlines the phased implementation of the AI-first conversational core for Аристотель. The library (600k+ books) becomes the private knowledge base; the primary interface is natural conversation with a wise companion that provides deep, cited, context-aware responses (including from unread books via on-demand), uses personal context (notes, highlights, history) as highest priority, and treats reader/catalog as supporting tools.

Key shifts from prior (library-first):
- Chat primary (evolutionary: existing UIs repositioned as tools via suggested actions).
- Hierarchical/agentic retrieval (personal first → coarse book → on-demand chunks).
- On-demand materialization + cost-aware synthesis.
- All future work evaluated via "how does this strengthen the conversational companion experience?"

Phases prioritize quick wins for chat as surface, then backend foundations, then advanced features. Use incremental evolution of existing (e.g., semantic 006 evolves to support tools; reader 021 as tool integration).

## Technical Context

**Language/Version**: Python 3.13 / FastAPI backend, Next.js 16 / TS frontend, pgvector, Ollama (local models).

**Primary Dependencies**: Existing ingestion (content_items, personal artifacts), semantic layer (006), reader (021+), auth/personalization (011/012).

**Storage**: NAS/storage roots for originals; personal copies for user-engaged full-text + chunks; pgvector for embeddings (book-level precomputed, chunks on-demand/personal).

**Testing**: Characterization tests (like 021), golden sets for retrieval (personal + on-demand), LLM-as-judge for faithfulness/citations, human eval for synthesis/UX, cost/latency benchmarks. No full e2e initially due to scale.

**Target Platform**: Local NAS deployment, browser chat + reader.

**Project Type**: Backend-heavy for retrieval/tools/memory; frontend evolution for chat-primary UI.

**Performance Goals**: Responsive chat turns (< few sec); on-demand chunking only for relevant (not whole corpus); aggressive caching (conversation hot, user warm, personal permanent).

**Constraints**: 600k+ scale (no naive full RAG); local/privacy-first (no cloud); deep access to any book (on-demand from storage roots); explainability (citations + locators); cost-aware (staged retrieval/synthesis).

**Scale/Scope**: Vertical slices: chat backend + tools (Phase 1), UI chat surface + reader integration (Phase 2), advanced memory/synthesis/eval (Phase 3). Existing (ingestion, reader, catalog) continue in parallel but reprioritized.

## Constitution Check

*GATE: Must pass before Phase 0. Re-check after each major phase.*

- **I. Local-First and Privacy-First — ✅ PASS**: All core (retrieval, memory, chat) local; on NAS; personal data stays with user. No mandatory external services.

- **II. Vertical Slices over Layer-Only Work — ✅ PASS**: Each phase delivers user-visible conversational value (e.g., basic chat with personal recall; then tool integration; then deep synthesis). Ties backend (tools, on-demand) + frontend (chat UI, actions) + existing (reader as tool).

- **III. Persisted Ingestion Truth — ✅ PASS**: Builds on existing content_items, personal artifacts, ingestion pipeline. New: on-demand chunks from originals when AI "touches" a book; personal context (notes) as first-class persisted signals.

- **IV. Contract-Driven, Test-Backed Delivery — ✅ PASS**: Define tool contracts, chat-reader integration APIs, retrieval interfaces. Characterization tests for flows (e.g., "chat suggests open passage" preserves context). Golden datasets for retrieval quality. Manual smoke for conversational UX.

- **V. Simplicity, Observability, and Evolutionary Design — ✅ PASS**: Start simple (chat + basic personal recall tool using existing semantic/personal search); evolve to agentic (multi-tool, on-demand). Observability: retrieval traces, citation sources, cost metrics per turn. No over-engineering upfront.

**Post-design re-check**: Plan aligns; no violations. Evolutionary (leverages 006/012/021 etc.); vertical (chat experience slices); local/privacy (core).

## Project Structure

### Documentation (this feature)

```text
specs/022-conversational-core/
├── spec.md (guiding, done)
├── plan.md (this)
├── tasks.md (detailed, generated from this)
├── research/
│   └── cost-cross-book-synthesis.md (completed: item 4 of ordered list; retrieval-time default + staged escalation; see /synthesis-strategy)
└── research.md (if needed for other topics)
├── data-model.md (retrieval/memory contracts)
├── quickstart.md (dev flow for chat prototype)
├── contracts/
│   └── chat-tools.md (tool schemas)
│   └── chat-reader-integration.md (actions, context passing)
└── checklists/
    └── vision-alignment.md (for PRs/specs)
```

### New/Changed Code (high-level)

**Backend** (app/services/):
- conversational/ (new): chat_service.py (orchestrates tools, memory, synthesis), retrieval_service.py (hierarchical: personal first, then coarse, on-demand), memory_service.py (personal context + conv history), tool_schemas.py (search_personal, retrieve_chunks, etc.).
- Evolve: semantic.py (add personal boost, on-demand hooks), personal_content.py (expose for tools), ai.py (use new conversational backend).

**Frontend** (app/):
- chat/ (new primary): page.tsx, components/ChatInterface.tsx (main surface), Message.tsx, SuggestedActions.tsx.
- Evolve: reader/ (add "discuss with AI" from current position, receive actions), catalog/ (reposition as tool, e.g., search from chat), layout (chat as default/home, sidebar for library access).

**Shared**:
- lib/api/ (new chat endpoints, tool contracts).
- types/ (Conversation, ToolCall, SuggestedAction).

**Tests**:
- backend: tests/test_conversational_*.py (characterization for flows, retrieval with personal priority).
- frontend: tests/integration/chat-*.spec.ts (flows with reader handoff).
- Golden datasets in data/ for eval.

**Infra/Other**:
- Evolve ingestion for better summaries (for coarse).
- Add conversation cache (temp for on-demand).
- Metrics: retrieval traces, citation sources, cost per turn.

No changes to core storage model (lazy full-text, personal artifacts).

## Phases

### Phase 0: Alignment & Foundation (1-2 weeks)

- Audit/evolve remaining specs (use /spec-evolution + /khome-review; e.g., 003-reader, 001-ingestion, etc. as in prior audits).
- Update docs/roadmap.md, vision.md (if gaps), architecture.md (confirm).
- Prototype basic chat backend (echo + simple personal recall tool using existing 012/personal search).
- Quickstart: local chat UI stub + backend endpoint.
- Checkpoint: All work now references 022; basic chat works with personal context; no regressions in existing (reader etc.).

**Tasks** (high-level; see tasks.md):
- [ ] Audit 003,001,007 etc. (sub-issue).
- [ ] Basic conversational backend skeleton + 1-2 tools.
- [ ] Update existing code comments/docs with "per 022".
- [ ] Smoke: chat asks about personal book, gets recall + citation.

**Constitution gate**: PASS (as above).

### Phase 1: Core Conversational Backend + Tools (3-4 weeks)

- Full retrieval_service: hierarchical (personal first, coarse, on-demand).
- Memory: basic personal context injection + conv history.
- Tool schemas: search_personal, retrieve_chunks (on-demand), get_book_metadata, etc. (per architecture).
- AI integration: evolve ai.py / chat to use new backend (agentic loop, parallel tools).
- On-demand materialization: fetch/chunk/embed/cache for unread (reuse personal logic; temp cache; promote flow).
- Observability: traces, sources, cost per turn.
- Tests: characterization for flows (e.g., "mood rec + personal recall + suggest open"), retrieval evals (personal boost), on-demand tests.

**Integration with existing**:
- Semantic 006: evolve to support (add personal boost, on-demand hooks; see prior audit).
- Personal 012/011: use as tools + boost.
- Reader 021+: add "discuss" entrypoint, receive actions.

**Tasks**:
- [ ] retrieval_service impl (sub).
- [ ] on-demand pipeline (sub, with /on-demand-materialization).
- [ ] tool schemas + agent loop.
- [ ] memory injection.
- [ ] Evolve 006/012 per audits.
- [ ] Backend tests + golden sets.

**Checkpoint**: Chat can do personal recall, on-demand deep dive on unread, return cited sources, suggest reader action. Cost-aware (no full corpus).

### Phase 2: Chat Frontend + Reader Integration (2-3 weeks)

- Primary chat UI: home is chat; persistent + contextual library access.
- Suggested actions: render/execute (open_passage with locator + conv context, create_note, etc.).
- Reader integration: "discuss this" from reader (pass current locator/notes/conv context); seamless handoff back.
- Evolutionary: keep catalog/reader/admin; make discoverable from chat (e.g., "search catalog" tool result links to catalog view).
- Onboarding: examples from vision (mood, intertextual, deep discuss); guidance to chat-first.
- Polish: context preservation, loading states for on-demand.

**Tasks**:
- [ ] Chat UI + actions (sub, per /ai-companion-ux + /frontend-evolution).
- [ ] Reader "discuss" + action handling.
- [ ] Tool results UI (e.g., book suggestions).
- [ ] E2e flows tests (chat → reader → back).
- [ ] Update 021/reader specs per audit if needed.

**Checkpoint**: Full conversational loop with reader as tool; user can stay in chat or dip into reader naturally. Existing UIs still work.

### Phase 3: Advanced Features & Polish (ongoing, 4+ weeks)

- Memory: full conv + personal profile; long-term recall.
- Synthesis: cost-aware cross-book (retrieval-time default per detailed evaluation in research/cost-cross-book-synthesis.md; targeted on explicit signal via tool with depth param; selective precompute only for personal engaged + core canon; per /synthesis-strategy + /retrieval-design + /aristotle).
- Agentic: richer tools (thematic links, mood recs), parallel, recovery.
- Eval: full suite (retrieval with personal, faithfulness, cost, human for synthesis/UX; per /evaluation-and-testing).
- Scale: optimize on-demand, caching, embeddings backfill for personal/frequent.
- Evolve more: semantic to agentic multi-stage; ingestion for better summaries; personalization feeds memory.
- UX: inline AI in reader?, advanced memory UI, cost indicators (internal).

**Tasks**:
- [ ] Memory enhancements (sub).
- [ ] Synthesis impl (sub).
- [ ] Eval framework + benchmarks.
- [ ] Evolve 006/others per prior audits.
- [ ] Full human + automated evals.

**Checkpoint**: Companion handles complex multi-turn, cross-book with citations, personal memory shines; measurable quality/cost; production-ready on scale.

## Dependencies & Risks

**Deps**:
- Existing: ingestion pipeline (for KB), personal artifacts (012/011), semantic (006), reader (021+), auth.
- New: 022, architecture doc.
- Skills: all listed for guidance.

**Risks & Mitigations**:
- Scale (on-demand latency): Mitigate with aggressive caching (conversation hot, user warm), parallel tools, summarization.
- Quality (citations from unread): On-demand + faithfulness evals + human review.
- UX drift (chat vs reader): Characterization tests for flows; /frontend-evolution guidance.
- Cost (synthesis): Staged (retrieval-time default + explicit escalation only); detailed analysis + recommendations in research/cost-cross-book-synthesis.md (grounded in qwen3.5:4b, paragraph chunks, current ai.py baseline); /synthesis-strategy + /evaluation-and-testing.
- Existing work: Evolutionary approach; audits ensure no waste (e.g., reader as tool).
- Local models (Ollama): Fallbacks, cost metrics.

## Open Questions (from spec + plan)

> **Разрешено при ревью проектирования (2026-06):** блоки A–E зафиксированы в [spec.md → Design Decisions Log](spec.md). Ниже остаются только сугубо имплементационные детали; концептуальные вопросы (набор инструментов, хранилище памяти, главная навигация, глубина inline-AI, синтез) уже закрыты.

- Metrics thresholds (e.g., P95 latency for on-demand).
- Exact mobile layout for chat-primary shell.

## Integrity Workstream — защита тезиса «библиотека как собеседник» (E.1→E.3→E.2)

Этот поток реализует продуктовые принципы P1–P3 и NFR E.1–E.3 из spec. Порядок обязателен и следует принципу P3 (ценность доказывается на ядре раньше дорогого синтеза):

**E.1 — Честность глубины знания (первым, дёшево, Phase 1–2).**
- Backend: нормализовать enum уровня знания на каждом источнике `sources[]`: `personal_read` (L0 + аннотации), `personal_owned` (L0 без аннотаций), `ondemand` (L2), `metadata_only` (L1). Расширить `RetrievalHit.source`. Часть контракта [chat-api.md](contracts/chat-api.md).
- System prompt: не использовать уверенный «компаньонский» тон для `ondemand`/`metadata_only`.
- Frontend: бейдж уровня на карточке источника («Читали вместе» / «Нашёл для вас» / «По описанию»).
- Тест-контракт: источник без личного артефакта никогда не помечается `personal_read`; `metadata_only` без `locator` не даёт дословных цитат.

**E.3 — Быстрый путь не наказывается (параллельно E.1, преимущественно frontend, Phase 2).**
- Frontend: persistent sidebar/командная строка с мгновенным доступом к каталогу и `/me/search`; глобальный шорткат (`Ctrl+K`) открывает фасетный поиск мимо разговора.
- Роутинг интента (дёшево): known-item → прямая карточка-результат без полного tool-loop (UX + экономия токенов).
- Каталог/фасеты остаются first-class роутами (согласуется с D.1).

**E.2 — Полифония вместо гомогенизации (последним, вместе с cross-book синтезом, Phase 3).**
- Контракт: в cross-book-режиме (`retrieve_chunks(cross_book=true)`, B.4) ответ обязан вернуть структуру «голос → книга/автор → локатор → фрагмент»; запрет синтеза без ≥2 атрибутированных источников ([chat-tools.md](contracts/chat-tools.md)).
- System prompt: «модератор спора авторов» — показывать расхождения, не усреднять.
- Frontend: рендер синтеза как атрибутированные блоки + секция «где авторы расходятся».
- Тест-контракт: cross-book-ответ без атрибуции (нет book_id/locator) → отклоняется валидацией.

Обоснование порядка: E.1 дёшев и закрывает главную брешь (имитация понимания); E.3 — фронтенд, снижает UX-риск chat-first, не трогая retrieval; E.2 — самое содержательное, завязано на cross-book-режим, который и так идёт позже (P3).

**Resolved by cost evaluation (research/cost-cross-book-synthesis.md)**:
- Default synthesis strategy: retrieval-time (in-prompt over retrieved passages + personal context) for the majority of cross-book value (mood recs, "similar thought" selections, most discussions) at marginal extra cost.
- Escalation: targeted via dedicated tool (synthesize_across_books(..., depth=light|medium|deep)); precompute selective/lazy/consent only (personal + small canon).
- Cost is acceptable and controllable; no global precompute ever. See the research doc for token/latency estimates, current grounding (ai.py light metadata baseline), and concrete recommendations.

## Success Criteria (beyond spec)

- User spends majority time in chat; library "feels" like talking to companion.
- Accurate citations + deep analysis (incl. unread) with personal context.
- Natural chat ↔ reader transitions.
- Responsive + economical on 600k+ (benchmarks).
- All new work passes /khome-review + vision alignment.
- Existing (reader etc.) enhanced as tools, no breakage.

**Next**: Generate tasks.md from this plan (use /spec-evolution for structure). Start Phase 0.

**Gates**: Each phase ends with constitution re-check, manual smoke, tests green, push.
