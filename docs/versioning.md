# Versioning and Release Notes

## Цель

Сделать версионирование продукта воспроизводимым и понятным: отдельно фиксировать версию продукта, API, схемы БД, parser/extractor logic и AI runtime.

Канонический source of truth для продуктовой версии теперь хранится в корневом `version.json`. Этот manifest содержит `productVersion` и декларативный список version surfaces, которые используются task-oriented workflow для синхронизации product-version surfaces и проверки validation-only surfaces.

## Уровни версий

### 1. Версия продукта

На уровне репозитория используется `SemVer`:

- `MAJOR` — несовместимые изменения на уровне продукта или публичных контрактов;
- `MINOR` — новая функциональность без намеренного breaking change;
- `PATCH` — исправления, polish, non-breaking fixes.

Продуктовая версия должна быть общей для релизного среза backend/frontend/runtime artifacts.

Синхронизируемые product-version surfaces на текущем этапе:

- `version.json#productVersion`;
- `backend/pyproject.toml` (`project.version`);
- `frontend/package.json` (`version`).

GUI-visible version и backend runtime metadata должны быть производными от этих синхронизированных продуктовых поверхностей, а не поддерживаться как отдельные вручную редактируемые literals.

### 2. Версия API

- REST API versioning: `/api/v1`
- OPDS versioning: `/opds/v1`

Breaking changes в публичном API должны оформляться через новый major namespace, а не через «тихий» drift текущего `v1`.

### 3. Версия схемы БД

- единственный источник истины — `Alembic` revisions;
- каждый релиз должен быть совместим с конкретным `alembic head`;
- миграции считаются частью релиза, а не постфактум-дополнением.

### 4. Версия parser / extractor logic

- изменения логики parser/extractor должны сопровождаться обновлением `parser_version`;
- это необходимо для traceability и безопасного reindex/backfill.

### 5. Версия AI runtime

Частью runtime contract считаются:

- embedding provider;
- embedding model;
- embedding dimensions;
- vector backend;
- chat/LLM model, если он становится частью пользовательского контракта.

Изменения в этих параметрах нужно оценивать с точки зрения:

- обратной совместимости;
- необходимости reindex/backfill;
- влияния на search quality и reproducibility ответов.

### 6. Версия контейнерных образов

- runtime images должны использовать pinned tags;
- `latest` не допускается для reproducible dev/prod-like setup;
- обновление image versions должно происходить осознанно и попадать в release notes.

## Task-oriented workflow

Из корня репозитория доступны три базовые команды:

- `task version:show` — показать текущую продуктовую версию и все заявленные version surfaces;
- `task version:set VERSION=0.2.0` — обновить `productVersion` и синхронизировать только product-version surfaces;
- `task version:check` — проверить sync surfaces и validation-only surfaces без автопереписывания последних.

Validation-only surfaces на текущем этапе включают:

- REST namespace `/api/v1`;
- OPDS namespace `/opds/v1`;
- `alembic head`;
- `parser_name` / `parser_version` traceability;
- AI runtime contract (`semantic_embedding_provider`, `semantic_embedding_model`, `semantic_embedding_dimensions`, `vector_backend`);
- pinned image tags в `infra/docker-compose.yml`.

Task `version:set` сознательно **не** меняет эти surfaces автоматически: он только синхронизирует продуктовую версию и затем валидирует весь release surface.

## Release checklist

Перед продуктовым релизом рекомендуется пройти минимум:

1. обновить changelog / release notes;
2. проверить `alembic head` и миграционный путь;
3. проверить runtime configuration changes;
4. проверить pinned image versions в `infra/docker-compose.yml`;
5. проверить version policy и release surfaces:
   - `task version:check`
6. прогнать quality gate:
   - `task backend:lint`
   - `task backend:test`
   - `task frontend:typecheck`
   - `task frontend:test`
   - `task frontend:build`

Для удобства этот preflight собран в задачу:

- `task release:check`

`task release:check` теперь запускает `task version:check` как первую стадию preflight. Если version surfaces расходятся, релиз блокируется до прохождения quality gate.

## Что должно попадать в release notes

- изменения публичного API;
- новые или обязательные миграции БД;
- изменения parser/extractor behavior;
- изменения AI runtime contract;
- изменения pinned infra/runtime versions;
- заметные UI/UX изменения пользовательских и operator-facing экранов.

Если релиз меняет product version, в release notes также должно быть понятно:

- какая версия теперь отображается в GUI;
- требуется ли оператору сверить backend/runtime metadata или выполнить миграционные действия;
- менялись ли только product-version surfaces или также validation-only release surfaces.

## Что не делать

- не менять API silently внутри того же major namespace;
- не менять embedding dimensions без отдельного migration path;
- не использовать `latest` в runtime images;
- не поддерживать отдельную вручную задаваемую GUI-версию, расходящуюся с продуктовой версией релизного среза;
- не выпускать релиз без проверки backend/frontend quality gate.