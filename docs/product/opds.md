# OPDS

Подключение внешних читалок и приложений к каталогу Аристотеля через **OPDS 1.x** feeds.

## Содержание

- [Базовый URL](#базовый-url)
- [Что доступно через OPDS](#что-доступно-через-opds)
- [Подключение читалки](#подключение-читалки)
- [Скачивание файлов](#скачивание-файлов)
- [Поиск](#поиск)
- [Аутентификация](#аутентификация)
- [Известные ограничения](#известные-ограничения)

---

## Базовый URL

Локальная установка (backend на порту 8000):

```
http://127.0.0.1:8000/opds/v1
```

Self-host / NAS — подставьте hostname или IP сервера:

```
http://<your-host>:8000/opds/v1
https://aristotle.example/opds/v1   # если стоит reverse proxy с TLS
```

Корневой feed:

```http
GET /opds/v1
```

**Связанные документы:** [api.md](../api.md) (§ OPDS API), [mvp.md](../mvp.md)

---

## Что доступно через OPDS

| Feed | URL | Назначение |
|------|-----|------------|
| Root | `/opds/v1` | Navigation catalog — точка входа |
| Recent | `/opds/v1/navigation/recent` | Недавно добавленные книги |
| Authors | `/opds/v1/navigation/authors` | Навигация по авторам *(placeholder)* |
| Series | `/opds/v1/navigation/series` | Навигация по сериям *(placeholder)* |
| Search | `/opds/v1/search?q=...` | Metadata search |
| Acquisition | `/opds/v1/acquisition/{contentItemId}` | Redirect на скачивание файла |

OPDS и REST API используют **разные namespace**:

- REST: `/api/v1`
- OPDS: `/opds/v1`

---

## Подключение читалки

### Общий алгоритм

1. Убедитесь, что backend доступен с устройства читалки (firewall, LAN, VPN).
2. В клиенте добавьте OPDS catalog URL: `http://<host>:8000/opds/v1`.
3. Дождитесь загрузки feeds (root → recent / search).
4. Выберите книгу → acquisition → файл скачается на устройство.

### KOReader

1. **OPDS catalogs** → **Add catalog**.
2. URL: `http://<host>:8000/opds/v1`
3. Title: `Аристотель` (любое имя).
4. Откройте catalog → **Recent** или **Search**.

### Calibre

1. **Connect / share** → добавить OPDS (или через Content server / OPDS plugin в зависимости от версии).
2. Base URL: `http://<host>:8000/opds/v1`
3. Browse recent или search feed.

### Thorium / другие OPDS-клиенты

Укажите тот же base URL. Если клиент требует «OPDS 1.2» — feeds отдаются с корректным Atom/OPDS media type.

---

## Скачивание файлов

Acquisition endpoint:

```http
GET /opds/v1/acquisition/{contentItemId}
```

Поведение:

1. Находит primary file для `content_item`.
2. Возвращает **307 redirect** на `GET /api/v1/content-files/{id}/download`.
3. Клиент скачивает **исходный файл** с storage root (`fb2`, `epub`, …).

Если файла нет или путь недоступен — `404`.

> OPDS скачивает **оригиналы**, не converted exports из reader export flow.

---

## Поиск

```http
GET /opds/v1/search?q=толстой
```

Search в OPDS — **metadata-only** (как shared catalog в web UI): title, author, annotation projection. Whole-library full-text через OPDS **не** поддерживается.

Для semantic / cross-book discovery используйте web [чат](chat-and-ai.md).

---

## Аутентификация

По умолчанию OPDS feeds и download redirect **требуют аутентификации** (`KHOMELIB_ALLOW_ANONYMOUS_OPDS=false`).

Поддерживаются:
- **Session cookie** (если клиент уже авторизован в web UI);
- **HTTP Basic Auth** (`realm="Aristotle OPDS"`) — стандартный способ для e-ink читалок (KOReader, Librera, Moon+ Reader и др.).

Анонимный доступ разрешён только при явном включении `KHOMELIB_ALLOW_ANONYMOUS_OPDS=true` (не рекомендуется, если сервер доступен вне изолированной домашней сети).

Web UI (reader, `/me`, chat) по-прежнему требует [вход](getting-started.md#регистрация-и-вход).

---

## Известные ограничения

| Ограничение | Детали |
|-------------|--------|
| Authors / Series feeds | **Placeholder** до нормализации contributor/series index; сообщение в feed объясняет статус |
| Metadata-only search | Нет full-text по всем книгам |
| Форматы | Внешние читалки лучше всего с `fb2`, `epub`; PDF — по возможностям клиента |
| HTTPS | Для LAN часто HTTP; для интернета — reverse proxy с TLS |
| Personal data | OPDS не видит ваши заметки, progress, personal copies |

Текущий статус MVP (из product docs):

- acquisition redirect на реальные downloadable files — **реализовано**;
- author/series navigation — **упрощённые placeholder feeds**.

---

## Operator checklist

- [ ] Backend слушает `:8000` (или proxy path)
- [ ] Catalog populated (scan выполнен)
- [ ] Firewall пропускает OPDS с устройств читалки
- [ ] (Recommended) Network-level access control для production

**См.:** [install.md](../operator/install.md), [storage-roots-and-scan.md](../operator/storage-roots-and-scan.md)
