# Storage roots и scan

Подключение источников книг (NAS, локальные папки, внешние диски) и индексация каталога.

## Содержание

- [Модель storage roots](#модель-storage-roots)
- [Создание источника](#создание-источника)
- [Запуск scan](#запуск-scan)
- [Worker и очередь](#worker-и-очередь)
- [Мониторинг scan jobs](#мониторинг-scan-jobs)
- [Smoke library для тестов](#smoke-library-для-тестов)
- [Типичные проблемы](#типичные-проблемы)

---

## Модель storage roots

**Storage root** — зарегистрированный источник файлов, который система сканирует и индексирует. Книги и документы **остаются на месте** (NAS, локальная папка, внешний диск); в PostgreSQL хранится только индекс и метаданные.

Типичные `source_type`:

| Тип | Пример |
|-----|--------|
| `nas` | UNC-путь к share на NAS |
| `local` | Папка на хосте сервера |
| `external` | Внешний диск или отдельный mount |
| `documents` | Каталог документов вне основной книжной библиотеки |

Ключевые поля при создании:

| Поле | Назначение |
|------|------------|
| `name` | Человекочитаемое имя источника |
| `root_path` | Физический путь (валидируется, дубликаты запрещены) |
| `scan_mode` | `manual` или `scheduled` |
| `trust_level` | `normal`, `high` и др. — влияет на ingest-политику |
| `priority` | Приоритет при конфликтах и выборе источника |

**Связанные документы:** [architecture.md](../architecture.md), [ingestion.md](../ingestion.md), [api.md](../api.md) (§ Storage Roots API)

### INPX для копии Флибусты

Если это выгрузка Флибусты и рядом с zip лежит `*.inpx` (обычно в корне шары), положите файл в корень storage root или в один подкаталог. Scan подхватит его сам: авторы, серии и жанры попадут в каталог без распаковки каждого fb2.

Если библиотека уже просканирована, а INPX добавили позже — один раз запустите scan с `mode: full` (или обновите mtime у `.inpx`). Иначе incremental fast-skip может не перечитать уже известные архивы.

Для обычных папок с документами INPX не нужен и не ожидается.

---

## Создание источника

### Через API

Требуется активная сессия admin-пользователя.

```http
POST /api/v1/storage-roots
Content-Type: application/json

{
  "name": "Research Docs",
  "sourceType": "documents",
  "rootPath": "D:\\Docs\\Research",
  "scanMode": "manual",
  "trustLevel": "normal",
  "priority": 200
}
```

Ответ содержит `id` нового источника — он понадобится для scan.

### Пример: Windows PowerShell (smoke library)

Убедитесь, что backend запущен на `http://127.0.0.1:8000` и вы залогинены как admin (session cookie).

**Шаг 1 — создать storage root:**

```powershell
$root = Invoke-RestMethod `
  -Uri http://127.0.0.1:8000/api/v1/storage-roots `
  -Method Post `
  -ContentType 'application/json' `
  -Body (@{
    name = 'Local Smoke Library'
    source_type = 'documents'
    root_path = 'C:\path\to\khomeLib\data\smoke-library'
    scan_mode = 'manual'
    trust_level = 'normal'
    priority = 100
  } | ConvertTo-Json)

$root.id
```

**Шаг 2 — запустить scan** (подставьте `$root.id`):

```powershell
Invoke-RestMethod `
  -Uri http://127.0.0.1:8000/api/v1/admin/scan `
  -Method Post `
  -ContentType 'application/json' `
  -Body (@{
    storage_root_ids = @($root.id)
    mode = 'full'
  } | ConvertTo-Json)
```

**Шаг 3 — проверить каталог:**

```powershell
Invoke-RestMethod -Uri http://127.0.0.1:8000/api/v1/content-items
```

После успешного scan откройте `http://127.0.0.1:3000/catalog`.

> **Примечание:** путь `root_path` должен быть доступен процессу backend/worker. При hybrid dev backend работает на хосте — используйте локальный путь. В контейнерном режиме путь должен быть смонтирован внутрь контейнера.

---

## Запуск scan

### Admin scan (рекомендуется для операторских сценариев)

```http
POST /api/v1/admin/scan
Content-Type: application/json

{
  "storage_root_ids": ["uuid"],
  "mode": "full"
}
```

Режимы:

- `full` — полное сканирование источника;
- `incremental` — только изменения с последнего прогона.

Для больших архивов (Flibusta-style ZIP) используйте ограничители smoke-прогона:

```json
{
  "storage_root_ids": ["uuid"],
  "mode": "incremental",
  "max_files": 25,
  "max_archive_members_per_archive": 5
}
```

### Scan одного источника

```http
POST /api/v1/storage-roots/{storageRootId}/scan
```

Возвращает `job_id` со статусом `queued`.

**Worker обязан быть запущен**, иначе job останется в очереди и каталог не наполнится.

---

## Worker и очередь

Scan jobs ставятся в Redis-очередь (по умолчанию `khomelib:scan-jobs`). Отдельный worker-процесс забирает job, выполняет ingestion и обновляет `scan_jobs.stats`.

Запуск worker (hybrid dev):

```bash
cd backend
uv run python -m app.worker
```

Эквивалент через Taskfile:

```bash
task backend:worker
```

Логи: `backend/logs/worker/worker.log`

Ingest **не выполняется** внутри HTTP request/response — только через worker.

**Связанные документы:** spec [005-async-scan-worker](../../specs/005-async-scan-worker/spec.md), [infra/README.md](../../infra/README.md)

---

## Мониторинг scan jobs

### UI

- `/admin/scan-jobs` — список и статусы jobs (operator shell).

### API

| Endpoint | Назначение |
|----------|------------|
| `GET /api/v1/admin/scan-jobs` | Список jobs (фильтр по `storage_root_id`, статусу) |
| `GET /api/v1/admin/scan-jobs/{jobId}` | Детали одного job |
| `POST /api/v1/admin/scan-jobs/{jobId}/pause` | Пауза |
| `POST /api/v1/admin/scan-jobs/{jobId}/cancel` | Отмена |
| `POST /api/v1/admin/scan-jobs/{jobId}/resume` | Возобновление |
| `GET /api/v1/admin/ingest-events` | События ingestion для диагностики |

### Статистика источника

```http
GET /api/v1/storage-roots/{storageRootId}/stats
```

Возвращает число файлов, книг, документов и агрегаты по источнику.

---

## Smoke library для тестов

В репозитории есть готовая папка с sample-файлами:

```
<repo-root>/data/smoke-library
```

Поддерживаемые форматы для MVP: `fb2`, `epub`, `txt`, ограниченно `pdf`.

Используйте её для первого ingest-прогона без подключения реальной NAS-библиотеки.

---

## Типичные проблемы

| Симптом | Что проверить |
|---------|---------------|
| Каталог пуст после scan | Worker запущен? Job завершился без ошибок? |
| Job не продвигается | `GET /api/v1/health/ready` — postgres + redis OK? |
| Ошибки доступа к файлам | `root_path` существует и readable для процесса worker |
| Долгий scan большого архива | Ограничители `max_files`, `max_archive_members_per_archive` |

Подробнее: [troubleshooting.md](troubleshooting.md)
