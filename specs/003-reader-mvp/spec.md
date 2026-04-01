# Spec: Reader MVP

- ID: `003-reader-mvp`
- Status: `proposed`
- Owners: `product + backend + frontend`
- Last Updated: `2026-04-01`

## Problem

Каталог и ingest сами по себе недостаточны: пользовательская ценность возникает, когда материал можно открыть и прочитать в браузере. Сейчас у нас есть file-level and text-level foundation, но нет reader contract и UI.

## User Scenarios

1. Пользователь открывает запись каталога и нажимает "Читать".
2. Система определяет подходящий reader type для формата.
3. Пользователь получает базовое текстовое/HTML-представление материала.

## Scope

### In
- reader descriptor evolution;
- базовый reader UI для text-capable content;
- chapter/section locator groundwork;
- интеграция с `content_texts` и `text_chunks`.

### Out
- красивый production-grade reader;
- annotations/highlights;
- cross-device reading progress sync;
- PDF advanced rendering beyond MVP fallback.

## Design Notes

### Domain / Data
- `content_texts` — главный persisted text source;
- `text_chunks` — промежуточный слой, но для reader нужны более устойчивые section/chapter locators;
- потребуется слой reader preparation поверх raw text extraction.

### API / Contracts
- существующий `GET /api/v1/content-items/{id}/read` нужно сделать richer;
- возможно понадобятся chapter/section endpoints.

### UI / UX
- важно быстро дать readable output, даже если chapter model ещё не идеальна;
- fallback reader лучше, чем отсутствие reader вообще.

### Operational Notes
- reader prep лучше делать как persisted stage, а не пересчитывать на каждый запрос;
- позднее это можно вынести в worker slice.

## Acceptance Criteria

- [ ] Reader descriptor возвращает достаточно данных для UI.
- [ ] Хотя бы `fb2` и `epub` открываются в базовом browser reader.
- [ ] Есть fallback для plain text content.
- [ ] Reader использует persisted text layer, а не только исходный файл.

## Delivery Slices

1. Slice A — text fallback reader.
2. Slice B — richer fb2/epub reader prep.
3. Slice C — locators and navigation.

## Verification

- ручное открытие материалов в UI;
- backend integration tests для reader endpoints;
- smoke checks на sample content.
