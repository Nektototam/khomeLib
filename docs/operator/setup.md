# Рабочая копия на целевом хосте

Как поставить Аристотель на машину, с которой им пользуются, и как обновлять эту копию. Отладочный запуск описан в [install.md](install.md): там `task setup` ставит зависимости, а `task infra:up` поднимает только Postgres и Redis.

Рабочая копия — отдельный Compose-проект `khomelib` из каталога `setup/`. Открывается один адрес. За ним чат; каталог, читалка и OPDS идут через тот же адрес.

## Содержание

- [Что нужно на хосте](#что-нужно-на-хосте)
- [Из чего состоит копия](#из-чего-состоит-копия)
- [Первая установка](#первая-установка)
- [Копия уже существующей базы](#копия-уже-существующей-базы)
- [Проверка](#проверка)
- [Обновление](#обновление)
- [Удаление](#удаление)
- [Перенос на другой хост](#перенос-на-другой-хост)
- [Деплой готовыми образами на другой хост](#деплой-готовыми-образами-на-другой-хост)
- [Команды](#команды)
- [HTTPS](#https-и-ярлык-на-планшете)
- [Рядом с отладочным стеком](#рядом-с-отладочным-стеком)

---

## Что нужно на хосте

| Компонент | Зачем |
|-----------|--------|
| Podman или Docker Compose | Сборка и запуск |
| Task (`go-task`) | Команды из корня репозитория |
| Git и исходники | Образы собираются на самом хосте |
| Каталог с книгами | Виден контейнерному runtime |
| Сеть | Первая сборка скачивает базовые образы и пакеты frontend |

Python, Node и локальный Postgres на хосте не нужны. Их версии зафиксированы в образах: Python 3.13, Node 26.13.0, `pgvector/pgvector:pg18`, `redis:7.4-alpine`, Caddy 2.11.9.

---

## Из чего состоит копия

| Сервис | Образ | Куда смотрит снаружи |
|--------|--------|----------------------|
| Caddy | `caddy:2.11.9-alpine` | Два порта: `SETUP_HTTP_PORT` (по умолчанию `8080`, LAN HTTPS) и `SETUP_TUNNEL_PORT` (по умолчанию `8081`, HTTP для Cloudflare Tunnel `cloudflared`) |
| frontend | собирается из `frontend/Dockerfile` | Только внутри сети Compose |
| backend | собирается из `backend/Dockerfile` | Только внутри сети Compose |
| worker | тот же образ, что и backend | Только внутри сети Compose |
| Postgres 18 + pgvector | `pgvector/pgvector:pg18` | Порт на хост не публикуется |
| Redis 7.4 | `redis:7.4-alpine` | Порт на хост не публикуется |

Caddy отдаёт сайт на frontend, а `/api/v1` и `/opds` — на backend. Страницы Next.js под `/api/internal` остаются на frontend: через них браузер ходит в API. В образ frontend вшит адрес `http://backend:8000/api/v1`: это имя сервиса внутри Compose, на хосте его менять не нужно.

Книги монтируются в backend и worker только на чтение, в каталог `/library`. В базе хранится путь корня, а файлы лежат относительно него.

Данные Postgres, Redis и runtime (экспорт, логи) лежат в томах проекта `khomelib`. `task setup:down` контейнеры останавливает, тома оставляет. `task setup:remove CONFIRM=yes` удаляет и тома.

---

## Первая установка

Из корня репозитория:

```bash
task setup:env
```

Команда создаёт `setup/.env`, если файла ещё нет. Дальше в нём задаются:

| Переменная | Значение |
|------------|----------|
| `POSTGRES_PASSWORD` | Свой пароль. `change-me` установка не примет. Без символов `@`, `:`, `/`, `#`. |
| `KHOMELIB_LIBRARY_PATH` | Существующий каталог книг на хосте, например `D:/library` или `/mnt/library`. |
| `SETUP_HTTP_PORT` | Порт сайта. `8080`, если на этой же машине уже открыт отладочный порт `3000`. Снаружи это HTTPS. |
| `KHOMELIB_PUBLIC_HOST` | Адрес в сертификате: IP или имя, которым открывают сайт с других устройств. |
| `KHOMELIB_AI_CHAT_PROVIDER` | Провайдер чата. `template` только поднимает стек без модели. |

Профили чата: [ai-providers.md](ai-providers.md). Для Ollama на том же хосте оставьте `KHOMELIB_OLLAMA_BASE_URL=http://host.docker.internal:11434`. Модель по-прежнему скачивается в Ollama на хосте, второй Ollama эта копия не запускает.

Запуск:

```bash
task setup:up
```

Задача собирает образы, дожидается готовности и применяет миграции Alembic. Первый раз это занимает заметное время: скачиваются базовые образы и зависимости frontend.

Дальше:

1. Откройте `https://127.0.0.1:8080/` (или выбранный порт и `KHOMELIB_PUBLIC_HOST`). Это чат. Сертификат свой: страница `/install` объясняет, как доверить его планшету и поставить ярлык.
2. Зарегистрируйте первого пользователя на `/register`. Он получает роль admin.
3. В админке добавьте storage root с путём `/library` — это путь внутри контейнера, а не путь на хосте.
4. Запустите полное сканирование. Пока оно идёт, каталог заполняется через worker.

Проверка: [ниже](#проверка).

---

## Копия уже существующей базы

Так переносится уже проиндексированная библиотека, без повторного сканирования сотен тысяч файлов.

На машине, где база уже работает:

```bash
task backend:db-dump
```

Дамп появляется в `data/runtime/db-backups/`. Для уже поднятой рабочей копии ту же роль выполняет `task setup:dump`.

На целевом хосте положите файл дампа в `data/runtime/db-backups/`, подготовьте `setup/.env` и выполните:

```bash
task setup:up
task setup:restore FILE=khomelib-20261107-120000.dump
task setup:set-library-path PATH=/library
task setup:check
```

`FILE` — имя файла в `data/runtime/db-backups`, без каталога. Restore останавливает backend и worker, возвращает их и после загрузки снова применяет миграции. Если дамп снят с этой же версии, миграция ничего не меняет.

`setup:set-library-path` нужен, когда в дампе записан путь отладочной машины, например `D:\library`. В контейнере книги лежат в `/library`. Если в базе несколько источников (`storage_roots.root_path` уникален для каждого корня), задача выведет список ID и попросит явно выбрать один корень: `task setup:set-library-path PATH=/library ID=<storage_root_id>`. Для каждого дополнительного корня в контейнере нужно отдельное монтирование (например `/library-extra`).

Пустая база в этом шаге не нуждается: путь `/library` задаётся при добавлении storage root в админке.

---

## Проверка

```bash
task setup:check
```

Задача проверяет **шесть** адресов на опубликованном порту:

| Адрес | Ожидание |
|-------|----------|
| `/api/v1/health/ready` | `status` равен `ok`: Postgres и Redis доступны |
| `/opds/v1` | `200` или `401` (HTTP Basic Auth включён по умолчанию) |
| `/` | Сайт открывается |
| `/manifest.webmanifest` | PWA-манифест доступен |
| `/sw.js` | Service Worker доступен |
| `/install/root.crt` | Корневой сертификат LAN CA доступен |

Вручную после входа: чат отвечает, каталог показывает книги, worker не завершается с ошибкой (`task setup:logs`).

---

## Обновление

На целевом хосте, из корня репозитория:

```bash
git pull
task setup:update
```

`setup:update` по порядку:

1. Пишет дамп текущей базы в `data/runtime/db-backups/`.
2. Скачивает новые образы Postgres, Redis и Caddy.
3. Пересобирает образы приложения и поднимает контейнеры (`setup:up`, внутри него миграции).
4. Проверяет сайт, readiness и OPDS (`setup:check`).

Перед рискованным обновлением дамп уже лежит на диске. Вернуть базу:

```bash
task setup:restore FILE=khomelib-YYYYMMDD-HHMMSS.dump
```

Имя файла печатает `task setup:dump`. Код при этом должен соответствовать схеме дампа: при откате базы откатитесь и на тот коммит, с которого дамп снят, затем снова `task setup:up`.

Миграции только вперёд. `alembic downgrade` на рабочей копии не используется.

Что хранить отдельно от обновления:

| Данные | Где |
|--------|-----|
| База | Том Postgres и дампы в `data/runtime/db-backups/` |
| `setup/.env` | Пароли и ключи. В git не входит |
| Книги | Каталог из `KHOMELIB_LIBRARY_PATH`. Это источник файлов, не копия внутри образа |
| Runtime | Том с экспортом и логами. Кэш разговоров можно не переносить |

Подробнее про состав резервной копии: [backup-and-upgrade.md](backup-and-upgrade.md).

---

## Удаление

Остановить копию и сохранить базу:

```bash
task setup:down
```

Удалить копию вместе с базой, Redis и runtime-томом:

```bash
task setup:remove CONFIRM=yes
```

Каталог книг, `setup/.env` и дампы в `data/runtime/db-backups/` остаются. Образы `pgvector/pgvector:pg18` и `redis:7.4-alpine` тоже остаются: ими пользуется отладочный стек. Локальные образы приложения задача снимает. Чтобы убрать и дампы, удалите каталог `data/runtime/db-backups/` отдельно.

`setup/.env` нужен самой команде удаления: без него Compose не разбирает файл. После удаления файл можно стереть вручную.

---

## Перенос на другой хост

Образы в реестр не публикуются. На новом хосте они собираются из того же коммита.

1. На старом хосте: `task setup:dump`.
2. Перенесите файл дампа, `setup/.env` и доступ к каталогу книг.
3. На новом хосте клонируйте тот же коммит.
4. Положите дамп в `data/runtime/db-backups/`, а `.env` — в `setup/.env`.
5. `KHOMELIB_LIBRARY_PATH` укажите уже для нового хоста. Внутри контейнера путь остаётся `/library`.
6. Выполните:

```bash
task setup:up
task setup:restore FILE=khomelib-YYYYMMDD-HHMMSS.dump
task setup:check
```

Если в перенесённой базе `root_path` уже `/library`, `setup:set-library-path` не нужен. Redis можно не копировать: очередь на новом хосте пустая.

Порт меняется переменной `SETUP_HTTP_PORT`. После смены порта достаточно `task setup:up`.

---

## Деплой готовыми образами на другой хост

Если целевой сервер не должен собирать Docker/Podman-образы сам и на нём **нет git-репозитория и `task`**, на сервере достаточно держать только минимальный набор файлов деплоя (например в `~/khomelib/`):

- `version.json`
- `setup/docker-compose.yml`, `setup/Caddyfile`, `setup/install.html`, `setup/scripts/`
- `setup/.env` и (при необходимости) `setup/docker-compose.override.yml` — настраиваются один раз на сервере и при обновлениях не перезаписываются

1. **Один раз создайте и заполните боевой конфиг** на dev-хосте (файл в gitignore, кодировка UTF-8 без BOM):

```bash
task deploy:env
# заполните DEPLOY_USER, POSTGRES_PASSWORD, KHOMELIB_LIBRARY_PATH (Linux-путь на сервере) и API-ключи
task deploy:check
```

2. **Соберите образы (`linux/amd64`), соберите bundle и отправьте всё на Ubuntu (`192.168.1.112`)** одной командой:

```bash
task deploy:prepare
```

Что делает `task deploy:prepare` (через [prepare_deploy.py](../../scripts/deploy/prepare_deploy.py)):
- проверяет `setup/.env.prod` (пароль БД без `@ : / #`, POSIX-путь библиотеки, порты `SETUP_HTTP_PORT`/`SETUP_TUNNEL_PORT`) без вывода секретов;
- собирает `khomelib-setup-backend:local` и `khomelib-setup-frontend:local` под `linux/amd64` (в образ `frontend` вшивается `KHOMELIB_BUILD_ID`);
- выгружает образы в `data/runtime/khomelib-images.tar` и считает его SHA-256;
- упаковывает `data/runtime/khomelib-deploy-bundle.tar.gz` с Unix `LF`-окончаниями и правами (`version.json`, `setup/docker-compose.yml`, `setup/Caddyfile`, `setup/install.html`, `setup/scripts/*`, `setup/.env` без `DEPLOY_*` переменных с правами `0600`, опциональный `setup/docker-compose.override.prod.yml` → `setup/docker-compose.override.yml`, и `deploy-manifest.json`);
- создаёт резервную копию прежнего `~/khomelib/setup/.env` на сервере (если он был), отправляет оба архива одним `scp` и распаковывает конфиги.

Полезные опциональные параметры: `TARGET=user@host`, `REMOTE_DIR=/opt/khomelib`, `SKIP_BUILD=1`, `NO_ENV=1`. Отдельные шаги: `task deploy:build`, `task deploy:stage`, `task deploy:push`.

3. **На целевом сервере Ubuntu** выполните финальную команду (её также печатает `task deploy:prepare`):

```bash
sh setup/scripts/deploy-prebuilt.sh ./khomelib-images.tar
```

Скрипт сам проверяет SHA-256 по `deploy-manifest.json`, выставляет `chmod 600 setup/.env`, определяет `docker`/`podman`, автоматически подхватывает `setup/docker-compose.override.yml` (если он есть), снимает бэкап PostgreSQL **только если есть новые миграции Alembic** (для принудительного дампа используйте `--backup`), загружает и удаляет tar-архив, поднимает контейнеры с `--no-build`, применяет миграции Alembic, проверяет доступность `/library`, HTTPS (`:8080`) и HTTP-порта туннеля (`:8081`) и печатает активный `KHOMELIB_BUILD_ID`. Полезные флаги: `--backup`, `--skip-backup`, `--keep-tar`, `--no-load`.

### NFS-шары (QNAP/Synology), права контейнера и пути после переноса

- **Права на NFS (`UID 10001`):** контейнеры `backend` и `worker` по умолчанию работают от `khomelib` (`10001:10001`). Если `ls /library` внутри `backend` возвращает `Permission denied` при том, что на хосте папка доступна пользователю (например `uid=1000`), NAS по NFSv4 (`sec=sys`) отклоняет неизвестный `UID 10001`. Решается один раз на сервере через `setup/docker-compose.override.yml`:

  ```yaml
  services:
    backend:
      user: "1000:1000"
    worker:
      user: "1000:1000"
  ```

  Один раз выдайте права этому `UID:GID` на том `/data` и пересоздайте контейнеры:

  ```bash
  docker compose --env-file setup/.env -f setup/docker-compose.yml exec -T -u 0 backend chown -R 1000:1000 /data
  docker compose --env-file setup/.env -f setup/docker-compose.yml -f setup/docker-compose.override.yml up -d --no-build --force-recreate backend worker
  ```

  В тот же `setup/docker-compose.override.yml` выносите дополнительные монтирования (например `/mnt/nas-saved:/library-saved:ro`), чтобы их не затирать при обновлении `setup/docker-compose.yml`.

- **Точный путь корня (`storage_roots.root_path`) и `is_available`:**
  - `root_path` в БД должен указывать на точную папку **внутри контейнера**, относительно которой сохранены `content_files.relative_path` (например `/library/fb2.Flibusta.Net`, если в `KHOMELIB_LIBRARY_PATH` смонтирован родительский `/mnt/nas-libs`, а архивы лежат в подпапке `fb2.Flibusta.Net`). Проверить:
    ```bash
    $COMPOSE exec -T backend ls -la /library
    $COMPOSE exec -T postgres psql -U khomelib -d khomelib -c "SELECT id, name, root_path FROM storage_roots;"
    ```
  - Если до починки прав или пути уже запускался скан и пометил файлы недоступными (`is_available = false`), читалка будет выдавать ошибку, пока флаг не сброшен. Вернуть доступность после проверки пути:
    ```bash
    $COMPOSE exec -T postgres psql -U khomelib -d khomelib -c "UPDATE content_files SET is_available = true WHERE storage_root_id = '<storage_root_id>' AND is_available = false;"
    ```

---

## Команды

Все команды запускаются из корня репозитория.

| Команда | Действие |
|---------|----------|
| `task setup:env` | Создать `setup/.env` из примера, не затирая существующий |
| `task setup:build` | Собрать образы |
| `task setup:up` | Собрать, поднять и применить миграции |
| `task setup:down` | Остановить контейнеры, тома сохранить |
| `task setup:ps` | Список контейнеров |
| `task setup:logs` | Журнал всех сервисов |
| `task setup:migrate` | `alembic upgrade head` в backend |
| `task setup:check` | Сайт, readiness и OPDS |
| `task setup:dump` | Дамп Postgres в `data/runtime/db-backups/` |
| `task setup:restore FILE=<имя>` | Восстановить дамп из этого каталога |
| `task setup:set-library-path PATH=/library` | Записать путь корня внутри контейнера |
| `task setup:update` | Дамп, обновление базовых образов, пересборка, миграции, проверка |
| `task deploy:env` | Создать `setup/.env.prod` из шаблона для Ubuntu |
| `task deploy:check` | Проверить `setup/.env.prod` без вывода секретов |
| `task deploy:build` | Собрать `linux/amd64` образы `backend` и `frontend` |
| `task deploy:stage` | Собрать образы, выгрузить tar и упаковать `khomelib-deploy-bundle.tar.gz` |
| `task deploy:push` | Отправить подготовленные архивы и конфиги на Ubuntu (`192.168.1.112`) |
| `task deploy:prepare` | Полная подготовка на dev-хосте: проверка + сборка + экспорт + отправка |
| `task setup:export-images` | Выгрузить образы `backend` и `frontend` в `data/runtime/khomelib-images.tar` |
| `task setup:import-images FILE=<путь>` | Загрузить образы из tar-архива на целевом хосте |
| `task setup:up-prebuilt` | Поднять стек без сборки (`--no-build`), применить миграции и проверить |
| `task setup:remove CONFIRM=yes` | Удалить контейнеры и тома рабочей копии |

`task setup` к этой копии не относится: она ставит зависимости для разработки.

---

## HTTPS и ярлык на планшете

Caddy слушает HTTPS на опубликованном порту и выпускает сертификат своим центром на имя из `KHOMELIB_PUBLIC_HOST`. Корень центра лежит в томе `caddy-data` и переживает перезапуск, поэтому на планшет его ставят один раз. Если адрес машины сменился, поправьте `KHOMELIB_PUBLIC_HOST` и выполните `task setup:up`: подпись та же.

С другого устройства откройте `https://<KHOMELIB_PUBLIC_HOST>:8080/install`, скачайте сертификат и установите его как CA. После этого браузер предлагает «Установить приложение»: ярлык открывает чат без адресной строки. Пока сертификат не доверен, установка не пройдёт.

`KHOMELIB_SESSION_SECURE` в этой копии включён самим Compose. На Windows Podman публикует порт только на localhost, поэтому для других устройств нужна пересылка `netsh` на адрес машины. На Linux тот же порт слушает все интерфейсы без неё.

---

## Рядом с отладочным стеком

На машине разработчика рабочая копия может стоять одновременно с отладкой.

| | Отладка | Рабочая копия |
|--|---------|----------------|
| Команды | `task infra:up`, `task backend:dev`, `task frontend:dev` | `task setup:up` |
| Сайт | `http://127.0.0.1:3000` | `https://127.0.0.1:8080` |
| Postgres на хосте | `5432` | Порт не опубликован |
| Тома | проект `infra` | проект `khomelib` |
| Контейнеры | `khomelib-postgres`, `khomelib-redis` | `khomelib-setup-*` |

Общий том базы им не нужен. Дамп — единственный способ передать данные из отладки в рабочую копию. `task infra:up-full` рабочую копию не заменяет: тот compose монтирует исходники и включает `--reload`, а сайт в него не входит.
