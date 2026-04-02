# Implementation Plan: Semantic layer MVP

## Summary

Построить первый user-visible semantic слой поверх уже существующих persisted `content_texts` и `text_chunks`: фоновые embeddings jobs, semantic search endpoint и retrieval-backed library chat с объяснимыми источниками.

## Goals

- использовать уже сохранённые text artifacts, а не генерировать текст заново на лету;
- построить background embeddings pipeline через worker;
- дать пользователю semantic search по библиотеке;
- улучшить `ai/chat/library`, чтобы он умел возвращать retrieval-backed sources;
- сохранить controlled fallback к metadata-only AI и browse flow.

## Non-goals

- не строить полноценный book-level quoted RAG в этом slice;
- не внедрять сложную prompt orchestration поверх LLM;
- не решать полностью dedupe, reranking и advanced relevance tuning;
- не делать обязательный переход на внешний vector store с первого шага.

## Current baseline

- `content_texts` и `text_chunks` уже сохраняются ingestion pipeline;
- `text_chunks.embedding_status` уже существует и стартует как `pending`;
- `ai/chat/library` и `ai/chat/content-items/{id}` уже есть, но пока опираются в основном на metadata;
- worker/queue infrastructure уже существует для background execution;
- project docs и roadmap уже ожидают `pgvector` / semantic search / retrieval-backed AI.

## Proposed slice structure

### Slice A - Embeddings storage and worker stage
- ввести persisted vector linkage (`chunk_embeddings` или эквивалент);
- выбрать стартовую реализацию vector backend (`pgvector`);
- добавить worker stage для обработки pending chunks;
- обновлять `embedding_status` и observability артефакты.

### Slice B - Semantic retrieval service
- реализовать retrieval поверх ready chunks;
- добавить contract для semantic search результатов;
- встроить filters, top-k и explainable snippets.

### Slice C - AI retrieval integration
- улучшить `ai/chat/library`, чтобы он умел использовать semantic retrieval;
- возвращать `chunk_id`, `source_file_id`, snippet и locator в `sources`;
- оставлять metadata-only fallback, если semantic layer не готов.

### Slice D - Validation and operator usability
- покрыть tests для embeddings, semantic search и fallback behavior;
- обновить docs и quickstart;
- добавить dev-friendly smoke path для ограниченного набора chunks.

## Architectural notes

### Source of truth
- persisted `content_texts` / `text_chunks` остаются canonical source;
- semantic layer не должен читать оригинальные файлы повторно для query-time retrieval.

### Background execution
- embeddings jobs исполняются через worker;
- API запросы поиска/AI не должны инициировать долгий embedding build inline.

### Backend abstraction
- semantic service должен иметь абстрактную границу между:
  - chunk selection and metadata lookup;
  - vector backend operations;
  - AI answer composition.

Это упростит дальнейшую миграцию с `pgvector` на Qdrant, если она понадобится.

## Testing strategy

### Automated
- unit/API tests для semantic search happy path;
- tests для `embedding_status` transitions;
- tests для retrieval-backed `ai/chat/library`;
- degraded-mode tests при отсутствии ready embeddings или vector backend.

### Operational
- локальный smoke path на малом наборе chunks;
- bounded embeddings batch на живых archive-backed данных;
- проверка, что archive-backed content участвует в retrieval несмотря на `is_available = false` для direct download.

## Risks

- embedding provider/API может оказаться самым нестабильным звеном;
- premature optimization relevance может размазать MVP scope;
- неправильная invalidation policy приведёт к устаревшим векторам;
- слишком тесная связка с одним vector backend усложнит будущее развитие.

## Rollout notes

- начать с малого smoke-ready корпуса и bounded worker jobs;
- сохранить metadata fallback во всех user-facing AI surfaces;
- после стабилизации library semantic MVP можно переходить к book-level RAG и richer ranking.
