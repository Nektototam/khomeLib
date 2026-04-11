# Feature Specification: Backend Runtime Hardening, Readiness, and Observability

**Feature Branch**: `[017-backend-runtime-hardening]`  
**Created**: 2026-04-11  
**Status**: Implemented  
**Input**: User description: "Третьим шагом refactor roadmap усилить backend как runtime: сделать настоящий readiness, добавить correlation/structured observability и operational hardening для admin/worker paths, не меняя основной продуктовый фокус local-first системы."

## Validation Notes

- Backend health semantics now distinguish lightweight liveness from dependency-aware readiness with machine-readable DB/Redis diagnostics.
- Representative request/admin/worker logs carry correlation context via `request_id` and `job_id` without logging request bodies, query secrets, or content payloads in the hardened scope.
- Admin runtime policy is documented as session-first with explicit Basic fallback only when `KHOMELIB_ADMIN_PASSWORD` is configured for operator bootstrap/recovery scenarios.
- Representative bounded admin contracts are covered for `/api/v1/admin/scan-jobs`, `/api/v1/admin/ingest-events`, and `/api/v1/admin/users`.
- Backend validation passes via targeted hardening tests and the full backend suite: `./.venv/Scripts/python.exe -m pytest tests` → `184 passed, 1 skipped` at implementation time.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Понимать, готов ли backend реально обслуживать запросы (Priority: P1)

Оператор или dev-runtime вызывает liveness/readiness endpoints и получает полезный ответ о реальной готовности backend, а не только формальный `status=ok` без проверки зависимостей.

**Why this priority**: Когда сервис разворачивается с БД, Redis и worker-зависимостями, формально зелёный `/health/ready` почти бесполезен. Реальная readiness — базовая operational практика сегодняшнего дня.

**Independent Test**: Можно независимо проверить нормальный и деградированный сценарии readiness и убедиться, что endpoint отличает живой процесс от реально готового runtime.

**Acceptance Scenarios**:

1. **Given** БД и Redis доступны, **When** оператор вызывает readiness endpoint, **Then** backend сообщает готовность на основе реальных dependency checks.
2. **Given** критичная runtime dependency недоступна, **When** readiness endpoint вызывается, **Then** backend возвращает неготовность с понятным сигналом причины.
3. **Given** процесс backend просто жив, **When** вызывается liveness endpoint, **Then** он остаётся лёгким и не зависит от тяжёлых dependency probes.

---

### User Story 2 - Трассировать запросы и фоновые job’ы через логи (Priority: P1)

Оператор или разработчик видит request/job flow через correlation-aware logging и может быстро сопоставить HTTP request, scan job и worker-side события без ручной археологии по логам.

**Why this priority**: Сейчас logging уже есть, но без correlation story эксплуатация быстро упирается в поиск “какой именно job_id и какой именно запрос это породил”. Это особенно важно для scan/AI/export runtime.

**Independent Test**: Можно независимо выполнить representative API request и representative scan job flow и убедиться, что лог-сообщения содержат согласованные trace/correlation identifiers.

**Acceptance Scenarios**:

1. **Given** пользовательский или admin HTTP request проходит через backend, **When** логируются ключевые события request lifecycle, **Then** они содержат request identifier или эквивалентный correlation signal.
2. **Given** admin request запускает или контролирует background scan job, **When** worker обрабатывает job, **Then** ключевые logs позволяют связать API-side и worker-side события.
3. **Given** runtime error возникает в representative API или worker path, **When** оператор читает logs, **Then** ему доступен structured diagnostic context, а не только голая строка ошибки.

---

### User Story 3 - Усилить operational posture для admin и worker runtime (Priority: P2)

Оператор понимает, какие auth/runtime safeguards действуют для admin и worker surfaces, а backend лучше защищён от неограниченных запросов и слабо диагностируемых сбоев.

**Why this priority**: После cleanup и decomposition проекту нужен слой runtime hardening. Иначе архитектура станет красивее, но эксплуатация останется хрупкой.

**Independent Test**: Можно независимо проверить representative admin/runtime safeguards — например, documented auth mode policy, bounded administrative list/query paths, worker idle diagnostics и operator-facing docs.

**Acceptance Scenarios**:

1. **Given** admin fallback authentication ещё поддерживается, **When** оператор читает runtime docs/config policy, **Then** ему ясно, когда Basic fallback допустим, а когда должен быть отключён.
2. **Given** representative admin/runtime endpoints могут вызываться неаккуратно, **When** backend валидирует или ограничивает запросы, **Then** он избегает бесконтрольной нагрузки и предоставляет понятный contract.
3. **Given** worker runtime уходит в деградированный режим, **When** оператор смотрит readiness/logging/docs, **Then** у него есть практические сигналы для диагностики и восстановления.

---

### Edge Cases

- Should Redis be mandatory for readiness, если часть backend endpoints может быть полезна и без активной очереди worker runtime?
- Как балансировать privacy/local-first принципы и richer observability, чтобы не начать логировать лишнее пользовательское содержимое?
- Какие request identifiers лучше использовать: внутренний UUID, header passthrough или оба варианта?
- Нужно ли включать AI-provider reachability в readiness, если chat provider для некоторых окружений optional?
- Где провести границу между runtime hardening и полноценным metrics/tracing subsystem, чтобы не раздуть scope?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Backend MUST различать lightweight liveness probe и dependency-aware readiness probe.
- **FR-002**: Readiness MUST проверять как минимум те runtime dependencies, без которых agreed backend operating mode считается неготовым.
- **FR-003**: Readiness response SHOULD сообщать machine-readable diagnostic details, достаточные для operator triage без избыточного раскрытия внутренних секретов.
- **FR-004**: Backend MUST иметь request-level or equivalent correlation signal для representative HTTP logs.
- **FR-005**: Worker-facing and scan-job related logs SHOULD использовать совместимый correlation context там, где это practically possible.
- **FR-006**: Logging MUST сохранять privacy-first posture и не логировать чувствительное пользовательское содержимое как часть нового observability layer.
- **FR-007**: Runtime docs MUST описывать operator policy для admin auth modes, readiness interpretation и ключевых worker diagnostics.
- **FR-008**: Representative admin/runtime endpoints MUST оставаться bounded и не должны поощрять unbounded heavy requests.
- **FR-009**: Slice MUST не требовать внедрения полноценной distributed tracing platform или mandatory cloud observability stack.
- **FR-010**: Backend tests MUST покрывать readiness behavior, representative structured logging/correlation behavior там, где это practically testable, и documented runtime hardening assumptions.

### Key Entities *(include if feature involves data)*

- **Liveness Probe**: Лёгкий health endpoint, подтверждающий живой процесс backend.
- **Readiness Probe**: Dependency-aware endpoint, подтверждающий, что backend действительно готов обслуживать agreed runtime workload.
- **Request Correlation ID**: Идентификатор, связывающий связанные HTTP log events между собой.
- **Job Correlation Context**: Контекст, связывающий admin-triggered backend actions и worker-side job logs.
- **Runtime Hardening Policy**: Явно задокументированный набор правил для auth fallback, bounded requests, readiness semantics и logging hygiene.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Liveness и readiness endpoints имеют различающуюся operational семантику и покрыты backend tests.
- **SC-002**: Representative backend request flow и representative scan-job flow можно трассировать по согласованному correlation signal в логах.
- **SC-003**: Runtime documentation содержит отдельные инструкции для healthy readiness, degraded DB/Redis readiness, admin auth fallback policy, и representative worker diagnostics smoke.
- **SC-004**: Representative admin/runtime surfaces в согласованном initial scope используют документированные bounds и имеют regression coverage на эти ограничения.
- **SC-005**: Slice не вводит обязательную внешнюю observability/tracing платформу и не требует cloud-only runtime configuration для базового local-first deployment.

## Assumptions

- Эта фаза идёт после baseline stabilization и service decomposition и опирается на уже более чистые route/service boundaries.
- Для local-first проекта достаточно lightweight observability upgrade: correlation-aware logs, readiness probes и docs, без полноценного OpenTelemetry rollout.
- AI/chat provider reachability может оставаться optional readiness detail, если product не считает cloud/local chat обязательным для базовой готовности каталога и reader функций.
- Runtime hardening в этой фазе сосредоточен на practicality и operator clarity, а не на enterprise-scale platform engineering.
