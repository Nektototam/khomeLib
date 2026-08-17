# Conversational AI Architecture (AI-first, Scale-Aware)

**Цель**: Сделать естественный разговор основным интерфейсом взаимодействия с личной библиотекой объёмом 600 000+ книг. AI должен уметь глубоко погружаться в текст (чанки + точные цитаты) даже тех книг, которые пользователь никогда не открывал, при этом система должна оставаться экономичной и локальной.

## Ключевые требования (из vision + уточнений пользователя)

- **Глубокий доступ к любым книгам**: Метаданные часто искажают смысл → нужен chunk-level retrieval + цитирование даже по непрочитанным книгам.
- **Chat как главный интерфейс**, читалка и каталог — интегрированные инструменты (AI может предлагать "открыть этот отрывок").
- **Кросс-книжный синтез** желателен, но с жёстким контролем стоимости.
- **Масштаб 600k+** запрещает наивный RAG по всему корпусу.
- Личный контекст пользователя (открытые книги + заметки + выделения + история диалогов) имеет максимальный приоритет.

## Общая стратегия: Hierarchical + Context-First + On-Demand

Мы используем **многоуровневый retrieval** + **agentic** подход (AI сам решает, что и как искать через инструменты).

### Уровни Retrieval (по приоритету и стоимости)

**Level 0: Personal Context Layer (всегда первый, самый дешёвый и релевантный)**

- Источники: `UserContentArtifact` + заметки/выделения пользователя + его предыдущие разговоры.
- Чанки: уже материализованы при открытии книги (`build_search_segments` в `personal_content.py` — параграфы).
- Эмбеддинги: можно держать в отдельном пространстве имён (user_id + content_item_id) или в том же pgvector с фильтром по пользователю.
- Приоритет: ×10 (или отдельный проход перед глобальным поиском).

**Level 1: Coarse Book-Level (глобальный, но лёгкий)**

- Что индексируем: `ContentItem` (title, author, summary, annotation, description, searchable_metadata_text, language, genres и т.д.).
- **Сейчас (честный runtime):** metadata FTS по `searchable_metadata_text` сужает кандидатов, затем bounded re-rank эмбеддингами запроса и этих кандидатов (`semantic.py`). Персистентного book-level индекса на весь фонд нет: таблица `chunk_embeddings` снята, default embedding provider — `local-hash` (dev/smoke), не 600k векторов в pgvector.
- **Цель на масштаб 600k+:** persisted book-level embeddings в pgvector + worker backfill. До этого L1 нельзя описывать как «векторный индекс всей библиотеки»; слабый lexical overlap даст промахи, это известный лимит MVP.
- Использование: быстрый первый проход для фильтрации по теме/настроению/автору/эпохе.

**Level 2: Fine Chunk-Level (on-demand, targeted)**

- Применяется только к небольшому набору книг (обычно 5–30), отобранных на Level 0+1.
- Для уже открытых пользователем книг — используем существующие персональные чанки.
- Для непрочитанных книг:
  - On-demand materialization: скачать оригинальный файл через `StorageRoot` connector.
  - Чанкование: улучшенная версия `build_search_segments` (параграфы + возможно semantic chunking в будущем).
  - Эмбеддинги: генерируются на лету (Ollama или другой провайдер) или из очереди.
  - Кэширование (см. ниже).

### Инструменты для AI (Tool Schema)

AI (через tool calling в Ollama / будущем провайдере) получает набор инструментов. Это позволяет модели самой строить стратегию поиска вместо жёсткого pipeline.

Примерный Tool Schema (в стиле OpenAI / Ollama):

```json
{
  "name": "search_library",
  "description": "Поиск книг по смыслу, теме, настроению или ключевым словам по всей библиотеке (Level 1). Возвращает книги с оценками.",
  "parameters": {
    "type": "object",
    "properties": {
      "query": { "type": "string" },
      "mood": { "type": "string", "description": "Настроение пользователя (лёгкое, мрачное, вдохновляющее и т.д.)" },
      "max_results": { "type": "integer", "default": 20 },
      "filters": { "type": "object" }
    }
  }
}

{
  "name": "retrieve_chunks",
  "description": "Получить реальные текстовые фрагменты (чанки) из конкретных книг. Используй после поиска книг, когда нужен глубокий анализ или цитаты.",
  "parameters": {
    "type": "object",
    "properties": {
      "book_ids": { "type": "array", "items": { "type": "string" } },
      "sub_query": { "type": "string", "description": "Что именно ищем внутри этих книг" },
      "max_chunks_per_book": { "type": "integer", "default": 5 }
    }
  }
}

{
  "name": "search_personal_context",
  "description": "Поиск по заметкам, выделениям и уже прочитанным книгам пользователя. Самый релевантный слой.",
  "parameters": { ... }
}

{
  "name": "get_book_metadata",
  "description": "Базовая информация о книге (метаданные + summary)."
}
```

Модель в каждом шаге диалога может вызывать несколько инструментов параллельно.

### Стратегия кэширования чанков (критично для производительности и стоимости)

**Многоуровневый кэш:**

1. **Conversation-scoped hot cache** (Redis или in-memory + TTL 30–60 мин)
   - Чанки книг, которые активно обсуждаются в текущем диалоге.
   - Самый быстрый доступ.

2. **User warm cache** (на диске или в pgvector с user namespace)
   - Чанки книг, которые пользователь часто обсуждает или недавно открывал.
   - Персистентный, но с возможностью инвалидации при обновлении книги.

3. **Personal permanent layer**
   - Уже существующие `UserContentArtifact` + search segments. Никогда не удаляем без явного действия пользователя.

4. **Global cold layer**
   - Сейчас: metadata FTS + bounded re-rank, без persisted catalog vectors.
   - Цель: book-level векторы (Level 1) в pgvector. Полный текст никогда не хранится в «горячем» виде для всей библиотеки.

**On-demand для непрочитанных книг:**

- При первом обращении к книге в разговоре:
  1. Скачиваем оригинал (через существующий `Library Connector` / storage roots).
  2. Чанкуем (улучшаем `build_search_segments` — добавить опциональный semantic chunking).
  3. Строим эмбеддинги.
  4. Сохраняем во временный "conversation cache" (например `data/conversation-caches/<user_id>/<session_id>/<content_item_id>/`).
  5. По окончании разговора или по явному согласию пользователя — предлагаем "материализовать книгу в личную библиотеку" (перенос в постоянные personal artifacts).

Это позволяет глубокий доступ без хранения всего корпуса.

### Интеграция с Читалкой и Reader

Во время генерации ответа AI сервис может возвращать не только текст, но и `suggested_actions`:

```python
class SuggestedAction(BaseModel):
    type: Literal["open_passage", "create_note", "highlight", "add_to_selection", "open_book"]
    content_item_id: UUID
    locator: dict[str, Any] | None = None
    text_snippet: str | None = None
    reason: str
```

Frontend чата отображает их как кнопки/карточки. При клике происходит seamless переход в читалку с нужным локатором.

Это реализует "хорошую фичу" из требований пользователя.

### Подход к кросс-книжному синтезу (с контролем стоимости)

Рекомендуемая эволюция (от дешёвого к дорогому):

1. **Retrieval-time synthesis** (дефолт)
   - После получения чанков из нескольких книг модель в финальном промпте сама делает синтез.
   - Стоимость: + tokens в промпте. Качество хорошее при правильном ранжировании.

2. **Targeted on-demand clustering**
   - Когда модель явно просит "сравни идеи по теме X у разных авторов", мы берём топ-N книг из Level 1 и делаем лёгкий кластеринг/суммаризацию только по ним.

3. **Предвычисленный концептуальный слой** (будущий, дорогой)
   - Только для "ключевых" книг или по запросу бэкграунд-воркера.
   - Извлечение сущностей/идей (LLM-assisted или lighter models).
   - Строим лёгкий граф связей (но не полный GraphRAG по 600k книг).

**Правило**: никогда не делаем тяжёлые кросс-операции без явного сигнала от модели или пользователя.

## Предлагаемая структура сервисов (детальный дизайн)

```python
# Пример интерфейсов (для будущего кода)

class ConversationalRetrievalService:
    def retrieve_context(
        self,
        user_id: UUID,
        query: str,
        conversation_history: list[str],
        user_mood: str | None = None,
        max_books: int = 15,
        max_chunks: int = 40
    ) -> RetrievalContext:
        ...

    # Внутренние шаги
    def _get_personal_hits(...) -> list[RetrievalHit]
    def _coarse_book_search(...) -> list[ContentItem]
    def _ensure_chunks_for_books(book_ids: list[UUID], ...) -> list[Chunk]
    def _fine_chunk_retrieval(...) -> list[RetrievalHit]
    def _merge_and_rerank(...) -> list[RetrievalHit]
```

`RetrievalContext` содержит:
- sources (с locators и snippets)
- personal_context_summary
- suggested_actions (для интеграции с reader)

## Следующие шаги после этого дизайна

(в соответствии с порядком пользователя)

2. Создать новую guiding-спецификацию верхнего уровня (Conversational Core).
3. Аудит и эволюция существующих спеков (006-semantic-layer-mvp и др.).
4. Оценка стоимости разных подходов к кросс-синтезу.

## Resolved Decisions — Retrieval / Scale (блок B, 2026-06)

Решения зафиксированы при ревью проектирования. Канонический источник — [Design Decisions Log в spec.md](../specs/022-conversational-core/spec.md) и [data-model.md](../specs/022-conversational-core/data-model.md).

- **B.1 — Chunking strategy для on-demand.** По умолчанию остаётся параграфный `build_search_segments`; качество retrieval поднимается эмбеддингами чанков в pgvector (transient namespace), а не сменой чанкера. Semantic/recursive chunking — опциональное будущее улучшение, не блокирует MVP.
- **B.2 — Версионирование чанков.** Версий нет. Инвалидация по `content_hash` файла-источника: при изменении хеша старые transient-чанки и их векторы удаляются и материализуются заново. Для transient-данных версии = лишняя сложность и рост хранилища.
- **B.3 — Время жизни transient-чанков непрочитанных книг.** **Session-scoped + TTL 30–60 мин** неактивности. Путь `data/conversation-caches/<user_id>/<conversation_id>/<content_item_id>/`, фоновая чистка по TTL. Сверх одного разговора данные живут **только по явному consent** пользователя → перенос в постоянный `UserContentArtifact`. Бессрочное per-user-per-book хранение запрещено (privacy + scale).
- **B.4 — Кросс-книжный синтез.** Дефолт — retrieval-time synthesis (модель синтезирует из уже полученных чанков в финальном промпте). Targeted on-demand clustering — только по явному сигналу через `retrieve_chunks(cross_book=true)` с жёстким лимитом **max_books = 5**. Предвычисленный концептуальный слой / GraphRAG — out of scope.

> Реализация: `backend/app/services/conversational/retrieval_service.py` использует session-scoped cache path `data/conversation-caches/<user_id>/<conversation_id>/<content_item_id>/`, инвалидирует сегменты по source content hash и TTL неактивности. TTL настраивается через `KHOMELIB_CONVERSATION_CACHE_TTL_MINUTES` (default: 45).

Этот документ является живым и будет уточняться по мере реализации.
