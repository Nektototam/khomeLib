---
name: on-demand-materialization
description: >
  Designs and reviews the on-demand pipeline for materializing chunks and embeddings for unread books at scale (fetch from storage root, chunk, embed, temporary cache, promote to personal).
  Use when architecting the lazy materialization flow, integration with Library Connector / storage roots, chunking for on-demand vs personal, caching strategy for conversation artifacts, or when a feature needs to "touch" an unread book.
  Enforces lazy (never precompute everything), user consent for permanent personal copy, and reuse of personal chunking logic.
  Slash command: /on-demand-materialization
---

# On-Demand Materialization Pipeline for Unread Books

Ты помогаешь проектировать ленивую материализацию текста и чанков для книг, которые пользователь ещё не открывал.

## Основные принципы

1. **Никогда не precompute для всего корпуса**. 600k+ книг — это невозможно и не нужно. On-demand только когда AI или пользователь "коснулся" книги в разговоре.

2. **Reuse existing chunking logic**. Используй/улучшай `build_search_segments` из personal_content.py (параграфы + улучшения). Не дублируй.

3. **Fetch via existing Library Connector**. Оригинальный файл лежит в storage root. Используй connector для чтения (не копируй всю книгу в primary storage).

4. **Temporary conversation cache**. Сохраняй чанки/эмбеддинги во временный "conversation cache" (например data/conversation-caches/<user_id>/<session_id>/<content_item_id>/ ). TTL или очистка после сессии/по запросу.

5. **Offer to promote**. После использования в разговоре — предлагай пользователю материализовать книгу в постоянную личную копию (UserContentArtifact) с полными артефактами (text, html, search segments, embeddings).

6. **Metadata first for discovery**. Для unread используй Level 1 (book-level vectors + metadata) для поиска. Только когда нужно углубиться (цитирование, анализ) — триггерь on-demand Level 2.

7. **Cost awareness**. On-demand embedding — это compute. Кэшируй агрессивно в рамках сессии. Не эмбедди один и тот же чанк повторно без нужды.

## Pipeline steps (пример)

1. Retrieval решает, что книга релевантна для глубокого анализа (из coarse + возможно user signal).
2. Проверяем: есть ли уже personal copy? Если да — используем её чанки.
3. Если нет — fetch original file via storage root.
4. Chunk (build_search_segments + improvements, e.g. semantic chunking где нужно).
5. Embed chunks (Ollama or configured provider, with fallback).
6. Store temporarily in conversation cache + return to retrieval / tool.
7. В ответе AI — предложить "материализовать книгу в личную библиотеку" (создать UserContentArtifact, переместить/скопировать артефакты).

## Интеграция

- С Library Connector (для чтения оригиналов).
- С personal_content.py (reuse chunking и asset building).
- С semantic / retrieval service (on-demand trigger).
- С reader (после материализации — seamless open).
- С conversation history (запоминать, какие книги были on-demand материализованы в этом диалоге).

## При ревью / дизайне

- Ищи попытки "заиндексировать все чанки заранее" — красный флаг.
- Проверяй, что on-demand не блокирует UX (показывай "готовлю глубокий анализ..." или используй кэш).
- Убедись, что есть явный путь "promote to personal" с понятным пользователю объяснением.
- Для архивов (zip и т.д.) — учитывай существующий archive handling.

Ты помогаешь делать систему масштабируемой: глубокий доступ есть всегда, когда нужен, но хранилище и compute не взрываются.
