# Implementation Plan: Scan Job Lifecycle Controls

**Branch**: `[009-scan-job-controls]` | **Date**: 2026-04-03 | **Spec**: `D:\khomeLib\specs\009-scan-job-controls\spec.md`  
**Input**: Feature specification from `/specs/009-scan-job-controls/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command. See `.specify/templates/plan-template.md` for the execution workflow.

## Summary

Добавить управляемый lifecycle для persisted `scan_jobs`: операторские действия `cancel`, `pause`, `resume`, `delete` должны проходить через существующий admin API/UI, не создавать новую историю при resume, не откатывать уже сохранённые ingest-артефакты и опираться на кооперативные checkpoint-based остановки внутри текущего Redis-backed worker pipeline.

## Technical Context

**Language/Version**: Python 3.13, TypeScript 5.8, Node.js 22+  
**Primary Dependencies**: FastAPI, SQLAlchemy 2, Pydantic, Redis-backed queue helpers, Next.js App Router, React 19, Vitest  
**Storage**: PostgreSQL-backed persisted operational truth (`scan_jobs`, `ingest_events`, `content_items`, `content_files`, `content_texts`, `text_chunks`), SQLite for tests, Redis for queue/control signaling  
**Testing**: `pytest`, backend API/worker tests, frontend Vitest integration smoke, manual admin/browser validation  
**Target Platform**: Local browser-based admin flow with backend + worker on Windows/Linux dev setups
**Project Type**: Full-stack vertical slice (backend contract + worker behavior + frontend admin UI)  
**Performance Goals**: control actions should return quickly, UI should reflect requested/acknowledged lifecycle changes within the existing live-refresh window, and pause/cancel should stop further material progress at cooperative checkpoints instead of waiting for full job completion  
**Constraints**: Local-first/offline-capable behavior, preserve existing `/api/v1/admin/scan` + `/api/v1/admin/scan-jobs*` surface, delete must not remove catalog/ingest data, current worker is single-loop Redis dequeue without preemption, bulk operations remain out of scope  
**Scale/Scope**: Single operator managing long-running NAS/ZIP scans, one job action at a time, potentially aggregated multi-root jobs that must resume with the same persisted identity

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First**: PASS — lifecycle controls operate entirely on local persisted jobs, local worker execution, and local admin UI.
- **II. Vertical Slices over Layer-Only Work**: PASS — the feature spans persisted state, admin API contracts, worker behavior, and operator-visible frontend controls.
- **III. Persisted Ingestion Truth**: PASS — design keeps `scan_jobs` and `ingest_events` as operational truth and explicitly avoids delete-as-data-rollback.
- **IV. Contract-Driven, Test-Backed Delivery**: PASS — the plan requires explicit API/control contracts, worker transition tests, and frontend smoke coverage.
- **V. Simplicity, Observability, and Evolutionary Design**: PASS — the design extends the current coarse-grained worker with cooperative checkpoints instead of replacing it with a heavier orchestration model.

## Project Structure

### Documentation (this feature)

```text
specs/009-scan-job-controls/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    └── scan-job-lifecycle-api.md
```

### Source Code (repository root)

```text
backend/
├── alembic/
│   └── versions/
├── app/
│   ├── api/
│   │   └── routes/
│   │       └── admin.py
│   ├── models/
│   │   └── scan_job.py
│   ├── schemas/
│   │   └── admin.py
│   └── services/
│       ├── admin.py
│       ├── ingestion.py
│       ├── scan_queue.py
│       └── scan_worker.py
└── tests/
    ├── test_admin_api.py
    └── test_scan_worker.py

frontend/
├── app/
│   └── admin/
│       ├── actions.ts
│       └── scan-jobs/
│           ├── page.tsx
│           └── [id]/page.tsx
├── components/
│   └── admin/
│       ├── live-scan-job-detail.tsx
│       ├── live-scan-jobs-page.tsx
│       ├── scan-job-detail.tsx
│       ├── scan-job-status-badge.tsx
│       └── scan-jobs-table.tsx
├── lib/
│   ├── api/
│   │   └── admin.ts
│   └── types/
│       └── admin.ts
└── tests/
    └── integration/
        └── admin-scan-jobs.spec.ts
```

**Structure Decision**: использовать уже существующий full-stack admin slice вокруг `scan_jobs`: расширить persisted модель и backend routes в `backend/app`, затем подключить server actions, live views и таблицу/детальную карточку во `frontend/`, не создавая параллельный control service или отдельный job-management UI.

## Phase 0 Research Output

- Для `resume` недостаточно текущих `storage_root_id` и `stats`; job должен хранить исходный request payload, иначе aggregated multi-root job нельзя корректно восстановить.
- Семаника `delete` должна быть soft-delete/archive на уровне истории job, а не физическое удаление operational truth, чтобы не нарушать конституционный принцип persisted ingestion truth.
- Pause/cancel требуют кооперативного механизма: текущий worker не умеет прерывать `run_basic_scan()` извне, поэтому нужны control requests + регулярные checkpoint checks внутри ingestion loop.
- `resume` должен переиспользовать тот же `scan_job.id` и persisted progress checkpoint, а не создавать клон job, иначе ломается требование про ту же самую историю задачи.
- Existing admin UI уже имеет live refresh; cheapest vertical-slice path — добавить lifecycle actions через existing admin API helpers/server actions и расширенный `ScanJobDto`, а не вводить отдельный transport.

## Phase 1 Design Output

- `research.md` фиксирует решения по soft-delete, cooperative control requests, persisted request payload и checkpoint-based resume.
- `data-model.md` описывает расширение `scan_jobs` новыми lifecycle states и служебными persisted полями для control requests, checkpoint и archiving.
- `contracts/scan-job-lifecycle-api.md` формализует новые admin endpoints, расширенный `ScanJobDto`, конфликтные состояния и delete semantics.
- `quickstart.md` описывает targeted/backend/frontend validation path и ручной smoke flow через admin UI.

## Implementation Notes

1. **Persistence-first backend slice**: сначала расширить `scan_jobs` schema/migration и DTO, затем вводить control endpoints и worker checks.
2. **Cooperative interruption**: pause/cancel должны проверяться на безопасных границах (между roots/files и перед финальными commits), а не через hard-stop процесса.
3. **Resume by requeueing same job**: resume очищает pending pause markers, сохраняет checkpoint, переводит job обратно в `queued`, затем worker продолжает по той же записи.
4. **History delete, not data rollback**: delete скрывает job из стандартных list/detail flows и не трогает уже сохранённые content/ingest артефакты.

## Risks and Mitigations

- **Risk**: текущий file discovery order не гарантирует стабильный checkpoint resume.  
  **Mitigation**: закрепить deterministic ordering по relative path / archive member path before relying on checkpoint cursors.
- **Risk**: pause/cancel запрос может прийти между двумя commits и визуально выглядеть "медленным".  
  **Mitigation**: expose `requested_action` in DTO so UI can show that control request accepted even before worker acknowledgement.
- **Risk**: aggregated jobs (`storage_root_id = null`) нельзя корректно возобновить без полного исходного payload.  
  **Mitigation**: persist original request payload on the job itself.
- **Risk**: hard delete of `scan_jobs` would break operational debugging of partial ingest.  
  **Mitigation**: use archive semantics and exclude archived jobs from default admin reads.

## Post-Design Constitution Check

- **I. Local-First and Privacy-First**: PASS — design stays entirely local and requires no cloud control plane.
- **II. Vertical Slices over Layer-Only Work**: PASS — backend, worker, persistence, and frontend operator flows remain part of one deliverable slice.
- **III. Persisted Ingestion Truth**: PASS — delete is scoped to job history visibility only; discovered/extracted data remains persisted truth.
- **IV. Contract-Driven, Test-Backed Delivery**: PASS — design artifacts explicitly define lifecycle contracts, conflict responses, and validation steps.
- **V. Simplicity, Observability, and Evolutionary Design**: PASS — extends the current worker incrementally with control metadata and checkpoints instead of introducing a new orchestration subsystem.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | — | — |
