# Документация Аристотеля

Центральная навигация по документации проекта **Аристотель** (`khomeLib`).

Документация разделена по **аудиториям**. Выберите свой слой:

| Аудитория | Для кого | Начать с |
|-----------|----------|----------|
| [Пользователь](#пользовательская-документация) | Читатели и владельцы личной библиотеки | [getting-started](product/getting-started.md) |
| [Оператор](#операторская-документация) | Админ, self-host, настройка NAS и AI | [install](operator/install.md) |
| [Разработчик](#техническая-документация) | Backend, frontend, AI, ingestion | [architecture](architecture.md) |
| [Продукт и процесс](#продукт-видение-и-процесс) | Vision, MVP, roadmap, SDD | [vision](vision.md) |

---

## Пользовательская документация

Инструкции по работе с системой: каталог, читалка, личная библиотека, чат, OPDS.

| Документ | Описание | Статус |
|----------|----------|--------|
| [getting-started.md](product/getting-started.md) | Первый вход, обзор интерфейса, «продолжить чтение» | Черновик |
| [catalog.md](product/catalog.md) | Общий каталог, author-first навигация, metadata-only поиск | Черновик |
| [reader.md](product/reader.md) | Читалка: прогресс, заметки, выделения, экспорт | Черновик |
| [personal-library.md](product/personal-library.md) | Личная библиотека и полнотекстовый поиск | Черновик |
| [chat-and-ai.md](product/chat-and-ai.md) | Чат, «Школа Аристотеля», источники в ответах | Черновик |
| [opds.md](product/opds.md) | Подключение внешних читалок через OPDS | Черновик |
| [faq.md](product/faq.md) | Частые вопросы и типичные ограничения | Черновик |

---

## Операторская документация

Установка, storage roots, scan, AI-провайдеры, backup, диагностика.

| Документ | Описание | Статус |
|----------|----------|--------|
| [install.md](operator/install.md) | Установка и локальный запуск (hybrid dev, compose) | Черновик |
| [setup.md](operator/setup.md) | Рабочая копия: установка и обновление на целевом хосте | Черновик |
| [storage-roots-and-scan.md](operator/storage-roots-and-scan.md) | Источники данных, scan jobs, worker | Черновик |
| [ai-providers.md](operator/ai-providers.md) | Профили AI: `template`, Ollama, OpenRouter | Черновик |
| [configuration-reference.md](operator/configuration-reference.md) | Справочник переменных `KHOMELIB_*` | Черновик |
| [backup-and-upgrade.md](operator/backup-and-upgrade.md) | Backup, миграции, обновление версии | Черновик |
| [troubleshooting.md](operator/troubleshooting.md) | Health, логи, типичные сбои | Черновик |

См. также: [infra/README.md](../infra/README.md), [README.md](../README.md) (быстрый старт разработчика).

---

## Техническая документация

Архитектура, API, БД, ingestion, UI baseline. Основной слой для разработки и AI-агентов.

### Архитектура

| Документ | Описание |
|----------|----------|
| [architecture.md](architecture.md) | Общая архитектура системы (**canonical entry**) |
| [architecture-ai-conversational.md](architecture-ai-conversational.md) | Conversational core: retrieval, memory, LLM |
| [architecture-conversational-core.md](architecture-conversational-core.md) | UX foundations и design decisions (spec 022) |
| [ingestion.md](ingestion.md) | Pipeline индексации из storage roots |
| [catalog-search-workspace.md](catalog-search-workspace.md) | Каталог: metadata-only search workspace |
| [frontend-ui-baseline.md](frontend-ui-baseline.md) | UI stack и политика компонентов |
| [design-direction-and-homepage.md](design-direction-and-homepage.md) | Продуктовый UX (historical; см. product docs) |

### Контракты и данные

| Документ | Описание |
|----------|----------|
| [api.md](api.md) | REST API и OPDS контракт |
| [database.md](database.md) | Схема PostgreSQL и ключевые сущности |
| [versioning.md](versioning.md) | Версионная политика и release surfaces |

### ADR (Architecture Decision Records)

| ADR | Тема |
|-----|------|
| [0001](adr/0001-initial-technical-stack.md) | Стартовый технический стек |
| [0002](adr/0002-storage-model.md) | Модель хранения |
| [0003](adr/0003-lazy-full-text-storage.md) | Lazy full-text / user artifacts |
| [0004](adr/0004-platform-baseline-and-versioning.md) | Platform baseline и versioning |

### Спецификации реализации (Spec Kit)

Детальные SDD-артефакты по vertical slices: `specs/*/spec.md`, `plan.md`, `quickstart.md`.

Актуальный фокус: [specs/022-conversational-core/](../specs/022-conversational-core/).

**Правило promoted knowledge:** когда фича стабилизировалась, user/operator-часть переносится в `docs/product/` или `docs/operator/`, а spec остаётся историей решений.

---

## Продукт, видение и процесс

| Документ | Описание |
|----------|----------|
| [vision.md](vision.md) | Продуктовое видение и ключевые сценарии |
| [mvp.md](mvp.md) | Границы MVP: что входит и что нет |
| [roadmap.md](roadmap.md) | Этапы развития |
| [process.md](process.md) | Tier 0/1/2, beads, worklog, quality gates |

Для AI-агентов и onboarding разработчиков: [AGENTS.md](../AGENTS.md).

---

## Canonical vs legacy docs

Некоторые файлы **намеренно остаются** рядом с новым слоем `product/` / `operator/`:

| Роль | Где | Заметка |
|------|-----|---------|
| User / operator guides | `docs/product/`, `docs/operator/` | Короткие инструкции по аудиториям |
| Tech contracts | `api.md`, `database.md`, `ingestion.md`, ADR | Canonical для разработки |
| UX deep dives | `catalog-search-workspace.md` | Developer contract; user summary → `product/catalog.md` |
| Compose / worker notes | `infra/README.md`, `worker/README.md` | Infra-specific; общий operator flow → `docs/operator/` |
| Historical design | `design-direction-and-homepage.md` | Search-first brief; актуальный UX → `product/getting-started.md` |

При расхождении: **operator/user** — `docs/product/` и `docs/operator/`; **process** — `process.md` + `AGENTS.md`; **architecture** — `architecture.md`.

---

## Как поддерживать документацию актуальной

| Tier работы | Что обновлять |
|-------------|---------------|
| Tier 0 | Только при изменении user-visible behavior или env vars |
| Tier 1 | Соответствующая страница в `product/` или `operator/` |
| Tier 2 | `vision.md`, architecture hub, этот `index.md`, skills |

При закрытии spec — проверить: **promoted to user/operator docs?**

---

## Быстрые ссылки

- Локальный UI: `http://127.0.0.1:3000`
- Backend API: `http://127.0.0.1:8000/api/v1`
- OPDS: `http://127.0.0.1:8000/opds/v1`
- Quality gates: `task quality`, `task release:check`
- Handoff между сессиями: `worklog/YYYY-MM.md`
