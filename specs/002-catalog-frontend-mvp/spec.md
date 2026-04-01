# Spec: Catalog frontend MVP

- ID: `002-catalog-frontend-mvp`
- Status: `proposed`
- Owners: `product + frontend`
- Last Updated: `2026-04-01`

## Problem

Сейчас у проекта уже есть живой catalog backend, но нет первого пользовательского интерфейса, который показывает результат ingest пользователю. Без этого мы продолжаем оптимизировать backend почти вслепую.

## User Scenarios

1. Пользователь открывает web UI и видит каталог материалов.
2. Пользователь фильтрует/ищет элементы и открывает карточку записи.
3. Пользователь видит title, summary, files, text status и базовую доступность чтения.

## Scope

### In
- frontend skeleton;
- список `content_items`;
- карточка `content_item`;
- отображение primary file, text status и metadata quality;
- базовая ошибка/empty/loading states модель.

### Out
- полноценный reader;
- bookmarks/reading progress;
- semantic search UI;
- collections.

## Design Notes

### Domain / Data
- UI опирается на уже существующие `content_items`, `content_files`, `text_chunks`;
- text status должен показываться как часть catalog confidence.

### API / Contracts
- `GET /api/v1/content-items`
- `GET /api/v1/content-items/{id}`
- `GET /api/v1/content-items/{id}/files`
- `GET /api/v1/content-items/{id}/text-status`

### UI / UX
- нужен простой список + detail view;
- нужно явно показывать, доступен ли текст и готов ли материал для AI/reader;
- важно не перегружать первый UI админскими функциями.

### Operational Notes
- UI должен запускаться локально в dev-режиме;
- структура должна позволять быстро нарастить admin shell рядом с user-facing catalog.

## Acceptance Criteria

- [ ] Есть frontend skeleton с локальным запуском.
- [ ] Есть список каталога с загрузкой данных из backend.
- [ ] Есть detail page карточки контента.
- [ ] Показываются files, metadata quality и text status.
- [ ] Есть минимальный smoke сценарий вручную.

## Delivery Slices

1. Slice A — frontend app shell.
2. Slice B — catalog list.
3. Slice C — detail page и text status visibility.

## Verification

- локальный запуск frontend;
- ручной сценарий browse каталога;
- smoke check against local backend.
