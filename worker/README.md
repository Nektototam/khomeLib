# Worker

> **Operator guide:** scan jobs, очередь, smoke — [docs/operator/storage-roots-and-scan.md](../docs/operator/storage-roots-and-scan.md).  
> **Этот файл** — worker CLI flags и compose-заметки; entrypoint в коде: `backend/app/worker.py`.

Здесь зафиксированы developer/operator notes по фоновой обработке.

## Что уже есть

- Redis-backed очередь для `scan_job`;
- worker entrypoint на базе backend-кода: `python -m app.worker`;
- queued execution path для `POST /api/v1/admin/scan`;
- инкрементальное обновление `scan_jobs.stats` во время фонового scan.

## Локальный запуск

### Через локальный Python-процесс

Из `backend/`:

- `uv run python -m app.worker`

Этот режим теперь работает как long-running daemon: worker продолжает ждать новые jobs после idle timeout Redis polling, а не завершает процесс сам по себе.

Для разового прогона одной задачи из очереди:

- `uv run python -m app.worker --once`

Для явного пакетного режима: обработать накопившиеся `scan` jobs и завершиться, когда очередь опустеет:

- `uv run python -m app.worker --batch`

Для controlled exit после первого пустого poll-цикла:

- `uv run python -m app.worker --idle-exit`

Логи worker пишутся в `backend/logs/worker/worker.log` с ротацией. Тот же logging stack пишет API/runtime логи в `backend/logs/backend/`.

### Через compose

Из `infra/`:

- `podman compose up -d postgres redis backend worker`

## Что ещё впереди

- finer-grained worker stages для тяжёлых шагов ingest;
- retry/backoff policy;
- embeddings/reindex/backfill jobs как отдельные будущие stages;
- отдельный operator-facing admin UI для наблюдения progress.
