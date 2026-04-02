# Feature Specification: Async scan worker

**Feature Branch**: `[005-async-scan-worker]`  
**Created**: 2026-04-02  
**Status**: Implemented  
**Input**: User description: "На реальной UNC-библиотеке с сотнями гигабайт zip-архивов sync scan слишком прожорлив. Нужен background/async execution path для scan и ingest без поломки admin API."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Запуск большого scan без длинного HTTP запроса (Priority: P1)

Администратор запускает scan для большого `storage_root`, а API быстро возвращает `queued`/`running` job вместо долгого синхронного ожидания завершения всего прохода.

**Why this priority**: На реальной UNC/ZIP библиотеке sync scan держит HTTP-запрос слишком долго и плохо подходит для эксплуатации.

**Independent Test**: `POST /api/v1/admin/scan` для большого источника возвращает ответ быстро, а progress дальше наблюдается через `scan_jobs`.

**Acceptance Scenarios**:

1. **Given** большой `storage_root` на UNC/NAS, **When** администратор запускает `POST /api/v1/admin/scan`, **Then** API быстро возвращает `job_id` и статус `queued` или `running`, не дожидаясь полного завершения обработки.
2. **Given** worker ещё не начал выполнять job, **When** администратор смотрит `GET /api/v1/admin/scan-jobs/{jobId}`, **Then** он видит наблюдаемый queued/running state и сохранённые параметры запуска.

---

### User Story 2 - Наблюдаемость прогресса и частичных результатов (Priority: P1)

Администратор видит, что worker действительно продвигается по большому scan: сколько архивов/файлов обработано, достигнуты ли лимиты, появились ли persisted результаты.

**Why this priority**: Фоновый worker без progress-сигналов превращает ingestion в ещё более непрозрачный чёрный ящик.

**Independent Test**: Во время background scan `scan_job.stats` и `ingest_events` обновляются так, что можно отличить progress от зависания.

**Acceptance Scenarios**:

1. **Given** job выполняется в worker, **When** администратор получает job detail, **Then** stats отражают прогресс обработки (`archivesScanned`, `filesDiscovered`, созданные записи, лимиты, ошибки).
2. **Given** часть файлов уже обработана, **When** администратор открывает ingest events, **Then** он видит частичную трассу даже до финального завершения всего job.

---

### User Story 3 - Контролируемое выполнение тяжёлых scan на реальной библиотеке (Priority: P2)

Оператор может запускать щадящие и полные scan-проходы по одному и тому же API-контракту, используя лимиты и worker execution без переписывания админского сценария.

**Why this priority**: Нужно сохранить уже работающий operational flow (`storage_root` → `admin/scan` → `scan_jobs`) и сделать его масштабируемым.

**Independent Test**: Ограниченный `max_files`/`max_archive_members_per_archive` scan и полный scan используют один и тот же endpoint, но выполняются через background execution.

**Acceptance Scenarios**:

1. **Given** оператор задаёт `max_files` и `max_archive_members_per_archive`, **When** job исполняется через worker, **Then** ограничения сохраняются и отражаются в `scan_job.stats`.
2. **Given** worker недоступен, **When** запускается scan, **Then** система возвращает контролируемую ошибку или явный degraded mode, а не зависает молча.

### Edge Cases

- Что происходит, если worker перезапускается в середине большого scan?
- Как обрабатывать повторный запуск scan для того же `storage_root`, если предыдущий job ещё выполняется?
- Что делать с partially completed job, если Redis доступен, а worker временно нет?
- Как избежать полной потери observability, если ошибка возникает между discovery и persisted ingest events?
- Как ограниченный scan должен маркировать себя в stats, чтобы его не спутали с полным проходом?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Система MUST сохранять существующий admin-facing контракт `POST /api/v1/admin/scan`, `GET /api/v1/admin/scan-jobs`, `GET /api/v1/admin/scan-jobs/{jobId}` и `GET /api/v1/admin/ingest-events`.
- **FR-002**: `POST /api/v1/admin/scan` MUST создавать persisted `scan_job` до начала тяжёлой обработки и возвращать ответ без ожидания полного scan для больших источников.
- **FR-003**: Система MUST исполнять scan/ingest через отдельный worker execution path с Redis-backed orchestration.
- **FR-004**: Worker MUST обновлять `scan_job.status` как минимум по состояниям `queued`, `running`, `completed`, `error`.
- **FR-005**: Worker MUST обновлять `scan_job.stats` инкрементально, чтобы можно было видеть progress до финального завершения job.
- **FR-006**: Система MUST сохранять поддержку ограничителей `max_files` и `max_archive_members_per_archive` в async execution path.
- **FR-007**: Система MUST не ломать уже работающий zip-aware ingestion для archive-backed `fb2`.
- **FR-008**: Система MUST иметь автоматические тесты для enqueue, worker execution happy path и наблюдаемого progress/finish contract.
- **FR-009**: Система SHOULD предотвращать опасные дублирующие full scan для одного и того же `storage_root`, если активный job уже выполняется.
- **FR-010**: Система SHOULD позволять workerized migration без немедленного внедрения всех future stages вроде embeddings и cover extraction.

### Key Entities *(include if feature involves data)*

- **Async Scan Job**: persisted `scan_job`, живущий дольше одного HTTP request lifecycle.
- **Scan Queue Payload**: сериализуемый job payload с `storage_root_ids`, `mode`, лимитами и execution metadata.
- **Worker Progress Snapshot**: инкрементальные `scan_job.stats`, отражающие текущую фазу и объём уже обработанных данных.
- **Workerized Ingest Event Stream**: последовательность `ingest_events`, появляющихся по мере выполнения фонового ingest.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `POST /api/v1/admin/scan` для большого UNC/ZIP источника отвечает быстро и не держит клиент до конца полного прохода.
- **SC-002**: Во время background execution `scan_job` наблюдаемо меняет состояния и stats без потери существующего admin API.
- **SC-003**: Ограниченный smoke scan и более широкий проход работают через один и тот же async contract.
- **SC-004**: Реальный большой scan больше не требует одного длинного sync HTTP lifecycle, чтобы начать обработку архива.

## Assumptions

- Redis уже доступен в dev/runtime окружении и остаётся опорной точкой orchestration.
- Первый async slice может оставить тяжёлую бизнес-логику внутри текущего ingestion service, завернув её в worker execution без полной декомпозиции pipeline.
- Semantic layer и embeddings остаются следующими шагами после стабилизации background scan execution.
- Щадящие scan-лимиты уже полезны и должны сохраниться как operator-facing инструмент даже после worker migration.
