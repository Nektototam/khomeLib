# Specs

Эта папка — рабочий слой для Spec Kit в проекте `Аристотель`.

## Зачем это нужно

Мы уже построили хороший backend foundation, но проект включает не только backend:

- `backend/` — API, ingestion, catalog, AI integration layer;
- `frontend/` — пользовательский web UI и admin UI;
- `worker/` — фоновые jobs, retry, embeddings, тяжёлый ingest;
- `infra/` — docker/dev/runtime infrastructure.

Чтобы не уйти в бесконечное backend-first развитие без продуктовой сборки, дальше мы ведём крупные изменения через спецификации, совместимые с официальным GitHub Spec Kit.

## Канонический workflow

1. Уточнить проектные правила в `.specify/memory/constitution.md`.
2. Вести входящий backlog и ticket-level orchestration через `beads`, если задача ещё не созрела до отдельной спецификации.
3. Создать или обновить feature spec в `specs/NNN-name/spec.md` по шаблону Spec Kit.
4. Использовать `/speckit.specify`, затем при необходимости `/speckit.clarify`.
5. Построить `plan.md` через `/speckit.plan`.
6. Построить `tasks.md` через `/speckit.tasks`.
7. Только затем переходить к реализации.

> `beads` в этом проекте — это слой управления тикетами и backlog, а `specs/` — слой execution-grade спецификаций. Они не конфликтуют: bead может быть входной точкой для будущего `spec`, но не заменяет его.

## Что считается правильной спецификацией

- `spec.md` должен соответствовать структуре Spec Kit: user stories, edge cases, requirements, success criteria, assumptions.
- Дополнительные артефакты (`plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/`, `tasks.md`) создаются по мере движения команды Spec Kit.
- Старые произвольные шаблоны в репозитории больше не являются источником истины.

## Как читать старые спецификации после смены reader/storage стратегии

- исторические спецификации фиксируют решения своего этапа и могут упоминать устаревшие предположения о старом reader/storage дизайне;
- каноническая актуальная стратегия хранения текста описана в `docs/adr/0003-lazy-full-text-storage.md`, `docs/database.md` и актуальных README;
- при расхождении между старым spec-артефактом и каноническими docs источником истины считается актуальная документация и текущая реализация.

## Ритм работы

Для `Аристотеля` следующий ритм удобнее всего:

- одна спецификация = один вертикальный продуктовый slice;
- внутри slice желательно затрагивать backend + worker + frontend/API contract, а не только один слой;
- code-first допустим только для мелких локальных исправлений, но не для новых эпиков.

## Использование Spec Kit

Репозиторий уже инициализирован официальным Spec Kit. На Windows текущий рекомендованный запуск для existing repo выглядит так:

- `uvx --from git+https://github.com/github/spec-kit.git specify init . --script ps`

В репозитории уже добавлены slash-команды и agent/prompts для Copilot, поэтому дальше работаем именно через поток `/speckit.*` и артефакты в `.specify/` + `specs/`.

## Первые активные спецификации

- `001-admin-ingestion-mvp` — admin ingestion как управляемый продуктовый контур;
- `002-catalog-frontend-mvp` — первый пользовательский каталог и карточка контента;
- `003-reader-mvp` — базовый browser reader и text/locator flow.
