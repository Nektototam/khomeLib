# Ingestion Pipeline Design

## Цель

Зафиксировать pipeline, который превращает файлы из подключённых `storage_roots` в индексируемый каталог книг и документов, пригодный для:
- browse и поиска;
- reader UI;
- OPDS;
- AI retrieval и semantic search.

## Основной принцип

Ingestion pipeline работает не с абстрактной библиотекой, а со списком физических источников (`storage_roots`). Каждый найденный файл проходит последовательные стадии:

1. discovery
2. classification
3. metadata extraction
4. text extraction
5. normalization
6. deduplication
7. content linking
8. text preparation
9. embeddings
10. publish to catalog

Это позволяет изолировать ошибки, повторно обрабатывать отдельные файлы и масштабировать тяжёлые шаги в worker-очередях.

## Цели MVP ingestion

В MVP pipeline должен уметь:
- сканировать несколько источников файлов;
- обнаруживать новые, изменённые и удалённые файлы;
- извлекать rich bibliographic metadata из `fb2`, `epub`, частично `pdf`;
- создавать или обновлять `content_items` и `content_files`;
- извлекать текст для reader/materialization и user-scoped personal full-text search;
- подготавливать metadata-only текстовые единицы для retrieval и reader-навигации;
- создавать embeddings;
- логировать ошибки и частично успешную обработку.

## Не цели MVP

На первом этапе pipeline не обязан:
- выполнять OCR;
- идеально нормализовать все библиографические поля;
- автоматически сливать все логические дубликаты без участия человека;
- поддерживать streaming parsing для очень больших архивов;
- обеспечивать exactly-once semantics на уровне распределённой системы.

## Стадии ingestion

## 1. Discovery

### Источник
Входом служит один или несколько `storage_roots`.

### Что делает стадия
- обходит файловое дерево;
- применяет include/exclude правила;
- пропускает временные и системные файлы;
- формирует список найденных файлов для последующей обработки.

### Результат
Для каждого файла известны:
- `storage_root_id`
- `relative_path`
- `file_name`
- `extension`
- `file_size`
- `mtime`
- `ctime` при наличии

### Archive-backed discovery в текущем MVP
- `.zip` может выступать контейнером для книг в формате `fb2`;
- внутренняя книга получает identity в формате `archive.zip::inner/path/book.fb2`;
- `raw_metadata_json` хранит `archivePath` и `archiveMemberPath` для диагностики и повторного scan;
- archive-backed записи пока не считаются напрямую downloadable file paths.

### Опциональный INPX (Flibusta catalog sidecar)
- Если в корне `storage_root` (или на один уровень ниже) лежит `*.inpx`, scan загружает его как каталог авторов/серий/жанров/названий.
- Сопоставление с zip-member идёт по `FILE` / `LIBID` (типичное имя `42.fb2`).
- INPX **не обязателен**: произвольные документы и корни без sidecar сканируются как раньше, из fb2/epub/pdf.
- Записи с `DEL=1` пропускаются. Если INPX есть, но книга не нашлась — fallback на парсер файла.
- При совпадении fb2 внутри zip не открывается ради метаданных: это и есть путь для ~700k книг Флибусты.

### Правила MVP
- использовать incremental scan по `mtime` и наличию файла в БД;
- помечать ранее известные, но исчезнувшие файлы как `is_available = false`;
- не удалять записи сразу физически из БД.

## 2. Classification

### Что делает стадия
Определяет, имеет ли смысл обрабатывать файл и как именно.

### Базовая классификация форматов
Поддерживаемые форматы в MVP:
- `fb2`
- `epub`
- `pdf`

Ограниченно поддерживаемые:
- `mobi` — metadata/download only
- `txt` — documents-only optional path

Игнорируемые на старте:
- `djvu`
- архивы без явной стратегии разбора, кроме MVP-пути для `fb2` внутри `.zip`
- бинарные нерелевантные файлы

### Выход
- `media_format`
- `mime_type`
- `parser_name`
- `extract_status = pending | unsupported`

## 3. Fingerprinting

### Что делает стадия
Строит физическую идентичность файла.

### Минимальный fingerprint MVP
- `storage_root_id`
- `relative_path`
- `file_size_bytes`
- `file_mtime`
- опционально `hash_sha256`

### Практическая стратегия
- для первичного дешёвого сравнения использовать путь + размер + mtime;
- для подтверждения дубля или при подозрении на изменение использовать `sha256`.

Это снижает стоимость полного пересканирования.

## 4. Metadata Extraction

### Общая задача
Получить максимально полезные метаданные из самого файла.

### Для `fb2`
Извлекаются:
- `title`
- `original_title`
- авторы
- переводчики
- аннотация
- жанры
- keywords
- серия и номер
- язык
- язык оригинала
- дата
- publisher
- identifiers
- обложка

Тот же metadata extraction применяется и к `fb2`, обнаруженным внутри `.zip`-контейнеров.

### Для `epub`
Извлекаются:
- title
- creators
- language
- publisher
- description
- subject/tags
- cover
- spine/navigation

### Для `pdf`
Извлекаются:
- встроенные PDF metadata, если есть;
- вероятный заголовок и автор, если могут быть определены безопасно;
- page count, если доступно.

### Выход
- `raw_metadata_json`
- базовые поля каталога
- первичный `content_type`

## 5. Content Typing

### Цель
Определить, является ли сущность книгой или документом.

### Простая эвристика MVP
Файл считается `book`, если:
- формат `fb2` или `epub`;
- либо metadata явно указывает книжную структуру.

Файл считается `document`, если:
- формат `pdf`/`txt`;
- либо источник относится к `source_type = documents`;
- либо metadata ближе к статье/заметке/руководству.

### Важный принцип
Результат должен быть корректируемым позже. Первичная типизация — рабочая эвристика, а не вечная истина.

## 6. Text Extraction

### Задача
Получить текст, пригодный для:
- user-scoped полнотекстового поиска;
- reader preparation;
- AI retrieval.

### Для `fb2`
- извлекать body sections;
- сохранять структуру глав;
- готовить HTML-представление для reader.

Текущий MVP также выполняет text extraction для `fb2` внутри `.zip` без обязательной предварительной распаковки библиотеки вручную.

### Для `epub`
- извлекать spine/documents;
- нормализовать HTML;
- сохранять навигационные опорные точки.

### Для `pdf`
- извлекать текст по страницам, если он доступен;
- хранить page locator;
- при плохом качестве помечать extraction как `partial`.

### Выход
- запись в `content_texts`
- или частичный успех с пометкой, что `has_text = false/partial`

Важно: `content_texts` не является общим полнотекстовым каталогом библиотеки. Это metadata-only слой; searchable personal full-text materializes отдельно в runtime user artifacts.

## 7. Cover Extraction

### Что делает стадия
Извлекает или генерирует обложку.

### Источники обложки
- встроенная coverpage в `fb2`
- cover image в `epub`
- для `pdf` — опционально превью первой страницы позже

### Выход
- asset file в локальном кэше
- `cover_asset_path`
- `has_cover = true`

## 8. Normalization

### Цель
Привести сырой metadata к устойчивому каталожному виду.

### Что нормализуем в MVP
- название и `title_sort`
- имена авторов
- жанры
- серию
- язык
- год публикации

### Минимальные правила
- trim / collapse whitespace;
- удаление мусорных префиксов/суффиксов в именах;
- нормализация регистра;
- сопоставление известных genre codes;
- построение `normalized_title` и `normalized_name`.

### Результат
- `metadata_quality` повышается с `raw` до `normalized`
- создаются/обновляются `persons`, `genres`, `series`

## 9. Deduplication

### Цель
Не плодить одинаковые или почти одинаковые элементы каталога.

### Уровень 1 — file duplicate
Если совпадают:
- `hash_sha256`
- формат
- размер

то файл является физическим дублем.

### Уровень 2 — candidate content duplicate
Если совпадают:
- `normalized_title`
- основные авторы
- год или серия/номер
- similarity аннотации/description

то создаётся кандидат на связывание с существующим `content_item`.

### Правило MVP
- физические дубли можно объединять автоматически;
- логические дубли лучше объединять осторожно, через score threshold и журнал решений.

## 10. Content Linking

### Что делает стадия
Определяет, должен ли файл:
- создать новый `content_item`;
- прикрепиться к существующему `content_item`;
- обновить metadata существующего элемента.

### Приоритеты
При конфликте metadata предпочтение может зависеть от:
- `trust_level` источника;
- типа формата (`fb2/epub` обычно доверительнее для книжных метаданных, чем `pdf`);
- полноты metadata;
- приоритета `storage_root`.

### Пример правила
Если одна и та же книга найдена в:
- NAS с хорошим `fb2`,
- локальной папке с бедным `pdf`,

то canonical metadata лучше брать из `fb2`, а `pdf` оставить как дополнительный файл.

## 11. Reader Preparation

### Что делает стадия
Готовит материал для reader endpoints.

### Для `fb2`
- секции и главы;
- HTML fragments;
- locators для переходов.

### Для `epub`
- chapter manifest;
- normalized chapter HTML;
- links between chapters.

### Для `pdf`
- reader может работать через page-based viewer без глубокой трансформации на первом этапе.

### Результат
Система может отвечать на endpoint `/read` без повторного полного парсинга файла каждый раз.

## 12. Reader and Search Preparation

### Цель
Подготовить минимальный metadata layer для reader и semantic search без сохранения канонического raw text книги в основной БД.

### Практика MVP
- ingestion считает `char_count`, `token_estimate`, `extraction_method` и `language`;
- reader materializes полный текст в личную пользовательскую копию при первом открытии;
- personal full-text поиск работает по `search.json`, построенному рядом с личной копией;
- semantic search работает на уровне `content_item` и catalog metadata.

### Выход
- `content_texts`
- `user_content_artifacts`
- runtime files `content.txt`, `content.html`, `search.json`

Текущая продуктовая граница: catalog UI и OPDS search не используют hidden whole-library full-text fallback.

## 13. Semantic Search

### Что делает стадия
Строит векторные представления для semantic search и AI retrieval.

### Уровни embeddings в MVP
1. item-level embeddings
   - title + summary + annotation + searchable metadata projection

### Хранение
- embeddings строятся on demand;
- later допускается перенос во внешний vector store или persisted content-level table, если это реально понадобится.

### Ошибки
Если embeddings временно недоступны:
- контент всё равно должен попадать в каталог;
- semantic search должен gracefully fallback на локальный deterministic provider.

## 14. Publish to Catalog

### Финальный шаг
После успешной или частично успешной обработки pipeline обновляет:
- `content_items`
- `content_files`
- `book_details` / `document_details`
- `content_texts`
- `scan_jobs` / `ingest_events`

### Принцип публикации
Каталог должен быть виден пользователю как можно раньше:
- даже если embeddings ещё не готовы;
- даже если cover не извлечена;
- даже если текст извлечён частично.

Иначе библиотека будет вечно “почти готова”, что, как известно, любимый жанр любого незавершённого проекта.

Personal full-text поиск появляется только после materialization пользовательской копии: рядом с `content.txt`/`content.html` создаётся `search.json`, принадлежащий конкретному пользователю, а не shared catalog corpus.

## Worker model

## Разделение задач

### Lightweight synchronous steps
Можно выполнять в основном процессе API или worker job:
- file discovery
- первичную классификацию
- дешёвое сравнение по mtime/size

### Background worker steps
Лучше выносить в очередь:
- hash computation
- parsing
- text extraction
- cover extraction
- normalization
- heavy dedupe decisions

## Очереди задач MVP

Минимальный набор job types:
- `scan_root`
- `ingest_file`
- `extract_text`
- `extract_cover`
- `normalize_content`
- `reindex_content_item`

## Failure handling

### Категории ошибок
- unsupported format
- file unreadable
- parser failure
- metadata incomplete
- text extraction partial
- storage root unavailable

### Политика MVP
- ошибки логируются в `ingest_events`;
- файл или объект получает корректный статус (`error`, `partial`, `unsupported`);
- пайплайн не должен валить весь scan job из-за одного плохого файла;
- для больших NAS/ZIP корпусов test/smoke scan должен поддерживать ограничители вроде `max_files` и `max_archive_members_per_archive`, чтобы не запускать полный разбор архива на сотни гигабайт в рамках одного HTTP-запроса.
- текущий `POST /api/v1/admin/scan` уже использует Redis-backed queue и background worker для выполнения scan вне HTTP request lifecycle;
- допускается retry для временных ошибок.

## Idempotency

Pipeline должен быть максимально идемпотентным:
- повторный scan не должен дублировать `content_files`;
- повторный ingest должен обновлять существующие записи, а не плодить новые;
- heavy steps должны иметь safe re-run semantics.

## Source-aware behavior

Поскольку есть несколько источников, ingestion должен учитывать их особенности.

### Примеры
- для `source_type = documents` можно ослабить ожидания по книжным метаданным;
- для `trust_level = high` можно смелее принимать metadata как canonical;
- для низкоприоритетных источников можно не назначать primary file автоматически.

## Deletion and disappearance model

### Если файл исчез
- `content_files.is_available = false`
- `last_seen_at` обновляется последним моментом наблюдения
- `content_item` не удаляется сразу, если у него ещё есть другие доступные файлы

### Если исчезли все файлы `content_item`
В MVP рекомендуется:
- не удалять `content_item` физически;
- пометить его как недоступный через derived state или soft-delete позже.

## Suggested ingest status model

### Для `content_files.extract_status`
- `pending`
- `indexed`
- `partial`
- `error`
- `unsupported`

### Для `content_items.ingest_status`
- `pending`
- `indexed`
- `partial`
- `error`

Интерпретация:
- `indexed` — объект пригоден для каталога;
- `partial` — виден в каталоге, но часть функциональности неполна;
- `error` — объект требует ручной диагностики.

## Operational metrics

Полезно считать:
- число просканированных файлов;
- число новых файлов;
- число обновлённых файлов;
- число недоступных файлов;
- число успешно извлечённых текстов;
- число partial/error обработок;
- среднее время на ingest одного файла;
- размер очереди embeddings.

## End-to-end flow examples

## Сценарий A — новая книга в NAS
1. Scanner находит новый `fb2`.
2. Создаётся `content_file`.
3. Парсер извлекает metadata и cover.
4. Создаётся `content_item` типа `book`.
5. Извлекается текст и создаются metadata-only текстовые единицы.
6. Строятся embeddings.
7. Книга появляется в каталоге и semantic search.

## Сценарий B — тот же текст в другом каталоге
1. Scanner находит файл в локальной папке.
2. Fingerprinting показывает совпадение с существующим файлом или сильный candidate duplicate.
3. Новый `content_file` связывается с существующим `content_item`.
4. Приоритет metadata не меняется, если новый источник слабее.

## Сценарий C — PDF-документ с плохим текстом
1. Scanner находит `pdf`.
2. Metadata извлекается частично.
3. Text extraction даёт неполный результат.
4. Создаётся `content_item` типа `document` со статусом `partial`.
5. Документ доступен в каталоге и на скачивание, но AI возможности ограничены.

## Связь с API

Pipeline обслуживает прежде всего:
- `/api/v1/storage-roots/{id}/scan`
- `/api/v1/admin/scan`
- `/api/v1/admin/scan-jobs`
- `/api/v1/admin/ingest-events`
- `/api/v1/content-items/{id}/text-status`
- `/api/v1/content-items/{id}/read` (auth-aware reader, materializes user-scoped personal copy)

## Связь с БД

Основные затрагиваемые таблицы:
- `storage_roots`
- `content_items`
- `book_details`
- `document_details`
- `content_files`
- `content_texts`
- `user_content_artifacts`
- `scan_jobs`
- `ingest_events`

## Что можно отложить до V2

- OCR pipeline;
- auto-merge конфликтующих логических дублей без review;
- incremental chapter-level reprocessing;
- content enrichment через внешние библиографические источники;
- отдельный service bus для event-driven orchestration.

## Рекомендация для следующего шага

Следующим шагом можно:
1. создать backend skeleton для API и worker;
2. завести первые Pydantic/ORM модели;
3. описать `docker-compose` для PostgreSQL, Redis и локального AI runtime.
