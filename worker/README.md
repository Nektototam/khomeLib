# Worker

Здесь размещаются фоновые задачи: сканирование, парсинг форматов, извлечение текста, embeddings и переиндексация.

## Что уже есть

- Redis-backed очередь для `scan_job`;
- Redis-backed очередь для `embedding` jobs;
- worker entrypoint на базе backend-кода: `python -m app.worker`;
- queued execution path для `POST /api/v1/admin/scan`;
- queued execution path для bounded embeddings backfill и background semantic prep;
- инкрементальное обновление `scan_jobs.stats` во время фонового scan.

## Локальный запуск

### Через локальный Python-процесс

Из `backend/`:

- `uv run python -m app.worker`

Этот режим теперь работает как long-running daemon: worker продолжает ждать новые jobs после idle timeout Redis polling, а не завершает процесс сам по себе.

Для разового прогона одной задачи из очереди:

- `uv run python -m app.worker --once`

Для явного пакетного режима: обработать накопившиеся `scan` и `embedding` jobs и завершиться, когда обе очереди опустеют:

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
- embeddings/reindex jobs;
- отдельный operator-facing admin UI для наблюдения progress.
