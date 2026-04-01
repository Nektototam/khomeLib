# Specs

Эта папка — рабочий слой для SDD (Specification-Driven Development) в `khomeLib`.

## Зачем это нужно

Мы уже построили хороший backend foundation, но проект включает не только backend:
- `backend/` — API, ingestion, catalog, AI integration layer;
- `frontend/` — пользовательский web UI и admin UI;
- `worker/` — фоновые jobs, retry, embeddings, тяжёлый ingest;
- `infra/` — docker/dev/runtime infrastructure.

Чтобы не уйти в бесконечное backend-first развитие без продуктовой сборки, дальше мы ведём крупные изменения через небольшие спецификации.

## Статусы спецификаций

- `proposed` — идея зафиксирована, scope обсуждается;
- `in-progress` — активная реализация идёт;
- `implemented` — код написан, но acceptance ещё не полностью подтверждён;
- `verified` — acceptance criteria подтверждены кодом, тестами или ручной проверкой.

## Рекомендуемый workflow

1. Создать новую папку `specs/NNN-name/`.
2. Заполнить `spec.md` по шаблону из `specs/_template/spec.md`.
3. Сначала согласовать user scenarios, scope и acceptance criteria.
4. Только после этого начинать реализацию.
5. По мере продвижения обновлять статус и delivery slices.
6. После проверки перевести spec в `verified`.

## Ритм работы

Для `khomeLib` следующий ритм удобнее всего:
- одна спецификация = один вертикальный продуктовый slice;
- внутри slice желательно затрагивать backend + worker + frontend/API contract, а не только один слой;
- code-first допустим только для мелких локальных исправлений, но не для новых эпиков.

## Использование Speckit

В текущем shell `speckit` CLI не обнаружен в `PATH`, поэтому репозиторий не зависит от него как от обязательного инструмента.

Но структура `specs/` подготовлена так, чтобы:
- вести спецификации вручную уже сейчас;
- позже легко встроить `speckit`, если CLI будет доступен в окружении.

Если `speckit` установлен у тебя в другой shell/окружении, можно поверх этой структуры использовать его как генератор/помощник, а не как единственный источник истины.

## Первые активные спецификации

- `001-admin-ingestion-mvp` — admin ingestion как управляемый продуктовый контур;
- `002-catalog-frontend-mvp` — первый пользовательский каталог и карточка контента;
- `003-reader-mvp` — базовый browser reader и text/locator flow.
