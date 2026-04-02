# Spec 008 — Reader Chunked API (Пагинация чтения по text_chunks)

**Status:** Implemented  
**Branch:** `007-quality-improvements` (или отдельная ветка `008-reader-chunks`)  
**Depends on:** Spec 003 (reader MVP)

---

## Clarifications

### Session 2026-04-02

- Q: Какой `chunk_limit` использовать по умолчанию во всём spec? → A: `20`
- Q: Как обрабатывать отрицательный `chunk_offset`? → A: `422 Unprocessable Entity`
- Q: Как вести себя, если `chunk_offset >= total_chunks`? → A: `200 OK` с `chunks=[]`
- Q: Какие `locator_seeds` возвращать в chunked-режиме? → A: Только для текущей страницы `chunks[]`

## Problem

`GET /api/v1/content-items/{id}/read` возвращает полный текст книги в одном JSON-ответе  
через `ReaderDescriptorDto.content.text`. Для больших книг (>500 KB) это:

- перегружает браузер (весь текст помещается в Redux/React state)
- медленно отображается (один render огромного `<div>`)
- делает невозможным lazy-loading и восстановление позиции чтения

---

## Goal

Добавить пагинацию по `text_chunks` через query params `chunk_offset` и `chunk_limit`.  
Полный текст больше не возвращается целиком; вместо него — страница чанков + total_chunks.

---

## API Contract

### Существующий endpoint (изменить сигнатуру)

```
GET /api/v1/content-items/{id}/read
    ?chunk_offset=0   (default: 0)
    ?chunk_limit=20   (default: 20, max: 100)
```

- `chunk_offset < 0` и `chunk_limit > 100` возвращают `422 Unprocessable Entity` как query validation error.
- В chunked-режиме `locator_seeds` содержат только элементы, относящиеся к текущей странице `chunks[]`.

### ReaderDescriptorDto — изменения

```python
class ReaderDescriptorDto(BaseModel):
    # ... всё существующее ...
    content: ReaderContentDto | None = None           # убрать полный текст
    chunks: list[ReaderChunkPageDto] = []             # страница чанков
    total_chunks: int = 0                             # всего чанков у item
    chunk_offset: int = 0                             # текущий offset
    chunk_limit: int = 20                             # использованный limit
```

### Новая схема чанка

```python
class ReaderChunkPageDto(BaseModel):
    chunk_index: int
    section_label: str | None
    chunk_text: str
    char_start: int | None
    char_end: int | None
```

### Обратная совместимость

- Поле `content` **остаётся** в схеме (`ReaderContentDto | None`), возвращает `None` когда book имеет чанки.  
  Это позволяет фронтенду плавно перейти без breaking change.
- Если чанков нет — возвращаем `content` как раньше (полный текст из `content_texts`), `total_chunks=0`.
- Если `chunk_offset >= total_chunks`, endpoint возвращает `200 OK` с пустым `chunks=[]`, сохраняя `total_chunks`, `chunk_offset` и `chunk_limit`.

---

## Backend Changes

### `backend/app/schemas/reader.py`

Добавить `ReaderChunkPageDto`.  
Расширить `ReaderDescriptorDto`: поля `chunks`, `total_chunks`, `chunk_offset`, `chunk_limit`.

### `backend/app/services/reader.py`

Добавить функцию:
```python
def build_reader_descriptor_paginated(
    item: ContentItem,
    chunk_offset: int,
    chunk_limit: int,
) -> ReaderDescriptorDto:
    ...
    # Fetch chunk slice from item.text_chunks (already loaded via selectinload)
    # Return chunks=page, total_chunks=len(item.text_chunks),
    # locator_seeds filtered to the current page, content=None (when chunks exist)
```

### `backend/app/api/routes/content_items.py`

```python
@router.get("/{content_item_id}/read", response_model=ReaderDescriptorDto)
def get_reader_descriptor(
    content_item_id: UUID,
    chunk_offset: int = Query(default=0, ge=0),
    chunk_limit: int = Query(default=20, ge=1, le=100),
    db: DbSession = None,
) -> ReaderDescriptorDto:
    ...
    return reader_service.build_reader_descriptor_paginated(item, chunk_offset, chunk_limit)
```

---

## Frontend Changes

### `frontend/lib/api/reader.ts` (или аналогичный)

- Добавить `chunk_offset`, `chunk_limit` к fetch
- Из ответа читать `chunks[]` вместо `content.text`

### `frontend/components/reader/`

- Рендерить `chunks[]` через `<article>` + окно прокрутки
- Кнопки «Предыдущая страница» / «Следующая страница» меняют `chunk_offset`
- Сохранять `chunk_offset` в `localStorage` для восстановления позиции

---

## Acceptance Criteria

- [x] `GET /api/v1/content-items/{id}/read?chunk_offset=0&chunk_limit=10` возвращает первые 10 чанков.
- [x] `total_chunks` возвращает полное количество чанков для item.
- [x] `content` равен `null` когда есть чанки.
- [x] Если чанков нет — `content` содержит полный текст как раньше (обратная совместимость).
- [x] В chunked-режиме `locator_seeds` содержат только элементы текущей страницы `chunks[]`.
- [x] `chunk_offset` < 0 → валидационная ошибка 422.
- [x] `chunk_offset >= total_chunks` → `200 OK` и пустой `chunks[]`.
- [x] `chunk_limit` > 100 → валидационная ошибка 422.
- [x] Тест `test_reader_api.py` обновлён для новых полей.
- [x] Frontend: отображает текущую страницу чанков, пагинация работает.

---

## Tasks

- [x] Добавить `ReaderChunkPageDto` в `schemas/reader.py`
- [x] Расширить `ReaderDescriptorDto` полями `chunks`, `total_chunks`, `chunk_offset`, `chunk_limit`
- [x] Добавить `build_reader_descriptor_paginated()` в `services/reader.py`
- [x] Обновить route `GET /{id}/read` — добавить query params, вызывать paginated version
- [x] Обновить `test_reader_api.py` — протестировать пагинацию
- [x] Обновить frontend API client
- [x] Обновить frontend reader компонент
- [x] `uv run pytest` green
