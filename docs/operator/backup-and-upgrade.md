# Backup и обновление

Резервное копирование данных и безопасное обновление версии Аристотеля.

## Содержание

- [Что нужно сохранять](#что-нужно-сохранять)
- [Backup PostgreSQL](#backup-postgresql)
- [Backup runtime-данных](#backup-runtime-данных)
- [Backup storage roots](#backup-storage-roots)
- [Восстановление БД](#восстановление-бд)
- [Обновление версии](#обновление-версии)
- [Миграции Alembic](#миграции-alembic)
- [Release checklist](#release-checklist)

---

## Что нужно сохранять

| Компонент | Где | Критичность | Backup |
|-----------|-----|-------------|--------|
| **PostgreSQL** | Docker volume / host PG | Высокая | `task backend:db-dump` |
| **`data/runtime/`** | personal artifacts, exports, conversation caches | Средняя–высокая | Копия каталога |
| **Storage roots** | NAS, локальные папки | **Источник правды** | Отдельно от Аристотеля |
| **`.env`** | secrets, DB URL, API keys | Высокая | Secure store вне git |

```mermaid
flowchart TB
  subgraph critical ["Критично для восстановления системы"]
    PG[PostgreSQL index + users + conversations]
    RT[data/runtime personal artifacts]
  end
  subgraph source ["Источник книг — отдельный backup"]
    SR[Storage roots files]
  end
  PG --> Restore[Restore Aristotle]
  RT --> Restore
  SR --> Reindex[Re-scan if PG lost but files remain]
```

**Связанные документы:** [adr/0002-storage-model.md](../adr/0002-storage-model.md), [configuration-reference.md](configuration-reference.md)

---

## Backup PostgreSQL

### Через Taskfile (рекомендуется)

```bash
task backend:db-dump
```

Вызывает `python -m app.db_admin dump` — создаёт dump текущей БД из `KHOMELIB_DATABASE_URL`.

### Куда пишется dump

По умолчанию:

```
data/runtime/db-backups/<database-name>-YYYYMMDD-HHMMSS.dump   # PostgreSQL
data/runtime/db-backups/<database-name>-YYYYMMDD-HHMMSS.sql    # SQLite (tests)
```

Каталог настраивается: `KHOMELIB_DATABASE_BACKUP_DIR` (default `data/runtime/db-backups`).

### Явный путь

```bash
cd backend
uv run python -m app.db_admin dump --output /path/to/backup.dump
```

### PostgreSQL вручную (pg_dump)

Если нужен нативный инструмент:

```bash
pg_dump -Fc -h 127.0.0.1 -U khomelib -d khomelib -f khomelib-backup.dump
```

Параметры возьмите из `KHOMELIB_DATABASE_URL`.

### Рекомендации

- Делайте dump **перед** upgrade и крупными миграциями.
- Храните backups **вне** машины с единственной копией данных.
- Для production — scheduled dumps + retention policy.

---

## Backup runtime-данных

Каталог `KHOMELIB_RUNTIME_DATA_DIR` (default `data/runtime/`):

| Подкаталог | Содержимое |
|------------|------------|
| `exports/` | Converted reader export files (Calibre cache) |
| `db-backups/` | Database dumps |
| user artifacts paths | Materialized personal texts (layout зависит от deployment) |
| `conversation-caches/` | Transient on-demand chunks (можно не backup'ить — TTL) |

```bash
# Пример: архив runtime (PowerShell)
Compress-Archive -Path C:\path\to\khomeLib\data\runtime -DestinationPath C:\path\to\backups\aristotle-runtime.zip
```

При restore PG **и** runtime personal artifacts пользователи сохранят materialized copies без повторного extraction.

---

## Backup storage roots

Книги **не хранятся целиком в PostgreSQL**. Если потеряны только PG + runtime, но storage roots целы:

1. Restore empty PG или fresh install;
2. Заново зарегистрируйте storage roots с **теми же paths**;
3. Запустите **full scan** — индекс восстановится из файлов.

Если потеряны **файлы на NAS** — backup PG не вернёт книги. Backup NAS — отдельная операторская задача.

---

## Восстановление БД

### Через Taskfile

```bash
task backend:db-restore FILE=data/runtime/db-backups/khomelib-20260620-120000.dump
```

Требует `--force` acknowledgement внутри CLI (destructive overwrite).

Эквивалент:

```bash
cd backend
uv run python -m app.db_admin restore path/to/backup.dump --force
```

### Перед restore

1. **Остановите** backend и worker (нет активных connections).
2. Убедитесь, что dump совместим с текущей major версией schema (или restore на matching release tag).
3. После restore: `task backend:migrate` — если код новее dump (осторожно; test на копии).

### SQLite (dev/tests)

Поддерживается `.sql` dump для SQLite backend; in-memory SQLite не backup'ится.

---

## Обновление версии

Типичный operator flow:

```bash
git pull --rebase
task setup                    # deps если изменились lockfiles
cp .env.example .env          # только если появились новые vars — merge вручную
task version:check            # product + validation surfaces
task backend:migrate          # alembic upgrade head
task release:check            # перед production cut (optional but recommended)
# restart backend, worker, frontend
```

На целевом хосте, где Аристотель запущен рабочей копией, обновление другое:

```bash
git pull
task setup:update
```

Эта команда снимает дамп, пересобирает образы, применяет миграции и проверяет сайт. Порядок, откат и перенос на другой хост: [setup.md](setup.md).

### Product version

Каноническая версия: `version.json` → синхронизация в `backend/pyproject.toml`, `frontend/package.json`.

```bash
task version:show
task version:set VERSION=0.2.0   # только maintainer
```

GUI показывает product version из synced surfaces.

**Связанные документы:** [versioning.md](../versioning.md)

---

## Миграции Alembic

```bash
task backend:migrate
# или: cd backend && uv run alembic upgrade head
```

### Validation surface

`alembic head` — **validation-only surface** в `task version:check`. Release с расхождением head и ожидаемого revision блокирует preflight.

### Rollback policy

- **Production:** предпочитайте forward-fix migration, не `alembic downgrade`, unless tested.
- Перед risky migration — **db-dump**.
- Downgrade не гарантирован для всех revisions — проверяйте конкретную миграцию.

### После миграции с embedding/schema changes

Некоторые изменения требуют reindex/backfill (embeddings, parser version). Смотрите release notes и affected specs.

---

## Release checklist

Минимальный preflight:

```bash
task release:check
```

Эквивалент по шагам:

1. `task version:check` — product version sync + validation surfaces (API `/api/v1`, OPDS `/opds/v1`, alembic head, AI runtime contract, pinned docker images)
2. `task backend:lint` + `task backend:test`
3. `task frontend:typecheck` + `task frontend:lint` + `task frontend:test`
4. `task frontend:build`

### Что включить в release notes

- breaking / new API endpoints;
- обязательные миграции;
- изменения parser/extractor → возможный re-scan;
- изменения AI runtime (provider, dimensions) → reindex implications;
- pinned infra image bumps;
- заметные UX changes (chat-first, catalog, reader).

### Post-release operator actions

- [ ] `alembic upgrade head` на production DB
- [ ] restart worker (scan queue)
- [ ] verify `health/ready`
- [ ] smoke: catalog + login + chat
- [ ] OPDS acquisition smoke (если используется)

---

## Связанные документы

- [install.md](install.md)
- [troubleshooting.md](troubleshooting.md)
- [configuration-reference.md](configuration-reference.md)
