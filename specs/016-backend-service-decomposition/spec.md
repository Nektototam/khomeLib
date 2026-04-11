# Feature Specification: Backend Service Decomposition and Transaction Boundary Cleanup

**Feature Branch**: `[016-backend-service-decomposition]`  
**Created**: 2026-04-11  
**Status**: Draft  
**Input**: User description: "Вторым шагом refactor roadmap декомпозировать самые тяжёлые backend service modules и сделать transaction boundaries более явными, не меняя внешний API-контракт и не устраивая большой переписывание scan/ingestion runtime."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Понимать lifecycle scan jobs через меньшие и более явные модули (Priority: P1)

Разработчик работает со scan jobs и может изменять lifecycle, reconciliation и query-path, не прокручивая один перегруженный `admin.py` на тысячу строк и не рискуя задеть неочевидные соседние обязанности.

**Why this priority**: Scan worker/admin lifecycle — одна из самых сложных и самых ценных частей backend. Пока она сконцентрирована в слишком большом модуле, скорость и надёжность изменений ухудшаются.

**Independent Test**: Можно независимо подтвердить, что scan job API и worker lifecycle tests проходят после модульного разрезания `admin.py`, а поведение enqueue/cancel/pause/resume/reconcile остаётся неизменным.

**Acceptance Scenarios**:

1. **Given** разработчику нужно изменить только scan-job reconciliation logic, **When** он открывает service layer, **Then** соответствующий код находится в выделенном submodule с узкой ответственностью.
2. **Given** разработчику нужно изменить только scan-job query/DTO logic, **When** он работает с backend services, **Then** ему не нужно одновременно держать в голове lifecycle transitions и orphan/stale recovery.
3. **Given** existing scan job tests запускаются после рефакторинга, **When** suite завершает работу, **Then** публичное поведение scan job endpoints и worker lifecycle не регрессирует.

---

### User Story 2 - Поддерживать ingestion код по отдельным зонам ответственности (Priority: P1)

Разработчик может работать с discovery, archive handling, extractors, progress/checkpoints и upsert logic как с отдельными модулями, а не как с одним длинным `ingestion.py` со смешанными обязанностями.

**Why this priority**: `ingestion.py` — второй главный candidate на когнитивную перегрузку. Он уже содержит несколько разных уровней логики, которые будут только расти.

**Independent Test**: Можно независимо провести refactor-only перенос функций из `ingestion.py` в подмодули и убедиться, что ingestion-related API/worker tests остаются зелёными без изменения доменных сценариев.

**Acceptance Scenarios**:

1. **Given** разработчику нужно менять archive fast-skip path, **When** он ищет код ingestion, **Then** archive-specific logic находится в своём модуле и не растворена среди extractors и progress persistence.
2. **Given** разработчику нужно менять checkpoint/progress behavior, **When** он читает ingestion layer, **Then** state persistence и heartbeat handling выделены в отдельный понятный модуль.
3. **Given** metadata/text extraction для поддерживаемых форматов остаётся прежней, **When** проходят existing ingestion tests, **Then** поведение extractors не меняется из-за structural refactor.

---

### User Story 3 - Ясно видеть, где проходят транзакционные границы (Priority: P2)

Разработчик может понять, какие backend service functions имеют право коммитить транзакцию, а какие только мутируют state, без необходимости угадывать это по scattered `db.commit()` внутри многих модулей.

**Why this priority**: Даже хороший модульный разрез будет хрупким, если transaction semantics останутся неявными. Ясные transaction boundaries снижают риск частичных коммитов и неожиданных side effects.

**Independent Test**: Можно независимо проверить representative use-cases — auth, scan lifecycle, content export or personalization path — и подтвердить, что transaction boundaries стали более явными без изменения business semantics.

**Acceptance Scenarios**:

1. **Given** сервисная операция состоит из нескольких шагов, **When** разработчик читает use-case код, **Then** понятно, где заканчивается unit of work и кто отвечает за commit/rollback.
2. **Given** исключение возникает в середине representative orchestration path, **When** backend обрабатывает ошибку, **Then** rollback semantics остаются предсказуемыми и проверяемыми тестами.

---

### Edge Cases

- Как разрезать `admin.py`, не дублируя shared helpers и не создавая новую паутину циклических импортов?
- Нужно ли сразу декомпозировать все крупные service modules, или достаточно ограничиться `admin.py` и `ingestion.py` как самыми критичными?
- Как сохранить историю git-blame и читаемость diff, если перенос функций будет большим?
- Как провести transaction-boundary cleanup, не ломая уже существующие rollback paths в `scan_worker.py` и auth/content services?
- Нужно ли вводить formal unit-of-work helper уже на этом этапе, или достаточно зафиксировать policy и провести частичное выравнивание?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Система MUST декомпозировать scan-job related backend services на меньшие submodules с более узкой ответственностью без изменения существующего публичного API-контракта.
- **FR-002**: Система MUST выделить как минимум query/DTO responsibilities и lifecycle/reconciliation responsibilities scan-job слоя в отдельные модули или эквивалентные логические единицы.
- **FR-003**: Система MUST декомпозировать ingestion layer как минимум по зонам discovery/archive handling, extractors, progress/checkpoint handling и file upsert/reconciliation responsibilities.
- **FR-004**: Refactor MUST сохранять текущие scan worker и ingestion business semantics, включая pause/cancel/stale/orphan behavior.
- **FR-005**: Refactor MUST сохранять текущий внешний REST и worker execution contract, включая route payloads, statuses и response semantics.
- **FR-006**: Backend SHOULD иметь явно задокументированное или закодированное правило transaction boundaries для representative orchestration paths.
- **FR-007**: Representative service modules MUST уменьшить размер и когнитивную нагрузку по сравнению с исходными `admin.py` и `ingestion.py`.
- **FR-008**: Refactor MUST не вводить новый background framework, новую очередь или новую storage model в этой фазе.
- **FR-009**: Existing backend tests для scan jobs, worker loop, ingestion и смежных путей MUST оставаться зелёными после structural refactor.
- **FR-010**: Команда SHOULD добавить targeted regression tests для representative transaction/rollback semantics там, где они были неявными или плохо защищёнными.

### Key Entities *(include if feature involves data)*

- **Scan Job Lifecycle Module**: Подмодуль, отвечающий за enqueue/resume/pause/cancel/archive и связанные state transitions.
- **Scan Job Reconciliation Module**: Подмодуль, отвечающий за stale/orphan/duplicate/control reconciliation.
- **Scan Job Query Module**: Подмодуль, отвечающий за list/get/query helpers и DTO mapping.
- **Ingestion Discovery Module**: Подмодуль для filesystem/archive discovery paths.
- **Ingestion Progress Module**: Подмодуль для checkpoints, heartbeat и progress persistence.
- **Transaction Boundary Policy**: Явное правило или helper, определяющий, где backend service use-cases фиксируют транзакцию.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `backend/app/services/admin.py` и `backend/app/services/ingestion.py` перестают быть основными монолитными точками концентрации логики; ключевые обязанности вынесены в подмодули.
- **SC-002**: Existing backend tests для scan jobs, worker и ingestion проходят без изменения публичного API-контракта.
- **SC-003**: Не менее трёх representative service use-cases имеют явно читаемую transaction policy или helper-based boundary.
- **SC-004**: Внутренняя навигация по scan-job и ingestion logic становится быстрее и очевиднее: query, reconciliation, lifecycle и archive/discovery/progress responsibilities читаются как отдельные зоны кода.
- **SC-005**: После рефакторинга не появляется новый runtime framework или новая очередь; эволюция остаётся incremental.

## Assumptions

- Эта фаза идёт после baseline stabilization slice и предполагает зелёные tests/lint на согласованном scope.
- Для снижения риска достаточно фокусироваться на `admin.py` и `ingestion.py` как на двух самых перегруженных service modules; остальные крупные модули могут остаться follow-up работой.
- Проект готов принять временный transitional re-export layer (`__init__` imports или compatibility wrappers), если это поможет сделать перенос кода безопаснее.
- Formal full-blown unit-of-work pattern не обязателен, если явная transaction policy и ограниченный helper решают текущую проблему достаточно надёжно.
