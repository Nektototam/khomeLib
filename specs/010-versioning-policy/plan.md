# Implementation Plan: Versioning policy implementation

**Branch**: `[010-versioning-policy]` | **Date**: 2026-04-04 | **Spec**: `D:\khomeLib\specs\010-versioning-policy\spec.md`
**Input**: Feature specification from `/specs/010-versioning-policy/spec.md`

## Summary

Реализовать репозиторно-центричную версионную политику для `Аристотеля`: ввести корневой `version.json` как канонический source of truth для продуктовой версии, синхронизировать от него product-version surfaces в backend/frontend и GUI, добавить task-oriented workflow (`version:show`, `version:set`, `version:check`) и встроить version validation в существующий `task release:check`. При этом API namespace, Alembic state, parser/extractor version, AI runtime contract и pinned image versions остаются validation-only surfaces: их нужно явно показывать в отчётах и релизной проверке, но не переписывать автоматически.

## Technical Context

**Language/Version**: Python 3.13 for repo-level version helper and backend integration; TypeScript 5.x / Node.js 22 LTS for frontend integration; JSON as the canonical version manifest format  
**Primary Dependencies**: Taskfile, `uv`, FastAPI, Pydantic Settings, Next.js 16 App Router, React 19, Vitest, pytest, Python standard library JSON/TOML tooling  
**Storage**: Root `version.json` for canonical product version + declarative surface descriptors; existing PostgreSQL/Alembic, parser metadata, AI settings, and `infra/docker-compose.yml` remain validation surfaces rather than new persisted stores  
**Testing**: pytest for version helper/task logic and backend metadata sync, Vitest for GUI-visible version behavior, terminal/task smoke for version workflows, existing `release:check` gate for end-to-end preflight  
**Target Platform**: Local Windows development, Linux/container runtime, and repo-root task execution from `D:\khomeLib`  
**Project Type**: Multi-surface web product repository with backend, frontend, worker, infra, docs, and Taskfile automation  
**Performance Goals**: `task version:show` and `task version:check` should complete in a few seconds on a ready local workspace; `task version:set VERSION=x.y.z` should complete in under 10 seconds before optional quality gates; full release preflight should remain within the current <15 minute success criterion  
**Constraints**: Local-first release workflow; no silent API namespace changes; auto-update only product-version surfaces; validation-only surfaces must never be rewritten automatically; pinned image policy must remain enforceable; existing `task release:check` remains the canonical preflight entry point  
**Scale/Scope**: One canonical manifest, a small set of auto-synced product surfaces (root manifest, backend metadata, frontend metadata, GUI-visible version), and several validation-only surface families across backend, infra, and docs

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First**: PASS — version management is fully local, repo-based, and does not introduce cloud release tooling or external services.
- **II. Vertical Slices over Layer-Only Work**: PASS — the slice spans release docs/contracts, task workflow, backend metadata, and GUI-visible versioning rather than stopping at one layer.
- **III. Persisted Ingestion Truth**: PASS — no ingest source-of-truth is replaced; validated-only surfaces explicitly preserve Alembic, parser traceability, and AI runtime contracts as authoritative operational signals.
- **IV. Contract-Driven, Test-Backed Delivery**: PASS — the plan defines a manifest schema contract, task workflow contract, backend/frontend sync behavior, and automated validation expectations.
- **V. Simplicity, Observability, and Evolutionary Design**: PASS — the design introduces a single root manifest plus lightweight tasks, avoids auto-mutating sensitive surfaces, and makes release drift observable before publication.

## Project Structure

### Documentation (this feature)

```text
specs/010-versioning-policy/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── version-json.schema.json
│   └── version-tasks.md
└── tasks.md
```

### Source Code (repository root)

```text
Taskfile.yml
version.json
scripts/
└── versioning/
    └── manage_version.py

backend/
├── pyproject.toml
├── app/
│   ├── main.py
│   ├── core/
│   │   └── config.py
│   └── schemas/
│       └── common.py
└── tests/
    ├── test_health.py
    └── test_versioning.py

frontend/
├── package.json
├── app/
│   └── layout.tsx
├── lib/
│   └── app-version.ts
└── tests/
    └── unit/
        └── app-version.spec.ts

infra/
└── docker-compose.yml

docs/
├── versioning.md
└── adr/
    └── 0004-platform-baseline-and-versioning.md
```

**Structure Decision**: Выбран repo-root vertical slice, потому что фича охватывает общий релизный манифест, Taskfile automation, backend metadata, frontend GUI-visible version и validation-only release surfaces. Новая логика version workflow должна жить рядом с `Taskfile.yml` и читаться из корневого `version.json`, а не расползаться по runtime-специфичным папкам без общего центра.

## Phase 0 Research Output

- Канонический source of truth для продуктовой версии — корневой `version.json`, содержащий `productVersion` и декларативные surface descriptors.
- Version tasks должны автоматически обновлять только product-version surfaces; API namespace, DB state, parser/extractor version, AI runtime contract и pinned image versions остаются validation-only surfaces.
- Самый простой и тестируемый способ реализации task workflow — Taskfile команды поверх небольшого Python helper, запускаемого через существующий `uv`-ориентированный toolchain.
- Backend и frontend package/runtime metadata стоит сделать производными от корневой продуктовой версии, чтобы убрать unmanaged literals и снизить риск GUI/runtime drift.
- `task release:check` должен быть расширен version validation, а не заменён отдельным параллельным preflight.

## Phase 1 Design Output

- `data-model.md` определяет `VersionManifest`, `VersionSurfaceDescriptor`, `ProductVersionSurface`, `ValidatedVersionSurface`, результаты sync/check и release report.
- `contracts/version-json.schema.json` фиксирует минимальный формальный контракт корневого манифеста версии.
- `contracts/version-tasks.md` фиксирует поведение `task version:show`, `task version:set`, `task version:check` и интеграцию с `task release:check`.
- `quickstart.md` описывает локальный workflow просмотра, установки и проверки версии, включая smoke-проверку GUI-visible version.

## Implementation Notes

1. **Manifest and task foundation first**: добавить корневой `version.json`, helper для чтения/валидации/синхронизации и новые `version:*` задачи в `Taskfile.yml`.
2. **Derived product surfaces second**: синхронизировать backend/frontend metadata от `version.json` и убрать хрупкие ручные literals там, где продуктовая версия должна быть производной.
3. **GUI and backend metadata alignment third**: убедиться, что GUI-visible version и backend-visible app metadata получают согласованную версию из синхронизируемых surfaces.
4. **Validation-only reporting fourth**: реализовать проверки API namespace, Alembic state, parser traceability, AI runtime contract и pinned images как report-only surfaces.
5. **Release gate integration last**: встроить `task version:check` в `task release:check`, покрыть это автоматическими тестами и обновить docs при необходимости.

## Risks and Mitigations

- **Risk**: `version.json` начнёт дублировать слишком много operational state и превратится в несинхронизируемый snapshot.  
  **Mitigation**: хранить только `productVersion` и декларативные surface descriptors, а не полный runtime snapshot.
- **Risk**: task automation начнёт тихо переписывать чувствительные release surfaces вроде API namespace или pinned image versions.  
  **Mitigation**: в контракте и реализации жёстко разделить `sync` и `validate` surfaces; на уровне schema/logic разрешить `sync` только для category `product`.
- **Risk**: backend/frontend по-прежнему будут держать unmanaged version literals и создадут drift despite new tasks.  
  **Mitigation**: переводить runtime-visible version surfaces в derived/synced state и тестировать их against the manifest.
- **Risk**: релизная проверка станет сложнее и менее понятной для команды.  
  **Mitigation**: сохранить один вход `task release:check`, а version validation сделать его первой и явно объяснимой стадией.

## Post-Design Constitution Check

- **I. Local-First and Privacy-First**: PASS — дизайн опирается только на локальные файлы, существующий toolchain и локальный GUI/runtime.
- **II. Vertical Slices over Layer-Only Work**: PASS — дизайн охватывает docs, tasks, backend metadata и GUI-visible version как единый slice.
- **III. Persisted Ingestion Truth**: PASS — Alembic/parser/AI runtime surfaces остаются validation-only и не размывают существующие operational truths.
- **IV. Contract-Driven, Test-Backed Delivery**: PASS — есть schema contract, task contract, data model и ожидаемое automated validation coverage.
- **V. Simplicity, Observability, and Evolutionary Design**: PASS — один manifest, один helper, один release gate, отчётность по surfaces и минимум новой сложности.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | — | — |
