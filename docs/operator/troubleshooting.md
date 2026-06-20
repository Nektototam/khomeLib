# Troubleshooting

Диагностика типичных проблем при эксплуатации и локальной разработке Аристотеля.

## Содержание

- [Health и readiness](#health-и-readiness)
- [Каталог пуст](#каталог-пуст)
- [Scan job не продвигается](#scan-job-не-продвигается)
- [Worker и Redis](#worker-и-redis)
- [Frontend не видит API](#frontend-не-видит-api)
- [Chat возвращает 401](#chat-возвращает-401)
- [AI не отвечает или отвечает шаблоном](#ai-не-отвечает-или-отвечает-шаблоном)
- [Личный поиск пуст](#личный-поиск-пуст)
- [Export conversion](#export-conversion)
- [Логи и correlation ID](#логи-и-correlation-id)

---

## Health и readiness

```http
GET /api/v1/health/ready
```

| Сигнал | Значение |
|--------|----------|
| Ready | PostgreSQL + Redis доступны |
| Not ready / degraded | Одна из зависимостей недоступна |

**Типичная ошибка:** backend контейнер «up», но postgres ещё инициализируется — readiness вернёт not-ready. Поднимайте сначала `postgres` и `redis`, затем backend/worker.

```bash
cd infra && podman compose up -d postgres redis
# дождаться healthy, затем backend/worker
```

**См.:** [infra/README.md](../../infra/README.md)

---

## Каталог пуст

Пустой `/catalog` почти всегда означает **нет данных в индексе**, а не поломку frontend.

### Checklist

1. **Storage root создан?** `GET /api/v1/storage-roots`
2. **Scan выполнен?** `GET /api/v1/admin/scan-jobs` — job в terminal success?
3. **Worker был запущен** во время scan?
4. **Автор выбран в UI?** Без автора список намеренно не показывается (см. [catalog.md](../product/catalog.md))

### Быстрая проверка API

```powershell
Invoke-RestMethod -Uri http://127.0.0.1:8000/api/v1/content-items
```

Если `items` пуст — проблема до UI: scan/ingest.

**См.:** [storage-roots-and-scan.md](storage-roots-and-scan.md)

---

## Scan job не продвигается

| Шаг | Действие |
|-----|----------|
| 1 | `GET /api/v1/health/ready` — postgres + redis OK |
| 2 | Worker запущен: `task backend:worker` или `uv run python -m app.worker` |
| 3 | Redis reachable: `KHOMELIB_REDIS_URL` совпадает с compose |
| 4 | Логи: `backend/logs/worker/worker.log` |
| 5 | Admin UI: `/admin/scan-jobs` — status, stats, ошибки |

### Частые причины

- worker не запущен (job в `queued` forever);
- неверный `root_path` (файлы недоступны процессу worker);
- scan timeout на огромном архиве — используйте `max_files` для smoke (см. storage-roots doc).

---

## Worker и Redis

Scan queue по умолчанию: `khomelib:scan-jobs` (`KHOMELIB_SCAN_QUEUE_NAME`).

Проверьте:

- Redis слушает `127.0.0.1:6379` (или URL из `.env`);
- backend и worker используют **один** `.env`;
- нет второго worker с другим `REDIS_URL`, «съедающего» jobs с другого инстанса.

---

## Frontend не видит API

| Симптом | Решение |
|---------|---------|
| Network errors в browser | Проверьте `NEXT_PUBLIC_API_BASE_URL` |
| CORS errors | Frontend ходит через Next.js proxy (`app/api/internal/*-proxy/`) — открывайте UI на `:3000`, не backend напрямую |
| 502 от proxy | Backend не запущен на `:8000` |

---

## Chat возвращает 401

Chat и personalization **требуют session auth**.

1. Зарегистрируйтесь: `/register`
2. Войдите: `/login`
3. Повторите запрос в `/` или `POST /api/v1/ai/chat`

Cookie: `khomelib_session` (имя настраивается через `KHOMELIB_SESSION_COOKIE_NAME`).

---

## AI не отвечает или отвечает шаблоном

### Template provider (dev default)

```env
KHOMELIB_AI_CHAT_PROVIDER=template
```

Ответы предсказуемые и «роботизированные» — это **ожидаемо**. Для качественных ответов переключите провайдер.

### OpenRouter

- `KHOMELIB_OPENROUTER_API_KEY` задан в `.env`?
- Модель существует у провайдера?
- Таймаут: `KHOMELIB_AI_CHAT_TIMEOUT_SECONDS` (default 120)

### Ollama

- `task infra:up-ai` или ollama running?
- Модель pulled: `ollama pull qwen3.5:4b`
- `KHOMELIB_OLLAMA_BASE_URL` доступен backend-процессу

**Полный guide:** [ai-providers.md](ai-providers.md)

---

## Личный поиск пуст

Personal full-text search (`/me/search`) ищет только **materialized** personal copies.

- Книгу нужно хотя бы раз **открыть в читалке** (materialization).
- Книги, которые есть только в shared catalog, **не** попадут в personal search автоматически.
- Для поиска по всей библиотеке по смыслу — [чат](../product/chat-and-ai.md), не `/me/search`.

**См.:** [personal-library.md](../product/personal-library.md)

---

## Export conversion

Reader export требует `ebook-convert` (Calibre).

- Backend image по умолчанию **без** Calibre.
- Варианты: build с `INSTALL_CALIBRE=1` или host path в `KHOMELIB_EXPORT_CONVERTER_COMMAND`.
- Cache: `data/runtime/exports` — нужен persistent volume.

**См.:** [infra/README.md](../../infra/README.md), [configuration-reference.md](configuration-reference.md)

---

## Логи и correlation ID

| Лог | Путь |
|-----|------|
| Backend | `backend/logs/backend/backend.log` |
| Access | `backend/logs/backend/access.log` |
| Worker | `backend/logs/worker/worker.log` |
| Frontend dev | `frontend/logs/frontend-dev.log` |

Backend возвращает **`X-Request-ID`** в response headers. Логи содержат `request_id` / `job_id` — держите их в одном operator trail при разборе admin/scan flows.

Уровень логирования: `KHOMELIB_LOG_LEVEL` (default `INFO`).

**Privacy:** не логируйте содержимое chat messages и personal artifacts в operator notes — только ids/counts.

**См.:** spec [017-backend-runtime-hardening](../../specs/017-backend-runtime-hardening/spec.md)

---

## Escalation matrix

| Проблема | Первый документ | Следующий шаг |
|----------|-----------------|---------------|
| Install / ports | [install.md](install.md) | infra README |
| Scan / ingest | [storage-roots-and-scan.md](storage-roots-and-scan.md) | `ingestion.md` |
| AI config | [ai-providers.md](ai-providers.md) | `configuration-reference.md` |
| User expectations | [faq.md](../product/faq.md) | product docs |
