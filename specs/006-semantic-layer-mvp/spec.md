# Feature Specification: Semantic layer MVP

**Feature Branch**: `[006-semantic-layer-mvp]`  
**Created**: 2026-04-02  
**Status**: Implemented  
**Input**: User description: "Пора переходить к semantic layer planning после стабилизации ingestion, zip-backed scan и async worker execution."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Семантический поиск по библиотеке (Priority: P1)

Пользователь вводит естественный запрос вроде «что-то короткое, мрачное и интеллектуальное», а система возвращает релевантные книги и документы не только по точному совпадению слов, но и по смысловой близости текста.

**Why this priority**: Это первый действительно пользовательский результат semantic layer, который невозможно заменить текущим metadata-only поиском.

**Independent Test**: После построения embeddings `POST /api/v1/search/semantic` возвращает релевантные записи с `semanticScore` и объяснением источника попадания в выдачу.

**Acceptance Scenarios**:

1. **Given** в каталоге есть несколько `content_items` с готовыми `text_chunks` и embeddings, **When** пользователь вызывает `POST /api/v1/search/semantic`, **Then** он получает ранжированный список результатов по смысловой близости.
2. **Given** у части элементов embeddings ещё не готовы, **When** пользователь запускает semantic search, **Then** система либо исключает такие элементы из semantic retrieval, либо явно деградирует без ошибки 500.

---

### User Story 2 - AI chat по библиотеке с retrieval-источниками (Priority: P1)

Пользователь задаёт вопрос по библиотеке, а AI-ответ опирается не только на metadata каталога, но и на реальные текстовые чанки с цитируемыми источниками.

**Why this priority**: Текущий AI layer уже умеет metadata-driven ответы, но настоящая ценность AI MVP начинается с retrieval по persisted тексту.

**Independent Test**: `POST /api/v1/ai/chat/library` возвращает ответ и список `sources`, в которых есть `chunk_id`, `source_file_id`, snippet и locator, привязанные к реальным `text_chunks`.

**Acceptance Scenarios**:

1. **Given** embeddings и retrieval pipeline готовы, **When** пользователь спрашивает о теме библиотеки, **Then** система строит ответ с опорой на релевантные текстовые источники.
2. **Given** semantic retrieval не может подобрать релевантные chunks, **When** пользователь обращается к AI chat, **Then** система контролируемо деградирует к metadata-only ответу или явно сообщает об отсутствии достаточного контекста.

---

### User Story 3 - Наблюдаемая подготовка embeddings в фоне (Priority: P2)

Оператор видит, что для новых или обновлённых `text_chunks` создаются background jobs, а состояние embeddings становится наблюдаемым и пригодным для диагностики.

**Why this priority**: Без наблюдаемого embeddings pipeline semantic layer быстро превращается в непредсказуемую магию с вечным `pending`.

**Independent Test**: После scan/ingest новые chunks получают background processing path, а API и persisted state позволяют увидеть переходы `pending -> ready/error`.

**Acceptance Scenarios**:

1. **Given** новые `text_chunks` созданы ingestion pipeline, **When** worker обрабатывает embeddings stage, **Then** `embedding_status` обновляется согласованно и не теряется при повторном запуске.
2. **Given** vector backend или embedding provider временно недоступен, **When** worker обрабатывает job, **Then** chunk и связанный item получают диагностируемый `error`/`partial` state без разрушения уже доступного каталога.

### Edge Cases

- Что делать, если `content_item` имеет текст, но часть chunks уже `ready`, а часть ещё `pending` или `error`?
- Как деградировать semantic search, если vector backend временно недоступен?
- Как обрабатывать archive-backed файлы, для которых download невозможен, но текст и chunks уже сохранены?
- Как избежать повторной генерации embeddings для неизменившихся chunks?
- Что происходит при смене embedding model или vector backend?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Система MUST использовать уже сохранённые `content_texts` и `text_chunks` как источник истины для semantic retrieval.
- **FR-002**: Система MUST иметь background execution path для построения embeddings по `text_chunks`.
- **FR-003**: Система MUST поддерживать по крайней мере один работающий vector backend для MVP, с `pgvector` как стартовой опцией и возможностью дальнейшей миграции.
- **FR-004**: Система MUST предоставлять user-facing endpoint `POST /api/v1/search/semantic` или эквивалентный semantic contract с ранжированием и объяснимой выдачей.
- **FR-005**: Система MUST улучшить `POST /api/v1/ai/chat/library`, чтобы он мог опираться на retrieval по chunks и возвращать источники с `chunk_id` и locator.
- **FR-006**: Система MUST сохранять совместимость с уже существующим metadata-only fallback, если semantic layer временно недоступен.
- **FR-007**: Система MUST обновлять `embedding_status` у чанков и производный статус на уровне content item наблюдаемым образом.
- **FR-008**: Система MUST иметь тесты для happy path embeddings build, semantic search и fallback/degraded behavior.
- **FR-009**: Система SHOULD минимизировать повторную генерацию embeddings для неизменившихся chunks.
- **FR-010**: Система SHOULD не блокировать browse/reader flow, если embeddings pipeline отстаёт или временно недоступен.

### Key Entities *(include if feature involves data)*

- **Text Chunk**: persisted текстовый фрагмент, являющийся единицей retrieval и embeddings.
- **Chunk Embedding**: векторное представление chunk, хранящееся в PostgreSQL или во внешнем vector layer с persisted linkage.
- **Semantic Search Result**: найденный `content_item` с оценкой semantic similarity и объяснимой связью с retrieval chunk.
- **Retrieval Source**: источник ответа AI c `content_item_id`, `source_file_id`, `chunk_id`, snippet и locator.
- **Embedding Job**: background задача, строящая или обновляющая embeddings для pending/error chunks.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Semantic search возвращает релевантную выдачу на тестовом наборе, где lexical metadata search недостаточен.
- **SC-002**: AI chat по библиотеке может возвращать retrieval-backed источники на базе persisted `text_chunks`.
- **SC-003**: Для новых или обновлённых chunks существует наблюдаемый embeddings lifecycle без ручного вмешательства в БД.
- **SC-004**: При недоступности vector backend или embedding provider система деградирует контролируемо, не ломая каталог и reader.

## Assumptions

- Текущий `content_texts`/`text_chunks` слой уже достаточно зрелый, чтобы стать основой для semantic retrieval.
- Первый semantic MVP может ограничиться library-level retrieval и не обязан сразу покрывать полноценный book-level RAG.
- Embeddings pipeline будет выполняться через уже появившийся worker execution path, а не через request-time вызовы.
- Archive-backed `fb2` записи могут полноценно участвовать в semantic retrieval, даже если direct download для archive members ещё не реализован.
