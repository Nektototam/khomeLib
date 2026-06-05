# ADR 0004: Platform Baseline, Background Jobs, and Versioning

## Status
Accepted

## Context
Проект вышел из стадии чистого документационного skeleton и уже имеет рабочие backend, worker, database и frontend runtime-контуры. Дальнейшее развитие без явных технологических guardrails приведёт к трём типовым проблемам:

- сползание в самодельные платформенные решения там, где уже есть зрелые библиотеки;
- размытые требования к background jobs и попытки превратить текущий Redis worker в универсальный orchestration framework;
- отсутствие единой дисциплины версионирования для продукта, API, БД, parser logic и AI runtime.

Нужен единый baseline, который фиксирует стек, границы самодельной реализации и правила эволюции background runtime.

## Decision

### 1. Зафиксировать platform baseline

#### Backend/runtime baseline
- Python `3.13.x`;
- `FastAPI`;
- `SQLAlchemy 2` + `Alembic`;
- `psycopg 3`;
- `pydantic-settings`;
- `uvicorn`;
- `uv` как основной Python workflow tool.

#### Data/runtime baseline
- PostgreSQL `17.x` как primary database;
- Redis `7.x` как queue/cache runtime;
- `pgvector` как основной vector backend;
- `Qdrant` допускается как опциональное расширение, но не считается обязательной baseline-зависимостью.

#### Frontend/runtime baseline
- Node.js `22.x`;
- `Next.js 16.x` (updated from original 15; see package.json for exact pinned version);
- `React 19`;
- `TypeScript 5.8`.

#### Frontend UI baseline для следующего редизайна
- `Tailwind CSS`;
- `Radix UI`;
- `shadcn/ui`;
- `react-hook-form`;
- `Zod`;
- `TanStack Table`;
- `Lucide`.

Текущий custom CSS/UI слой может поддерживаться до завершения поэтапной миграции, но новые сложные UI primitives не должны разрабатываться с нуля без архитектурного обоснования.

#### AI/runtime baseline
- `Ollama` как локальный runtime для real semantic/LLM сценариев;
- deterministic local fallback остаётся допустимым для dev/smoke use cases;
- embedding dimensions и vector backend рассматриваются как часть runtime contract, а не как свободно меняемые implementation details.

### 2. Зафиксировать отказ от самодельщины в платформенных слоях

Проект не развивает собственные общие платформенные решения там, где есть зрелые battle-tested альтернативы.

#### Не писать самостоятельно без отдельного ADR
- UI primitives (`dialog`, `popover`, `tabs`, `tooltip`, `dropdown`, `sheet`, focus management, keyboard accessibility);
- form state/validation infrastructure;
- table/grid infrastructure;
- auth framework beyond MVP-level simple auth;
- full-featured task/orchestration framework;
- format rendering engines для `epub` и `pdf`, если доступны зрелые библиотеки.

#### Допустимая собственная реализация
- ingestion pipeline;
- metadata normalization;
- FB2/domain-specific parser and reader logic;
- retrieval, ranking, citation and OPDS domain behavior;
- library-specific workflows, которые не закрываются готовой библиотекой без потери контроля над продуктом.

### 3. Зафиксировать политику по фоновых задачах

На этапе MVP baseline для тяжёлых задач — dedicated Redis-backed worker process, работающий вне lifecycle web request.

#### Разрешённая область применения текущего worker runtime
- `scan`;
- `embedding backfill`;
- `reindex content item/file`;
- bounded background preparation jobs для ingestion/semantic слоя.

#### Явные ограничения
- не использовать `FastAPI BackgroundTasks` для тяжёлых ingest/semantic операций;
- не превращать текущий worker слой в универсальный generic task platform;
- не наращивать самодельные delayed jobs / scheduling / backoff / orchestration без пересмотра стека.

#### Триггеры миграции
Если проекту одновременно требуется несколько из следующих возможностей:
- retries/backoff policy;
- delayed или scheduled jobs;
- более 2–3 независимых очередей;
- richer routing/throttling/concurrency control;
- orchestration между несколькими stage'ами job execution;
- более зрелая observability task runtime,

то целевым путём миграции считается `Dramatiq`, а не дальнейшее развитие собственного Redis worker слоя.

### 4. Зафиксировать политику версионирования

#### Версия продукта
- единый `SemVer` на уровне репозитория и релизов продукта;
- канонический source of truth — корневой `version.json`;
- backend/frontend/runtime artifacts в релизе должны соотноситься с одной продуктовой версией.

#### Version workflow
- `version.json` хранит `productVersion` и декларативные version surface descriptors;
- `task version:set VERSION=...` синхронизирует только product-version surfaces;
- `task version:check` валидирует как sync surfaces, так и validation-only surfaces;
- `task release:check` обязан запускать version validation до backend/frontend quality gate.

#### Версия API
- public JSON API versioning через URL (`/api/v1`);
- OPDS versioning через URL (`/opds/v1`);
- breaking API changes требуют нового major API namespace.

#### Версия схемы БД
- единственный источник истины — `Alembic` revisions;
- каждый продуктовый релиз должен быть совместим с конкретным `alembic head`.

#### Версия parser/extractor logic
- изменения parser behavior должны сопровождаться обновлением `parser_version`;
- parser versioning рассматривается как часть ingest traceability.

#### Версия AI runtime
- provider/model/backend/dimensions должны считаться частью runtime contract;
- изменения этих параметров требуют явной оценки влияния на compatibility, reindex/backfill и search quality.

#### GUI и runtime metadata
- GUI-visible version должна быть производной от синхронизированной продуктовой версии;
- backend runtime metadata и health responses должны позволять сверить фактическую версию процесса с release manifest.

#### Версия контейнерных образов
- для runtime-сервисов использовать pinned image versions;
- `latest` не допускается как целевая политика для reproducible dev/prod-like setup.

## Consequences

### Positive
- проект получает понятный и ограниченный baseline вместо расплывчатого «Python + frontend + worker»;
- снижается риск самодельной платформенной сложности;
- background jobs остаются простыми и управляемыми до реальной потребности в более тяжёлом runtime;
- упрощается будущий UI/UX редизайн за счёт заранее одобренного набора библиотек;
- повышается воспроизводимость окружений и прозрачность runtime contracts.

### Negative
- часть текущих инфраструктурных артефактов потребует follow-up для полного выравнивания с политикой pinned versions;
- добавление новых платформенных зависимостей теперь требует более сознательного архитектурного решения;
- при росте требований к worker runtime придётся планировать миграцию, а не «чуть-чуть дописать ещё одну возможность» в существующую очередь.