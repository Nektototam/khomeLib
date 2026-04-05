# Roadmap

> Начиная с текущего этапа, дальнейшее движение по крупным инкрементам ведётся через `specs/` и SDD-процесс.

## Этап 0 — Project foundation
- зафиксировать vision и MVP;
- создать структуру репозитория;
- принять стартовые технические решения.

## Этап 1 — Core platform
- backend skeleton;
- конфигурация подключения к NAS и другим `storage roots`;
- схема БД;
- scanner и ingestion framework;
- реестр источников книг и документов.

## Этап 2 — Catalog and reader
- каталог книг;
- карточка книги;
- фильтры и базовый поиск;
- browser reader для `fb2` и `epub`;
- прогресс чтения.

Текущие связанные спецификации:
- `specs/002-catalog-frontend-mvp/spec.md`
- `specs/003-reader-mvp/spec.md`

## Этап 3 — OPDS and indexing quality
- OPDS feed;
- улучшение нормализации метаданных;
- дубликаты и качество индекса.

## Этап 4 — AI MVP
- embeddings pipeline;
- semantic search;
- чат по библиотеке;
- выдача источников и ссылок на книги.

Следующий ожидаемый SDD-эпик после frontend/catalog/reader — embeddings и semantic layer.

## Этап 5 — Book-level intelligence
- подготовка текстовых единиц для retrieval и навигации;
- чат по конкретной книге;
- источники с точными указателями на места в тексте;
- сравнение книг и тематические подборки.
