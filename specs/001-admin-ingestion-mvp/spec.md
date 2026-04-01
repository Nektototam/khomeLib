# Spec: Admin ingestion MVP

- ID: `001-admin-ingestion-mvp`
- Status: `in-progress`
- Owners: `platform`
- Last Updated: `2026-04-01`

## Problem

Backend уже умеет хранить `storage_roots`, `scan_jobs`, `content_files`, `ingest_events`, metadata и базовый text extraction. Но это пока выглядит как технический pipeline, а не как управляемый admin capability.

Нужен специфицированный вертикальный контур, где администратор:
- добавляет источник;
- запускает scan;
- видит jobs/events;
- понимает, что было найдено, извлечено и где возникли проблемы.

## User Scenarios

1. Администратор добавляет `storage_root` и запускает scan.
2. Система создаёт `scan_job`, находит файлы, создаёт/обновляет catalog records и пишет события ingestion.
3. Администратор видит статус job, ingest events и может понять, почему конкретный файл обработан частично.

## Scope

### In
- `storage_roots` CRUD;
- `admin/scan`;
- `admin/scan-jobs`;
- `admin/ingest-events`;
- базовый synchronous discovery/metadata/text pipeline;
- тестируемая статистика по job и visibility по событиям.

### Out
- background worker execution;
- retry orchestration;
- embeddings;
- advanced dedupe;
- полноценный admin web UI.

## Design Notes

### Domain / Data
- `scan_jobs` хранит агрегированную статистику шага;
- `ingest_events` является основным наблюдаемым журналом пайплайна;
- `content_files`, `content_texts`, `text_chunks` образуют фактический output ingest.

### API / Contracts
- `POST /api/v1/admin/scan`
- `GET /api/v1/admin/scan-jobs`
- `GET /api/v1/admin/scan-jobs/{jobId}`
- `GET /api/v1/admin/ingest-events`

### UI / UX
- даже до появления frontend UI API должен поддерживать таблицу jobs и event log;
- response payloads должны быть пригодны для будущего admin dashboard.

### Operational Notes
- текущая реализация синхронная;
- позже этот spec станет базой для выноса scan в worker без поломки контрактов.

## Acceptance Criteria

- [x] Scan job можно создать через API.
- [x] Scan job создаёт реальные `content_items`, `content_files`, `content_texts`, `text_chunks`.
- [x] Ingest events отражают discovery, metadata extraction и text extraction.
- [x] Есть API-тесты для happy path и missing-root path.
- [ ] Подготовлен admin UI slice для визуализации jobs/events.

## Delivery Slices

1. Slice A — backend ingest foundation.
2. Slice B — admin API visibility.
3. Slice C — admin UI и background worker migration.

## Verification

- `uv run pytest`
- `uv run ruff check .`
- ручной сценарий: создать root -> scan -> проверить jobs/events/content items.
