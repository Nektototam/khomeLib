# Implementation Plan: Async scan worker

## Summary

Перевести выполнение `admin/scan` из текущего synchronous request-time path в Redis-backed worker execution, не ломая существующий admin API и уже работающие persisted сущности (`scan_jobs`, `ingest_events`, `content_items`, `content_files`, `content_texts`, `text_chunks`).

Первый slice не пытается полностью разрезать pipeline на много мелких job types. Вместо этого он выносит текущий `run_basic_scan(...)` за границу HTTP-запроса и добавляет наблюдаемый job lifecycle.

## Goals

- быстро отвечать на `POST /api/v1/admin/scan` без ожидания конца полного scan;
- сохранить текущий request payload и admin-facing endpoints;
- дать оператору наблюдаемый `queued -> running -> completed/error` lifecycle;
- сохранить и использовать уже внедрённые лимиты `max_files` и `max_archive_members_per_archive`;
- подготовить основу для следующих workerized stages (`extract_text`, `embeddings`, reindex и т.д.).

## Non-goals

- не внедрять embeddings pipeline в этом slice;
- не строить полноценный admin UI;
- не делать direct archive-member download;
- не превращать весь ingestion в набор из многих микрозадач на первом шаге.

## Current baseline

- `POST /api/v1/admin/scan` сейчас создаёт persisted `scan_job`, но затем сразу запускает `ingestion.run_basic_scan(...)` в том же request lifecycle.
- Реальный limited scan по UNC root уже подтверждён и создаёт persisted archive-backed данные.
- Redis уже присутствует в конфигурации проекта и в dev compose.
- `worker/` пока существует только как placeholder-директория.

## Target design

### Backend API

- `POST /api/v1/admin/scan`:
	- валидирует `storage_root_ids`;
	- создаёт `scan_job` со статусом `queued` и сохранёнными параметрами запуска;
	- сериализует queue payload;
	- ставит задачу в Redis-backed очередь;
	- возвращает `job_id` и статус `queued` или `running`.

### Worker

- отдельный entrypoint в `worker/` или backend-adjacent worker package;
- читает queued scan payload;
- открывает DB session;
- загружает `scan_job` и целевые `storage_roots`;
- переводит job в `running`;
- вызывает текущий ingestion runner с callback/механизмом progress updates;
- завершает job состоянием `completed` или `error`.

### Persistence and progress

- `scan_job.stats` обновляется не только финально, но и инкрементально;
- сохраняются уже известные поля (`archivesScanned`, `filesDiscovered`, `contentItemsCreated`, `scanLimitReached` и т.п.);
- при ошибке job получает `error`, а stats должны оставаться максимально диагностичными;
- `ingest_events` продолжают быть persisted operational truth.

## Proposed implementation slices

### Slice A - Queue boundary

- выбрать минимальный queue library/runtime для Python worker;
- описать scan queue payload;
- добавить enqueue helper в backend.

### Slice B - Worker runtime

- создать worker entrypoint;
- настроить Redis connection через existing config;
- реализовать обработчик scan job.

### Slice C - Ingestion progress hooks

- адаптировать ingestion service так, чтобы он мог публиковать промежуточные stats без радикального переписывания логики;
- гарантировать корректный finalization path для `completed` и `error`.

### Slice D - Validation and docs

- покрыть enqueue contract тестами;
- покрыть progress/lifecycle тестами;
- обновить operational docs;
- прогнать ограниченный реальный scan через worker.

## Data and contract impact

### Existing entities reused

- `scan_jobs`
- `ingest_events`
- `content_items`
- `content_files`
- `content_texts`
- `text_chunks`

### Likely additions

- queue payload schema / helper structure;
- возможно, дополнительные stats/meta keys в `scan_job.stats` или рядом с ними;
- возможно, guard against duplicate active jobs per `storage_root`.

## Testing strategy

### Automated

- API test: enqueue returns quickly and persists queued job;
- API/worker test: queued job becomes running/completed and produces expected artifacts;
- negative test: missing root / unavailable worker / worker failure;
- regression test: existing zip-aware limited scan semantics are preserved.

### Operational

- поднять Redis и backend/worker локально;
- создать limited scan для реального UNC root;
- убедиться, что progress виден через `scan_jobs/{id}` без длинного HTTP запроса;
- убедиться, что persisted results соответствуют текущему limited scan поведению.

## Risks

- слишком ранний выбор тяжёлого orchestration framework может усложнить MVP;
- без duplicate-job policy можно случайно запускать параллельные full scan по одному источнику;
- если progress будет обновляться слишком редко, оператор всё ещё увидит «молчаливый» long-running job;
- worker restart/retry semantics надо проектировать аккуратно, чтобы не сломать идемпотентность.

## Rollout notes

- полезно оставить dev-friendly режим с ограниченными scan payloads для smoke/real-data validation;
- migration должна быть совместима с текущими клиентами admin API;
- после стабилизации async scan можно отдельно открывать slice на finer-grained worker stages и semantic pipeline.
