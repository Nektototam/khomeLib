# Architecture: Conversational Core (AI-First, Evolutionary)

**Date**: 2025-06 (updated with 2026 experiments and decisions)
**Status**: Current baseline for implementation
**Related**: docs/architecture-ai-conversational.md (original), worklog/2025-06.md, specs/022-conversational-core/

## Executive Summary

We are transitioning from a deterministic/technocratic UI (catalog + reader as primary surfaces) to an **AI-centric conversational core**, where chat with "Аристотель" is the primary interface ("new home").

- Chat is the main entry point and ongoing experience.
- The AI orchestrates access to other surfaces (reader, catalog, personal artifacts) as tools.
- Approach is **evolutionary**: chat starts as a separate section; unused legacy surfaces will naturally atrophy over time based on usage statistics (no automatic "withering" code).
- Primary model (as of experiments): `deepseek/deepseek-v4-flash` via OpenRouter.
- Sustainable strategy: provider abstraction + config-driven model selection + client-side orchestration to avoid prompt/model fragility.

Key pattern to port from diagnostic scripts: **native chat + tool loop + streaming final**, with:
- Personal context as highest priority.
- Grounded responses (only on provided context + tool results).
- Exact citations (e.g., `segmentIndex`).
- Structured or clear suggested actions (e.g., `open_passage` with `conversation_context` for seamless return).

## UX Foundations (User-Confirmed)

1. **Chat as the new home**: The landing experience is a dialog. Decisions (continue reading, choose new book, discuss, synthesize ideas) happen in conversation.
2. **AI knows the rest of the system**: Аристотель can invoke or suggest actions in reader, catalog, etc.
3. **Evolutionary transition**: Chat starts as a separate section. Legacy UIs remain functional. Atrophy happens via usage data and manual decisions (no auto-deprecation).
4. **Memory**:
   - Conversational memory: full sessions + summaries/extracts in DB (long-term, searchable).
   - Personal artifacts (notes, highlights): currently in FS; no immediate plan to migrate to DB.
5. **Proactivity**: Moderate (e.g., reminders about unfinished discussions or long-unopened books).
6. **Routing**: Introduce immediately (classification-based on query type/complexity).

## Model Selection & Experiments (Consolidated Results)

### Diagnostic Approach
- Used `scripts/experiment_native_ollama.py` (native `/api/chat`) and `scripts/experiment_openrouter.py` (OpenAI-compatible via OpenRouter).
- Consistent test scenario: personal note (highest priority) + book chunks + synthesis query + tool schemas for `synthesize_across_books` + `open_passage`.
- Focused on: tool reliability, personal context priority, groundedness + exact citations, response quality/depth, latency, streaming UX.

### Key Learnings
- Native Ollama API is more reliable for tool calling on certain local quants than OpenAI-compat layer.
- Stronger models (via OpenRouter) significantly outperform small local quants (esp. e4b) on tool calling and synthesis depth.
- Overly strict "you MUST use tool" language often causes model refusal, empty responses, or lower quality.
- Softer language ("use tool if it helps for better synthesis", "chunks are raw and too many to synthesize manually") + clear few-shot + personal priority emphasis works better.
- `think: true` increases latency without proportional benefit for tool reliability in these tests.
- When tools are used successfully: high-quality, structured, cited synthesis that integrates personal context.
- When no tool: model can still produce decent direct grounded responses if prompt strongly emphasizes personal priority + use of provided chunks + citations.
- Latency on current CPU hardware is high (tens of seconds to minutes per turn); streaming improves perceived UX.
- Model behavior (tool choice, depth, formatting of actions) varies significantly; prompt tuning is model-specific and fragile over time.

### Current Winner
- **Primary**: `deepseek/deepseek-v4-flash` via OpenRouter.
  - Reliable tool calling.
  - Strong synthesis quality.
  - Good integration of personal context + exact citations.
  - Better speed/completeness balance than Qwen3.7-plus in direct comparison (Qwen was slower and shorter).
- **Local fallback**: Ollama native (e.g., gemma4 12b or future local strong model) for simple/fast/private turns.
- **Deprecated/poor performers**: gemma4:e4b (inconsistent tools), gemini-3.1-flash-lite (no tools, weak output), claude-3.5-sonnet (no longer available).

### Winning Baseline Prompt (Locked)
See `scripts/experiment_openrouter.py` (and native counterpart) for the current "WINNING BASELINE PROMPT" section. It includes:
- Clear rules for tool priority (synthesize first for synthesis queries).
- Personal context highest priority.
- Grounded + exact locators.
- Few-shot showing tool-then-final flow.
- Prohibition on raw tool syntax in final text.
- "In any case" clause for deep synthesis even without tool call.

This is the current reference for the conversational layer. Re-validate via diagnostic scripts when evaluating new models. Model-specific overrides should be minimal.

## Architecture (High-Level, UX-Driven)

### Core Principles
- **Chat as primary interface**: Dialog is the main way users interact and make decisions (continue reading, choose book, discuss, synthesize).
- **AI as orchestrator**: Аристотель knows other surfaces and invokes them as tools (reader actions, catalog search, synthesis).
- **Evolutionary**: Chat starts alongside existing UIs. Legacy surfaces remain usable; usage stats inform manual decisions to deprecate or reposition them as "AI-invoked tools".
- **Personal context first**: Always highest priority in context assembly and responses.
- **Grounded + citable**: Only on provided context + tool results; exact locators (segmentIndex etc.).
- **Tool loop + streaming final**: Model decides on tools (e.g., synthesis, open_passage with conversation_context); client handles loop and streams final response.
- **Client-side smarts over prompt hacks**: Context assembly, fallbacks, routing, memory injection happen in code to reduce fragility.
- **Config-driven flexibility**: Model/provider selection in app settings (extend existing `ai_chat_provider`/`ai_chat_model`); easy to add/swap without code changes.
- **Hybrid**: Local (native Ollama) for speed/privacy; OpenRouter (or similar) for quality on complex synthesis/tool-heavy turns.
- **Moderate proactivity**: Based on memory + usage stats (e.g., reminders about unfinished threads); user controls.

### High-Level Components

- **Chat UI** (new primary home; starts as separate section).
- **Conversational Orchestrator** (`conversational/chat_service.py` + assembly):
  - Assembles context (personal + memory + retrieved chunks).
  - Calls LLM Client (with tools).
  - Executes tools / fallbacks.
  - Streams final response + suggested actions.
- **Memory**:
  - Conversational: full sessions + summaries in DB (searchable, long-term).
  - Personal artifacts: FS (current); consider DB migration later for unified retrieval (not immediate).
- **Retrieval** (hierarchical, cost-aware, personal-first):
  - Personal artifacts + conversational memory (Level 0, highest priority).
  - Coarse book-level: metadata FTS + bounded re-rank today; persisted pgvector book embeddings remain a future worker stage.
  - On-demand fine chunks (unread/deep).
- **LLM Client Abstraction** (new, key for sustainability):
  - Providers: NativeOllama (local), OpenAICompatible (OpenRouter etc.), template fallback.
  - Supports: streaming of the **final** answer (tool planning stays non-streaming), tools (adapts format), context injection.
  - Routing: documented as classification-based; current runtime uses a single `ai_chat_provider`.
  - Fallbacks: client-side grounded synthesis if no tool called.
- **Tools** (registered, executable):
  - `synthesize_across_books` (cross-book ideas).
  - `open_passage` (with `conversation_context` for return).
  - Search, reader/catalog actions, etc.
- **Existing Surfaces** (evolutionary tools/targets):
  - Reader (invoked via `open_passage`; returns with updated context).
  - Catalog/Search (tools for discovery).
  - Ingestion/Personal Content (sources + events).
- **Proactivity Engine** (moderate):
  - Background triggers from memory + usage stats.
  - Gentle nudges in chat.

### Data Flow (Typical Turn)

1. User message (in chat).
2. Assemble context: personal (priority) + conversational memory (recent + relevant past) + retrieved chunks.
3. LLM Client call (tools + instructions for priority/grounding/citations).
4. Model: text or tool_calls.
5. Execute tools (or client fallback synthesis).
6. Final LLM generation (streamed) + suggested actions (text or structured).
7. Persist to conversational memory.
8. (Optional) proactive nudge based on state.

**Handoff to Reader/Catalog** (evolutionary):
- `open_passage` carries `conversation_context` (id + summary + memory refs).
- Reader surfaces context; user can return to chat with updates.
- Stats collected for evolutionary decisions.

### LLM Client Details (Based on Decisions)

- **Routing**: Immediate classification (e.g., light model or embedding + rules) on query type (synthesis? personal? action?).
- **Fallbacks**: Client-side grounded synthesis in final prompt if no tool called (using assembled context). "In any case" synthesis instruction in prompts.
- **Streaming + Tools**: Prefer planning turn (decide tools, non-stream or limited) → execute → streaming final generation. Robust to model emitting tool syntax in text.
- **Configuration**: Extend existing (`ai_chat_provider`, `ai_chat_model`, per-provider blocks). Add model profiles + simple routing policy. Best practices: profiles for roles (fast vs strong), easy overrides.
- **Testing**: Diagnostic scripts as primary harness + golden scenarios (tool choice, personal priority, citations, no raw syntax). Orient on best practices for multi-model agents.

### Sustainability & Future-Proofing

- Abstraction + config-driven selection minimizes re-work on model changes.
- Diagnostic scripts enable fast validation of new models (local or via OpenRouter).
- Hybrid reduces risk (local for simple/privacy; cloud for quality).
- Principle-based core prompts + minimal per-model layers.
- Collect usage stats for evolutionary UI decisions and routing tuning.

### Open Questions / Next (from discussion)

- Memory retrieval granularity and update frequency (on-demand vs per logic).
- Exact `conversation_context` shape for handoff + return flow.
- Depth of proactivity rules and user controls.
- When (if ever) to migrate personal artifacts to DB.
- Detailed client interfaces, error handling, observability.
- Initial routing policy details.

This document captures the current baseline. Update as we implement and learn.

## LLM Client Design Decisions (p.3) - Based on User Answers (2025-06)

**Routing (п.1)**: 
- Сразу используем классификацию запроса (по типу/сложности/нужде в синтезе/tool use).
- Простая политика на старте: быстрые/личные/короткие ходы → локальная модель (native Ollama); синтез/сложный tool use / длинный контекст → сильная модель через OpenRouter.
- Классификация может быть лёгкой (эмбеддинг + правила или лёгкая модель).

**Fallback-логика (п.2)**: 
- Пользователь: "не знаю" → ориентируемся на best practices (client-side orchestration).
- Если модель не вызвала инструмент на синтез-запросе — клиент сам собирает контекст (личный + память + чанки) и делает grounded synthesis в финальном промпте (с "в любом случае" инструкцией из победного промпта).
- Это снижает зависимость от того, насколько модель "слушается" промпта.

**Streaming + tool loop одновременно (п.3)**: 
- Пользователь: недостаточно информации о best practices → ориентируемся на распространённую практику в agentic системах.
- Разделяем фазы: Planning turn (модель решает tools, можно не стримить или стримить только reasoning) → выполнение инструментов на клиенте → streaming final generation.
- Это упрощает обработку tool_calls и даёт модели "время подумать".

**Конфигурация (п.4)**: 
- Ориентируемся на best practices + существующий задел в проекте.
- Расширяем `ai_chat_provider`, `ai_chat_model`, per-provider блоки.
- Добавляем model_profiles (fast_local, strong_synthesis и т.д.) + routing_policy.
- Всё через .env / конфиг (позже можно вынести в админку).
- При смене модели: поменять профиль + (опционально) другой промпт/few-shot из `prompts/`.

**Тестируемость (п.5)**: 
- Ориентируемся на best practices.
- Диагностические скрипты (`experiment_*`) остаются основным быстрым способом проверить новую модель на "наш" сценарий перед тем, как разрешить её в настройках.
- Небольшой набор golden-сценариев (tool choice, personal priority, citations, отсутствие сырого синтаксиса).
- Автоматические проверки + (опционально) лёгкий LLM-as-judge.

**Интеграция с остальным**:
- `chat_service.py` работает через клиент + ContextAssembler (память + retrieval + личные артефакты) + ToolExecutor.
- Handoff (п.2) — через инструменты + `conversation_context`.
- Проактивность (п.4) — отдельный сервис, иногда вызывает клиент.
- Существующий код в `ai.py` (провайдеры) — переиспользуем/расширяем.

**Устойчивость**:
- Смена модели = смена в настройках + (опционально) небольшой prompt override + прогон через диагностический скрипт.
- Гибрид снижает риски (локальная для скорости/приватности + OpenRouter для качества).
- Клиентская логика (сборка контекста, fallbacks, orchestration) защищает от prompt/model fragility.

This locks p.3 decisions. The "winning" prompt from experiments is locked in `scripts/experiment_openrouter.py` as baseline (see "WINNING BASELINE PROMPT" section with comments).

**Открытые вопросы по п.3**:
- Детали классификации (лёгкая модель? эвристики + эмбеддинг?).
- Глубина fallback (просто grounded синтез в финальном промпте или ещё один вызов?).
- Точный вид конфига (отдельная секция `llm.profiles` + `llm.routing`?).
- Как именно инжектить память в сообщения (отдельный блок? в system?).
- Стоит ли сразу делать лёгкий routing по типу хода или пока один основной провайдер с возможностью переключения.

Переходим к п.4 (проактивный слой) или есть вопросы/уточнения по п.3? 

Если нужно, могу сразу набросать интерфейс клиента + пример routing. 

(Также обновил worklog с этими решениями для фиксации достижений.)

See also:
- `scripts/experiment_openrouter.py` and native counterpart (winning prompt locked here).
- `docs/architecture-ai-conversational.md` (original retrieval/tools vision).
- `worklog/2025-06.md` (full experiment history).
- Existing `config.py` / `.env.example` (provider foundation to extend).
