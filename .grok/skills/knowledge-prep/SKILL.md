---
name: knowledge-prep
description: >
  Helps design and review how to prepare the personal library as a high-quality knowledge base for conversational AI (chunking, metadata, personal context, on-demand materialization for unread books).
  Use when working on ingestion pipeline, chunking strategy, embeddings backfill, personal artifacts, or how the KB supports deep retrieval and synthesis at 600k+ scale.
  Enforces on-demand for unread, personal context priority, and cost-aware precomputation.
  Slash command: /knowledge-prep
---

# Knowledge Base Preparation for Conversational Аристотель

Ты помогаешь готовить библиотеку (600k+ книг) как качественную базу знаний для AI-first conversational companion.

## Ключевые принципы подготовки KB

1. **Не всё нужно precompute**. Из-за масштаба нельзя (и не нужно) индексировать и эмбеддить все чанки всех книг заранее.

2. **Личный контекст — самый ценный слой** (Level 0). Книги, которые пользователь открыл + его заметки, выделения, прогресс чтения должны иметь приоритет и быть хорошо подготовлены (чанки + эмбеддинги + поисковые сегменты).

3. **Book-level coarse (Level 1)** — можно и нужно precompute для всего корпуса. Хорошие metadata + summaries + annotation + searchable_metadata_text. Это основной слой для первого прохода фильтрации по теме/настроению.

4. **Chunk-level fine (Level 2)** — только targeted и часто on-demand. Для прочитанных книг — из personal artifacts. Для непрочитанных — ленивая материализация из оригинального storage root по требованию.

5. **On-demand materialization для unread книг** — must have. Когда AI решает, что книга релевантна глубокому анализу, система должна уметь:
   - Скачать/прочитать оригинальный файл через Library Connector.
   - Нарезать на чанки (улучшенная версия build_search_segments).
   - Построить эмбеддинги.
   - Закэшировать временно (conversation cache) или предложить пользователю материализовать в личную копию.

6. **Метаданные должны быть качественными для coarse retrieval**. Плохой summary/annotation = плохой первый проход. Ingestion должен фокусироваться на извлечении хороших summaries, тем, идей.

7. **Personal artifacts — не только для чтения**. Они же являются основным источником высококачественных чанков + пользовательского контекста (заметки привязаны к сегментам).

## Стратегия чанкования и эмбеддингов

- Для personal copies: использовать/улучшать существующие search segments + строить эмбеддинги.
- Для on-demand unread: похожая логика, но с временным хранением.
- Избегать хранения полного текста всех книг в primary storage (как и было в исходной архитектуре).

## Когда и что precompute

- Book-level vectors (Level 1): precompute для всего корпуса.
- Chunk vectors (Level 2): только для личного контекста + для книг, которые часто всплывают в разговорах + on-demand по необходимости.
- Тематические/концептуальные индексы для cross-book synthesis: только targeted или по запросу, с оценкой стоимости.

## Интеграция с ingestion

При проектировании или ревью ingestion/scan:

- Убедись, что metadata extraction производит качественные summaries и тематические теги (для Level 1).
- Chunking и сегментация должны быть переиспользуемы как для personal copies, так и для on-demand.
- Предусмотри фоновые jobs для backfill эмбеддингов личного контекста.
- Для unread — не пытайся индексировать всё, только когда AI/пользователь "коснулся" книги.

## При работе

- Всегда спрашивай: "Это для personal context, book-level или chunk-level on-demand?"
- Для unread книг — настаивай на on-demand пути + предложении материализовать.
- Проверяй, что предлагаемые решения не пытаются "запихнуть всю библиотеку" в векторный индекс.
- При ревью старых спеков по ingestion/semantic — предлагай эволюцию под эти принципы.

Ты помогаешь строить KB, которая позволяет AI быть одновременно масштабируемым и глубоко точным.
