# Feature Specification: Backend Baseline Stabilization and API Contract Hardening

**Feature Branch**: `[015-backend-baseline-api-hardening]`  
**Created**: 2026-04-11  
**Status**: Draft  
**Input**: User description: "Первым шагом refactor roadmap стабилизировать backend baseline: вернуть quality gates в зелёное состояние, убрать спорные DI-сигнатуры в роутинге, унифицировать пагинацию и error contract, не меняя публичное поведение продукта по существу."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Работать от зелёного baseline перед следующими рефакторами (Priority: P1)

Разработчик запускает backend validation и получает предсказуемо зелёный baseline без ложных падений от устаревших тестовых ожиданий, style drift и случайных import-проблем.

**Why this priority**: Пока тесты и линтер не зелёные, любой следующий structural refactor смешивает реальные регрессии со старым шумом. Это повышает риск и замедляет весь roadmap.

**Independent Test**: Можно независимо прогнать backend validation suite и подтвердить, что целевой baseline проходит без ручных исключений и без спорных локальных договорённостей.

**Acceptance Scenarios**:

1. **Given** в репозитории обновлена продуктовая версия и накопились устаревшие тестовые ожидания, **When** разработчик запускает backend tests, **Then** suite отражает текущую canonical version policy и проходит без ложного падения на старом значении.
2. **Given** backend-код и миграции содержат накопившийся formatting drift, **When** разработчик запускает agreed lint command, **Then** команда либо проходит успешно, либо область lint coverage зафиксирована и документирована без скрытых исключений.
3. **Given** команда хочет начинать следующий refactor step, **When** она проверяет baseline, **Then** все agreed quality gates известны и воспроизводимы из документации.

---

### User Story 2 - Получать более строгий и единообразный HTTP-контракт (Priority: P1)

Клиент backend API получает единообразные pagination limits и error payloads вместо размазанного набора detail-строк и неограниченных list query parameters.

**Why this priority**: Это самое дешёвое улучшение API discipline перед более глубокой внутренней декомпозицией. Оно сразу снижает риск DoS-like query abuse, делает контракт чище и упрощает frontend/server integration.

**Independent Test**: Можно независимо протестировать representative list endpoints и representative error paths и убедиться, что pagination bounds и unified error schema работают без изменения смысловой логики endpoint’ов.

**Acceptance Scenarios**:

1. **Given** клиент вызывает list endpoint с чрезмерно большим `limit`, **When** backend валидирует запрос, **Then** API отклоняет невалидную пагинацию по общему правилу, а не исполняет потенциально тяжёлый запрос.
2. **Given** бизнес-ошибка или not-found возникает в одном из backend endpoints, **When** endpoint возвращает ошибку, **Then** response shape остаётся единообразным и пригодным для машинного разбора.
3. **Given** несколько list endpoints в backend используют пагинацию, **When** разработчик сравнивает их сигнатуры и контракты, **Then** они опираются на общий reusable pagination surface вместо локально разъехавшихся параметров.

---

### User Story 3 - Использовать строгие route dependencies без ложного `None` (Priority: P2)

Разработчик читает route handlers и видит честные dependency signatures без паттерна `db: DbSession = None` и похожих “должно быть не None, но на всякий случай None”.

**Why this priority**: Сам по себе этот cleanup не меняет продуктовую ценность, но он выравнивает FastAPI layer, улучшает type semantics и упрощает дальнейшие изменения в API-модулях.

**Independent Test**: Можно независимо проверить route modules статически и через smoke/API tests, что dependencies продолжают резолвиться корректно, а сигнатуры больше не подразумевают ложный optional contract.

**Acceptance Scenarios**:

1. **Given** route handler требует DB session или authenticated user dependency, **When** разработчик читает сигнатуру endpoint’а, **Then** dependency объявлена как обязательная, а не как nullable default.
2. **Given** dependency override используется в тестах, **When** backend tests запускаются после cleanup, **Then** override flow продолжает работать без изменения публичного поведения endpoint’ов.

---

### Edge Cases

- Как обращаться с Alembic migrations, если проект хочет зелёный `ruff`, но не все исторические migration files обязательно поддерживать в идеальном style состоянии?
- Какие backend endpoints нужно перевести на unified error schema сразу, а какие допустимо мигрировать постепенно через общие handlers?
- Как сохранить существующие HTTP status codes и тексты сообщений для frontend, если меняется только envelope ошибки?
- Нужно ли одинаково ограничивать pagination и для admin endpoints, и для user-facing catalog endpoints, если у них разный operational profile?
- Как избежать слишком большого diff, если baseline cleanup и HTTP cleanup пересекутся с параллельной feature work?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Система MUST восстановить согласованный backend validation baseline для agreed test и lint commands перед переходом к следующим refactor phases.
- **FR-002**: Backend version-related tests MUST использовать текущий canonical product version policy и не должны зависеть от устаревших hardcoded значений после normal version bumps.
- **FR-003**: Backend lint workflow MUST быть либо зелёным, либо иметь явно задокументированную и минимальную intentional scope policy без скрытых локальных исключений.
- **FR-004**: List-style backend endpoints MUST использовать bounded pagination contract с общими правилами для `limit` и `offset`.
- **FR-005**: Backend MUST иметь reusable pagination surface, пригодный для применения в нескольких route modules без копирования ad hoc параметров.
- **FR-006**: Route handlers SHOULD объявлять FastAPI dependencies как обязательные dependency arguments, а не как nullable defaults, если `None` не является реальным бизнес-контрактом.
- **FR-007**: Error responses для выбранного initial scope MUST использовать единообразную структурированную форму вместо произвольного набора `detail` payloads.
- **FR-008**: Введение unified error schema MUST не менять бизнес-семантику status codes без явного и задокументированного решения.
- **FR-009**: Refactor slice MUST сохранять текущие backend API capabilities и не должен требовать schema migration или изменения доменной логики scan/auth/catalog.
- **FR-010**: Backend tests MUST покрывать как минимум pagination validation, representative structured error path и smoke сохранения dependency resolution после route cleanup.
- **FR-011**: Документация backend validation workflow SHOULD описывать agreed commands и scope lint/test baseline после завершения этой фазы.

### Key Entities *(include if feature involves data)*

- **Backend Validation Baseline**: Канонический набор команд и ожидаемых результатов для backend tests и lint, достаточный для безопасного старта следующего refactor phase.
- **Pagination Params Contract**: Общий reusable контракт list query parameters с ограничениями и сериализацией для route modules.
- **Structured Error Response**: Единообразный JSON envelope для API errors, пригодный для машинного разбора и frontend integration.
- **Route Dependency Signature**: Стандартизированная форма объявления FastAPI dependencies в endpoint handlers без ложной nullable-семантики.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Agreed backend test command проходит без устаревших version-related failures.
- **SC-002**: Agreed backend lint command проходит либо на всём целевом scope, либо на документированном и осознанно ограниченном scope без скрытых красных файлов.
- **SC-003**: Не менее двух representative list endpoints используют общий bounded pagination contract.
- **SC-004**: Не менее двух representative error paths возвращают единый structured error envelope без изменения expected HTTP status code.
- **SC-005**: Route dependency cleanup не ломает существующие backend API tests и dependency overrides в `tests/conftest.py`.

## Assumptions

- Эта фаза сознательно ограничивается baseline stabilization и HTTP/API cleanup и не пытается одновременно решать transaction policy или service decomposition.
- Project team готова принять небольшой API-envelope cleanup, если status codes и смысл ошибок остаются совместимыми с текущим frontend.
- Если исторические Alembic migration files окажутся чрезмерно шумной областью для lint cleanup, проект может явно зафиксировать policy lint coverage вместо бесконечного косметического переписывания history.
- Эта спецификация считается подготовительным step и должна завершиться зелёным, стабильным baseline перед запуском следующей deeper refactor spec.
