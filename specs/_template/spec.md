# Spec: <title>

- ID: `<NNN-name>`
- Status: `proposed`
- Owners: `<owner or team>`
- Last Updated: `<YYYY-MM-DD>`

## Problem

Кратко описать, какую пользовательскую или системную проблему решает эта спецификация.

## User Scenarios

1. Какой основной end-to-end сценарий должен стать возможным?
2. Кто пользователь/оператор этого сценария?
3. Как выглядит успешный результат с его точки зрения?

## Scope

### In
- Что входит в текущий slice.

### Out
- Что сознательно не входит и откладывается.

## Design Notes

### Domain / Data
- какие сущности БД или доменные модели затрагиваются;
- какие новые инварианты появляются.

### API / Contracts
- какие маршруты, DTO, worker events или UI contracts меняются.

### UI / UX
- какие пользовательские экраны, состояния, сообщения или admin flows нужны.

### Operational Notes
- что важно для фоновых jobs, observability, retry, конфигурации и dev workflow.

## Acceptance Criteria

- [ ] критерий 1
- [ ] критерий 2
- [ ] критерий 3

## Delivery Slices

1. Slice A — минимальный сквозной контур.
2. Slice B — улучшение качества и observability.
3. Slice C — polish / next-step extension.

## Verification

Опиши, как именно будет подтверждаться готовность:
- unit/integration tests;
- ручной сценарий;
- UI acceptance;
- smoke checks.
