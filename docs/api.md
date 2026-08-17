# API Design

## Цель

Зафиксировать REST API для MVP локального AI-книжного сервера. API должен покрывать:
- управление источниками файлов (`storage_roots`);
- каталог контента (`content_items`) с metadata-only поиском;
- физические файлы и reader endpoints;
- коллекции, пользовательские данные и личную полнотекстовую библиотеку;
- запуск и мониторинг индексации;
- AI chat и объяснимость ответов;
- OPDS-поверхность для внешних читалок.

## Общие принципы

1. Основной API — JSON over HTTP.
2. Публичные reader/download endpoints могут отдавать не только JSON, но и файл/HTML-представление.
3. Версионирование для MVP: префикс `/api/v1`.
4. Все списковые endpoints поддерживают пагинацию и фильтры.
5. Все AI-ответы должны возвращать источники.
6. Ошибки должны быть структурированными и пригодными для UI.

## Базовые соглашения

### Base URL
- REST API: `/api/v1`
- OPDS: `/opds/v1`

### Формат времени
Все timestamps возвращаются в ISO 8601 UTC.

### Пагинация
Для списков использовать параметры:
- `limit`
- `offset`
- `sort`
- `order`

Стандартный ответ списка:

- `items`: массив результатов
- `total`: общее количество
- `limit`
- `offset`

### Формат ошибки

```json
{
  "error": {
    "code": "storage_root_not_found",
    "message": "Storage root not found",
    "details": {
      "storageRootId": "..."
    }
  }
}
```

### Формат ссылки на источник AI

```json
{
  "contentItemId": "uuid",
  "title": "Название",
  "sourceFileId": "uuid",
  "reason": "Matched semantic search",
  "snippet": "...",
  "locator": {
    "chapter": "Глава 3",
    "anchorId": "chapter-3"
  }
}
```

## Основные ресурсы

### `storage_roots`
Управление подключёнными источниками файлов.

### `content_items`
Единый каталог книг и документов.

### `content_files`
Физические файлы, связанные с логическими единицами каталога.

### `collections`
Пользовательские подборки.

### `scan_jobs`
Сканирование и переиндексация.

### `conversations`
Server-side история AI-взаимодействия для conversational core.

## Auth и роли для MVP

Для MVP достаточно простой модели:
- `admin` — управляет источниками, сканированием и системными действиями;
- `user` — ищет, читает, создаёт коллекции, использует AI.

Реализованный auth/personality slice для feature `011-auth-personalization` использует более конкретную модель:
- саморегистрация по `логин + пароль`;
- первый успешно зарегистрированный пользователь автоматически становится `admin`;
- все следующие регистрации получают обычную пользовательскую роль;
- backend выдаёт revocable session cookie `khomelib_session`;
- `GET /api/v1/auth/me` возвращает текущего пользователя по активной сессии;
- `GET /api/v1/me/context` и `GET|PUT /api/v1/me/content-items/{contentItemId}/reader-state` работают только в рамках текущего пользователя.

Дополнительные auth endpoints текущего MVP:
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`
- `GET /api/v1/admin/users`
- `PATCH /api/v1/admin/users/{userId}`

---

## 1. Storage Roots API

### `GET /api/v1/storage-roots`
Возвращает список зарегистрированных источников.

Параметры:
- `enabled`
- `sourceType`

Ответ:

```json
{
  "items": [
    {
      "id": "uuid",
      "name": "Main NAS Library",
      "sourceType": "nas",
      "rootPath": "\\\\nas\\books",
      "isEnabled": true,
      "scanMode": "scheduled",
      "trustLevel": "high",
      "priority": 100,
      "lastScanAt": "2026-04-01T08:00:00Z"
    }
  ],
  "total": 1,
  "limit": 50,
  "offset": 0
}
```

### `POST /api/v1/storage-roots`
Добавляет новый источник.

Request body:

```json
{
  "name": "Research Docs",
  "sourceType": "documents",
  "rootPath": "D:\\Docs\\Research",
  "scanMode": "manual",
  "trustLevel": "normal",
  "priority": 200,
  "notes": "Personal notes and papers"
}
```

Поведение:
- валидирует путь;
- не допускает дубликат `rootPath`;
- при желании может сразу запустить initial scan.

### `GET /api/v1/storage-roots/{storageRootId}`
Возвращает один источник.

### `PATCH /api/v1/storage-roots/{storageRootId}`
Обновляет параметры источника.

Допустимые поля:
- `name`
- `isEnabled`
- `scanMode`
- `trustLevel`
- `priority`
- `notes`

### `DELETE /api/v1/storage-roots/{storageRootId}`
Логически отключает или удаляет источник.

Для MVP рекомендуется безопасное поведение:
- по умолчанию только отключать источник (`isEnabled = false`),
- полное удаление оставлять admin-only с подтверждением.

### `POST /api/v1/storage-roots/{storageRootId}/scan`
Запускает сканирование одного источника.

Response:

```json
{
  "job_id": "uuid",
  "status": "queued"
}
```

Для больших архивных корпусов безопаснее использовать ограничители тестового прогона через `POST /api/v1/admin/scan`:

- `max_files` — ограничивает общее число ingestable файлов/entries в одном запуске;
- `max_archive_members_per_archive` — ограничивает число читаемых поддерживаемых entries из каждого архива.

Пример щадящего smoke-запуска для Flibusta-style UNC root:

```json
{
  "storage_root_ids": ["uuid"],
  "mode": "incremental",
  "max_files": 25,
  "max_archive_members_per_archive": 5
}
```

### `GET /api/v1/storage-roots/{storageRootId}/stats`
Возвращает агрегированную статистику по источнику:
- число файлов;
- число книг;
- число документов;
- ошибки парсинга;
- последний скан.

---

## 2. Catalog API

### `GET /api/v1/content-items`
Главный endpoint каталога.

Важно: текущий каталог и OPDS ищут только по bibliographic metadata и проекции `searchable_metadata_text`.
Фразы, существующие только внутри body text книги, не должны попадать в эту выдачу, пока пользователь
не работает со своей личной библиотекой.

Поддерживаемые параметры:
- `q`
- `author`
- `series`
- `genre`
- `publication_year`
- `content_type` (`book`, `document`)
- `language`
- `has_text`
- `media_format`
- `metadata_quality`
- `limit`
- `offset`

Ответ содержит пагинированный список `items` и блок `facets` с counts по всей совпавшей выборке,
а не только по текущей странице. Для каждой facet-группы counts считаются с сохранением остальных
активных фильтров, но без самозапирания текущего значения этой же группы. Это позволяет строить
честную facet-панель с search-inside-facet и disjunctive-переходами.

Response shape:

```json
{
  "items": [
    {
      "id": "uuid",
      "contentType": "book",
      "title": "Пикник на обочине",
      "language": "ru",
      "publicationYear": 1972,
      "summary": "...",
      "hasText": true,
      "hasCover": true,
      "metadataQuality": "normalized",
      "searchScope": "catalog-metadata",
      "contributors": [
        {
          "personId": "uuid",
          "displayName": "Аркадий Стругацкий",
          "role": "author"
        }
      ],
      "primaryFile": {
        "id": "uuid",
        "mediaFormat": "fb2",
        "storageRootId": "uuid"
      },
      "coverUrl": "/api/v1/content-items/uuid/cover"
    }
  ],
  "total": 1,
  "limit": 20,
  "offset": 0,
  "facets": {
    "authors": [{ "value": "аркадий стругацкий", "label": "Аркадий Стругацкий", "count": 1 }],
    "series": [{ "value": "мир полудня", "label": "Мир Полудня", "count": 1 }],
    "genres": [{ "value": "science fiction", "label": "science fiction", "count": 1 }],
    "years": [{ "value": "1972", "label": "1972", "count": 1 }],
    "languages": [{ "value": "ru", "label": "ru", "count": 1 }],
    "formats": [{ "value": "fb2", "label": "fb2", "count": 1 }]
  }
}
```

### `GET /api/v1/content-items/{contentItemId}`
Детальная карточка контента.

Ответ включает:
- базовые поля `content_items`;
- `bookDetails` или `documentDetails`;
- авторов/редакторов/переводчиков;
- жанры, keywords, identifiers и richer bibliographic metadata;
- список файлов;
- статус текстовой индексации;
- рекомендуемые похожие книги и документы.

### `GET /api/v1/content-items/{contentItemId}/files`
Список физических файлов для конкретного объекта.

### `GET /api/v1/content-items/{contentItemId}/related`
Возвращает похожие книги/документы.

Параметры:
- `strategy` (`metadata`, `semantic`, `hybrid`)
- `limit`

### `GET /api/v1/content-items/{contentItemId}/cover`
Возвращает cover asset, если он существует.

### `GET /api/v1/content-items/{contentItemId}/text-status`
Возвращает состояние текстовой индексации:

```json
{
  "contentItemId": "uuid",
  "hasText": true,
  "readerStatus": "ready",
  "charCount": 184231,
  "extractionMethod": "fb2-body",
  "textStorageStrategy": "metadata-plus-runtime"
}
```

`text-status` описывает готовность reader/runtime-слоя и не означает, что канонический raw text хранится в основной БД.

---

## 3. Search API

### `GET /api/v1/search`
Упрощённый endpoint общего поиска.

Параметры:
- `q`
- `scope` (`catalog`, `books`, `documents`)
- `limit`
- `offset`

Этот endpoint можно реализовать как фасад над `/content-items`.

### `POST /api/v1/search/advanced`
Расширенный поиск с фильтрами в request body.

```json
{
  "query": "русская философская фантастика",
  "filters": {
    "contentType": ["book"],
    "language": ["ru"],
    "storageRootIds": ["uuid"]
  },
  "sort": "relevance",
  "limit": 20,
  "offset": 0
}
```

### `POST /api/v1/search/semantic`
Семантический поиск по embeddings.

Этот endpoint не является скрытым fallback для `/content-items` и не должен использоваться catalog UI
как подмена metadata-only выдачи. Он остаётся отдельной retrieval-поверхностью для специализированных
AI/runtime-сценариев.

```json
{
  "query": "что-то короткое, мрачное и интеллектуальное",
  "filters": {
    "contentType": ["book"]
  },
  "limit": 10
}
```

Ответ должен содержать:
- результаты;
- `semanticScore`;
- краткое объяснение, почему элемент каталога попал в выдачу.

Пример ответа MVP:

```json
{
  "query": "что-то мрачное и интеллектуальное",
  "total": 1,
  "items": [
    {
      "contentItemId": "uuid",
      "title": "Roadside Picnic",
      "contentType": "book",
      "sourceFileId": "uuid",
      "semanticScore": 0.8123,
      "reason": "Matched title and catalog metadata similarity",
      "snippet": "Мрачная интеллектуальная фантастика о зоне...",
      "locator": {}
    }
  ]
}
```

### `POST /api/v1/search/explain`
Опциональный endpoint для UI, который объясняет ранжирование конкретной выдачи.

---

## 4. Personal library API

### `GET /api/v1/me/content-items/{contentItemId}/personal-copy`
Возвращает состояние личной копии текущего пользователя.

Вместо старой 404-only семантики endpoint отдаёт явные статусы availability:
- `absent`
- `ready`
- `stale`
- `error`

### `POST /api/v1/me/content-items/{contentItemId}/personal-copy`
Материализует или обновляет личную копию в пользовательской runtime-области.

### `DELETE /api/v1/me/content-items/{contentItemId}/personal-copy`
Удаляет личную копию текущего пользователя.

### `POST /api/v1/me/search/full-text`
Выполняет полнотекстовый поиск только внутри личной библиотеки текущего пользователя.

Пример response:

```json
{
  "query": "quiet road",
  "total": 1,
  "limit": 10,
  "offset": 0,
  "searchScope": "personal-full-text",
  "items": [
    {
      "contentItemId": "uuid",
      "contentItemTitle": "Roadside Picnic",
      "snippet": "…The quiet road to the Zone was empty…",
      "matchCount": 2,
      "locator": {
        "segmentIndex": 0
      },
      "storageScope": "user-library",
      "source": "personal-full-text",
      "availabilityStatus": "ready"
    }
  ]
}
```

---

## 5. Contributors, Genres, Series API

### `GET /api/v1/persons`
Список авторов и других персон.

Параметры:
- `q`
- `role`
- `limit`
- `offset`

### `GET /api/v1/persons/{personId}`
Карточка персоны и связанные элементы каталога.

### `GET /api/v1/genres`
Иерархия жанров.

### `GET /api/v1/series`
Список серий.

### `GET /api/v1/series/{seriesId}`
Карточка серии и входящие книги.

---

## 5. Reader API

### `GET /api/v1/content-files/{contentFileId}/download`
Скачивает исходный файл.

Заголовки:
- корректный `Content-Type`
- `Content-Disposition`

### `GET /api/v1/content-files/{contentFileId}/downloads`
Возвращает compact список download offers для одного исходного файла.

В ответ входят:
- `original` offer для canonical source download;
- zero-or-more `converted` offers для поддерживаемых target profiles;
- статусы `ready | can_generate | pending | unsupported | error`;
- `downloadUrl` и/или `prepareUrl` в зависимости от готовности.

Пример response:

```json
{
  "contentFileId": "uuid",
  "offers": [
    {
      "offerKey": "original",
      "kind": "original",
      "label": "Исходный файл (FB2)",
      "availabilityStatus": "ready",
      "downloadUrl": "/api/v1/content-files/uuid/download"
    },
    {
      "offerKey": "epub-universal-epub",
      "kind": "converted",
      "label": "EPUB",
      "description": "Для большинства внешних читалок.",
      "targetFormat": "epub",
      "deliveryProfile": "universal-epub",
      "availabilityStatus": "can_generate",
      "prepareUrl": "/api/v1/content-files/uuid/exports"
    }
  ]
}
```

### `POST /api/v1/content-files/{contentFileId}/exports`
Подготавливает converted artifact или переиспользует уже готовый cache-hit.

Request body:

```json
{
  "targetFormat": "epub",
  "deliveryProfile": "universal-epub",
  "forceRegenerate": false
}
```

Типичный response:

```json
{
  "exportId": "uuid",
  "contentFileId": "uuid",
  "targetFormat": "epub",
  "deliveryProfile": "universal-epub",
  "status": "ready",
  "message": "Export готов к скачиванию.",
  "downloadUrl": "/api/v1/content-file-exports/uuid/download"
}
```

Неподдерживаемая `source -> target` комбинация должна возвращать `409 Conflict`.

### `GET /api/v1/content-file-exports/{exportId}/download`
Скачивает уже подготовленный converted artifact.

Endpoint используется только для derived export files и не подменяет original preservation path.

### `GET /api/v1/content-items/{contentItemId}/read`
Возвращает reader descriptor, который сообщает UI, как открыть книгу.

Пример ответа:

```json
{
  "contentItemId": "uuid",
  "readerType": "fb2-html",
  "sourceFileId": "uuid",
  "chapters": [
    {
      "id": "c1",
      "title": "Глава 1",
      "href": "/api/v1/content-items/uuid/read/chapters/c1"
    }
  ]
}
```

### `GET /api/v1/content-items/{contentItemId}/read/chapters/{chapterId}`
Возвращает HTML или JSON-представление главы.

Для MVP допустим JSON-ответ:

```json
{
  "chapterId": "c1",
  "title": "Глава 1",
  "contentHtml": "<p>...</p>"
}
```

### `GET /api/v1/content-items/{contentItemId}/read/locations/{locationId}`
Опциональный endpoint открытия конкретного места в тексте по locator.

Полезен для AI citations.

---

## 6. Reading Progress and Bookmarks API

### `GET /api/v1/me/reading-progress`
Возвращает список последних открытых книг и документов.

### `PUT /api/v1/me/reading-progress/{contentItemId}`
Сохраняет прогресс чтения.

```json
{
  "sourceFileId": "uuid",
  "progressType": "chapter-offset",
  "progressValue": "chapter-4:1532",
  "percentEstimate": 41.7
}
```

### `GET /api/v1/me/bookmarks`
Возвращает закладки пользователя.

### `POST /api/v1/me/bookmarks`
Создаёт закладку.

### `PATCH /api/v1/me/bookmarks/{bookmarkId}`
Редактирует заметку/закладку.

### `DELETE /api/v1/me/bookmarks/{bookmarkId}`
Удаляет закладку.

---

## 7. Collections API

### `GET /api/v1/collections`
Возвращает коллекции пользователя.

### `POST /api/v1/collections`
Создаёт новую коллекцию.

### `GET /api/v1/collections/{collectionId}`
Возвращает коллекцию и её элементы.

### `POST /api/v1/collections/{collectionId}/items`
Добавляет элемент каталога в коллекцию.

```json
{
  "contentItemId": "uuid",
  "position": 10
}
```

### `DELETE /api/v1/collections/{collectionId}/items/{contentItemId}`
Удаляет элемент из коллекции.

---

## 8. AI API

Текущий AI surface состоит из двух слоёв:

- **primary conversational core (022)** — `POST /api/v1/ai/chat` и conversation history endpoints; это основной UI/UX путь для `/chat` и главной страницы.
- **legacy helper chat** — `POST /api/v1/ai/chat/library` и `POST /api/v1/ai/chat/content-items/{contentItemId}`; сохранены для совместимости и простых smoke-сценариев.

Conversational core routes требуют активную user session cookie. `user_id` не принимается из request body: backend всегда берёт identity из `khomelib_session`.

HTTP streaming для chat пока не выставлен отдельным route: ответ возвращается обычным JSON после завершения model/tool loop. Streaming внутри LLM client остаётся implementation detail.

### `POST /api/v1/ai/chat`
Основной companion chat поверх `ChatService`, `MemoryService`, `ConversationalRetrievalService` и LLM tool loop.

Request:

```json
{
  "message": "Сравни мотив памяти у Пруста и Набокова, с цитируемыми местами.",
  "conversation_id": null,
  "replace": "none"
}
```

Поведение:

- если `conversation_id` не передан, создаётся новый thread и его id возвращается в ответе;
- если `conversation_id` передан, thread должен принадлежать текущему пользователю;
- `replace` (optional, default `none`): `assistant` удаляет последний ответ и генерирует новый для того же вопроса; `exchange` удаляет последнюю пару user+assistant и трактует `message` как исправленный вопрос. Без `conversation_id` — `400`; если последние turn'ы не того роли — `409`;
- retrieval сначала учитывает личный контекст пользователя, затем библиотечный metadata/semantic слой и, при необходимости, on-demand chunks;
- tool schema держится минимальным и ортогональным: `search_personal_context`, `search_library`, `retrieve_chunks`, `suggest_action` (см. `specs/022-conversational-core/contracts/chat-tools.md`).

Response:

```json
{
  "conversation_id": "uuid",
  "user_message": "Сравни мотив памяти у Пруста и Набокова, с цитируемыми местами.",
  "assistant_response": "Краткий синтез с опорой на найденные фрагменты...",
  "sources": [
    {
      "content_item_id": "uuid",
      "title": "В поисках утраченного времени",
      "snippet": "...",
      "locator": {
        "segment_id": "p-42"
      },
      "reason": "personal_context"
    }
  ],
  "suggested_actions": [
    {
      "type": "open_passage",
      "content_item_id": "uuid",
      "locator": {
        "segment_id": "p-42"
      },
      "reason": "Открыть процитированный фрагмент"
    }
  ],
  "retrieval_trace": {
    "personal_hits": 2,
    "library_hits": 5,
    "cost_estimate": "template/offline"
  }
}
```

Ограничения:

- `message` обязателен, длина 1–4000 символов;
- `sources`, `suggested_actions` и `retrieval_trace` остаются расширяемыми JSON-структурами, потому что personal, semantic и on-demand источники имеют разные атрибуты;
- unauthenticated запрос возвращает `401`.

### `GET /api/v1/ai/conversations`
Список conversation threads текущего пользователя, отсортированный по последней активности.

Query params:

- `limit` — 1..100, default `20`;
- `offset` — default `0`.

Response:

```json
{
  "items": [
    {
      "id": "uuid",
      "title": "Сравнение мотивов памяти",
      "content_item_id": null,
      "turn_count": 4,
      "created_at": "2026-06-20T07:00:00Z",
      "updated_at": "2026-06-20T07:05:00Z",
      "last_activity_at": "2026-06-20T07:05:00Z"
    }
  ],
  "total": 1,
  "limit": 20,
  "offset": 0
}
```

### `GET /api/v1/ai/conversations/{conversationId}`
Загрузка одного thread с ограниченным списком turns для восстановления UI.

Query params:

- `limit` — 1..200, default `100`;
- `offset` — default `0`.

Если thread не принадлежит текущему пользователю, backend отвечает `404`, чтобы не раскрывать наличие чужих conversation ids.

### `DELETE /api/v1/ai/conversations/{conversationId}`
Архивирует/удаляет thread текущего пользователя. Возвращает `204`; turns и embeddings удаляются каскадно.

### `POST /api/v1/ai/chat/library`
Legacy чат по библиотеке целиком.

Request:

```json
{
  "message": "Что у меня есть по античной философии для начинающего?",
  "session_id": null,
  "filters": {
    "contentType": ["book", "document"],
    "language": ["ru"]
  }
}
```

Response:

```json
{
  "sessionId": "uuid",
  "messageId": "uuid",
  "role": "assistant",
  "content": "В вашей библиотеке есть несколько подходящих книг и документов...",
  "sources": [
    {
      "content_item_id": "uuid",
      "title": "История античной философии",
      "source_file_id": "uuid",
      "semantic_score": 0.731,
      "reason": "Matched subject and introductory level",
      "snippet": "...",
      "locator": {
        "section": "Введение"
      }
    }
  ]
}
```

### `POST /api/v1/ai/chat/content-items/{contentItemId}`
Legacy чат по конкретной книге или документу.

Примеры запросов:
- краткое содержание;
- основные темы;
- сравнение с другой книгой;
- поиск мест по теме.

### Planned / not implemented as separate routes

Эти сценарии выполняются через primary chat или остаются будущими endpoint-кандидатами:

- `GET /api/v1/ai/chat/sessions` и `GET /api/v1/ai/chat/sessions/{sessionId}` — заменены на `/api/v1/ai/conversations`;
- `POST /api/v1/ai/recommend` — рекомендации идут через chat/tool loop;
- `POST /api/v1/ai/summarize/{contentItemId}` — summary запрашивается через chat по книге или через `suggest_action`/reader handoff.

---

## 9. Scan and Ingestion Admin API

### `POST /api/v1/admin/scan`
Запускает полный или выборочный скан.

Endpoint создаёт persisted `scan_job`, ставит его в Redis-backed очередь и быстро возвращает `job_id` без ожидания полного завершения большого scan.

```json
{
  "storage_root_ids": ["uuid", "uuid"],
  "mode": "incremental"
}
```

Дополнительно для щадящих smoke-прогонов на больших archive-backed источниках поддерживаются:

- `max_files`
- `max_archive_members_per_archive`

Типичный ответ:

```json
{
  "job_id": "uuid",
  "status": "queued"
}
```

### `GET /api/v1/admin/scan-jobs`
Список задач сканирования.

Параметры:
- `status`
- `storage_root_id`
- `limit`
- `offset`

### `GET /api/v1/admin/scan-jobs/{jobId}`
Статус одной задачи.

Во время выполнения `stats` обновляются инкрементально: например, `rootsScanned`, `archivesScanned`, `filesDiscovered`, `contentItemsCreated`, `ingestEventsCreated`, `scanLimitReached`.

Scan job lifecycle controls:

- `POST /api/v1/admin/scan-jobs/{jobId}/pause` — ставит running/queued job в paused/requested state, если переход допустим.
- `POST /api/v1/admin/scan-jobs/{jobId}/cancel` — запрашивает отмену job.
- `POST /api/v1/admin/scan-jobs/{jobId}/resume` — возвращает paused job в очередь; может вернуть `503`, если Redis queue недоступна.
- `DELETE /api/v1/admin/scan-jobs/{jobId}` — архивирует terminal job и возвращает `204`; running/queued job удалять нельзя.
- `POST /api/v1/admin/scan-jobs/archive-terminal` — bulk archive terminal jobs.

Request для bulk archive:

```json
{
  "statuses": ["completed", "cancelled", "error"],
  "storage_root_id": null
}
```

Response:

```json
{
  "archived_count": 12
}
```

### `POST /api/v1/admin/embeddings/backfill`
Совместимый endpoint для admin UI. В текущей реализации возвращает no-op статус и не запускает отдельный background indexing pipeline.

Пример request:

```json
{
  "limit": 100
}
```

Пример response:

```json
{
  "status": "disabled",
  "item_count": 0
}
```

### `GET /api/v1/admin/ingest-events`
Журнал проблем и статусов ingestion.

Параметры:

- `content_file_id`
- `status`
- `limit`
- `offset`

### `POST /api/v1/admin/eval/conversational`
Admin-only запуск golden conversational eval dataset через текущий LLM judge/provider.

Назначение:

- smoke/regression проверка citation faithfulness и synthesis behavior;
- offline-friendly режим при `KHOMELIB_AI_CHAT_PROVIDER=template`;
- operator UI surface: `/admin/eval`.

Endpoint выполняется синхронно в request/response цикле; не используйте его как long-running batch runner для больших датасетов.

Response:

```json
{
  "run_at": "2026-06-20T07:05:00Z",
  "total": 3,
  "citation_passed": 3,
  "citation_failed": 0,
  "synthesis_passed": 2,
  "synthesis_failed": 1,
  "citation_accuracy": 1.0,
  "synthesis_accuracy": 0.67,
  "metrics": [
    {
      "name": "personal-context-citation",
      "citation_score": 0.91,
      "citation_passed": true,
      "synthesis_score": null,
      "synthesis_passed": null,
      "expected_citation_pass": true,
      "expected_synthesis_pass": null
    }
  ]
}
```

### Planned / not implemented admin routes

- `POST /api/v1/admin/reindex/{contentItemId}`;
- `POST /api/v1/admin/reindex-file/{contentFileId}`;
- `GET /api/v1/system/stats`.

---

## 10. Health and System API

### `GET /api/v1/health/live`
Простой liveness probe.

### `GET /api/v1/health/ready`
Readiness probe для runtime-зависимостей API. В текущей реализации проверяет:

- PostgreSQL (`database`);
- Redis queue/runtime state (`redis`).

Если хотя бы одна проверка падает, endpoint возвращает HTTP `503` и `status: "degraded"`.

Пример:

```json
{
  "status": "ok",
  "service": "khomeLib",
  "version": "0.1.0",
  "timestamp": "2026-06-20T07:00:00Z",
  "checks": {
    "database": {
      "status": "ok",
      "detail": "reachable",
      "error_type": null
    },
    "redis": {
      "status": "ok",
      "detail": "reachable",
      "error_type": null
    }
  }
}
```

---

## 11. OPDS API

Для MVP OPDS можно держать отдельно от JSON API.

Реализованный текущий MVP-срез:
- `GET /opds/v1`
- `GET /opds/v1/navigation/recent`
- `GET /opds/v1/navigation/authors`
- `GET /opds/v1/navigation/series`
- `GET /opds/v1/search?q=...`
- `GET /opds/v1/acquisition/{contentItemId}`

Текущее упрощение MVP:
- `authors` и `series` пока отдают navigation placeholder feeds, пока в каталоге не введён нормализованный contributor/series index.

### `GET /opds/v1`
Корень OPDS-каталога.

### `GET /opds/v1/navigation/authors`
Навигация по авторам.

### `GET /opds/v1/navigation/series`
Навигация по сериям.

### `GET /opds/v1/navigation/recent`
Недавно добавленные книги.

### `GET /opds/v1/search?q=...`
OPDS search.

### `GET /opds/v1/acquisition/{contentItemId}`
Точка выдачи для скачивания книги через OPDS.

Для документов OPDS-поведение можно сначала ограничить только форматами, подходящими для внешних читалок.

---

## 12. DTO / Response Shapes

## `StorageRootDto`

```json
{
  "id": "uuid",
  "name": "Main NAS Library",
  "sourceType": "nas",
  "rootPath": "\\\\nas\\books",
  "isEnabled": true,
  "scanMode": "scheduled",
  "trustLevel": "high",
  "priority": 100,
  "lastScanAt": "2026-04-01T08:00:00Z"
}
```

## `ContentItemCardDto`

```json
{
  "id": "uuid",
  "contentType": "book",
  "title": "Пикник на обочине",
  "language": "ru",
  "publicationYear": 1972,
  "summary": "...",
  "contributors": [],
  "genres": [],
  "primaryFile": null,
  "coverUrl": "/api/v1/content-items/uuid/cover"
}
```

## `ContentItemDetailDto`

```json
{
  "id": "uuid",
  "contentType": "document",
  "title": "Stoicism Notes",
  "summary": "...",
  "annotation": "...",
  "description": "...",
  "metadataQuality": "normalized",
  "contributors": [],
  "genres": [],
  "tags": [],
  "bookDetails": null,
  "documentDetails": {
    "documentKind": "note",
    "subjectArea": "philosophy"
  },
  "files": []
}
```

## `ScanJobDto`

```json
{
  "id": "uuid",
  "storageRootId": "uuid",
  "jobType": "scan",
  "status": "running",
  "startedAt": "2026-04-01T10:00:00Z",
  "finishedAt": null,
  "stats": {
    "discovered": 124,
    "indexed": 80,
    "errors": 3
  }
}
```

## Границы MVP

### Входит в v1 API
- `storage_roots`
- каталог `content_items`
- files/download/read
- progress/bookmarks/collections
- admin scan endpoints, scan job lifecycle controls and ingestion event listing
- conversational AI chat (`/api/v1/ai/chat`) with server-side conversations
- legacy AI library/item chat
- admin conversational eval smoke endpoint
- OPDS basic navigation

### Можно отложить
- explain ranking endpoint
- standalone recommend/summarize endpoints outside chat
- сложные bulk-операции над источниками
- streaming AI responses через SSE/WebSocket
- advanced per-user recommendation tuning

## Рекомендация для следующего шага

Следующим шагом для API-документации логично держать этот файл синхронизированным с route registration в `backend/app/api/router.py` и схемами `backend/app/schemas/`. Новые operator-facing или chat-facing endpoints должны попадать сюда в том же PR, где меняется публичный контракт.
