# Аристотель (khomeLib)

[![License](https://img.shields.io/badge/license-Apache%202.0-blue)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.4.2-brightgreen)](version.json)
[![CI Status](https://github.com/Nektototam/khomeLib/actions/workflows/ci.yml/badge.svg)](https://github.com/Nektototam/khomeLib/actions)

**Аристотель** — локальная AI-первая система управления библиотекой книг и документов с поддержкой семантического поиска, чтения и многомодальных диалогов.

Проект находится в **активной разработке** (v1.4.2). Это полнофункциональный backend/frontend skeleton с реальными обработчиками хранения, аутентификации, чтения и AI возможностями.

---

## 📦 Возможности

- **📚 Индексирование библиотеки** — поддержка NAS, локальных папок и подключаемых хранилищ
- **🔍 Поиск по метаданным** — metadata-only каталог, полнотекстовый поиск в персональной библиотеке
- **📖 Полноценная читалка** — прогресс, закладки, выделения, заметки и статистика чтения
- **🤖 AI-помощник** — вопросы к тексту, объяснения сложных мест, семантический поиск
- **🎧 TTS Audio Reader** — озвучивание глав через Google Cloud Text-to-Speech (`Chirp 3: HD`) с локальным кэшем `.m4a`
- **📊 Телеметрия LLM/TTS** — fail-soft отправка использования в Pasparto (`KHOMELIB_PASPARTO_*`)
- **💬 Conversational Core** — чат с историей, иерархическая retrieval, инструментальные действия
- **🔐 Аутентификация и роли** — базовые роли (пользователь/админ), персонализированная библиотека
- **📡 OPDS API** — интеграция с внешними читалками

---

## 🚀 Быстрый старт

### Требования

- **Python 3.13** (`>=3.13,<3.14`), **Node.js 26**+
- **PostgreSQL 18** + **pgvector** (в контейнерах или локально)
- **Redis 7.4** для фоновых задач
- **Gemini API** (`KHOMELIB_GEMINI_API_KEY`) или **OpenAI-compatible** endpoint (для AI-функций; без ключа работает `template`)

### Локальный запуск

**Гибридный режим**: контейнеры PostgreSQL/Redis + локальная разработка backend/frontend.

```bash
# Установка зависимостей
task setup

# Запуск контейнеров
task infra:up

# Миграция БД
task backend:migrate

# В трёх разных терминалах:
task backend:dev      # Terminal 1: Backend API
task backend:worker   # Terminal 2: Background worker
task frontend:dev     # Terminal 3: Frontend
```

**Приложение доступно на:**
- 🌐 Frontend: `http://127.0.0.1:3000`
- 🔌 API: `http://127.0.0.1:8000/api/v1`
- 📖 OPDS: `http://127.0.0.1:8000/opds/v1`

Детальные инструкции для разработки: [docs/operator/install.md](docs/operator/install.md).

Рабочая копия на машине, с которой пользуются Аристотелем, и перенос на другой хост: [docs/operator/setup.md](docs/operator/setup.md) (`task setup:up`, обновление — `task setup:update`).

---

## 🏗 Архитектура

| Компонент | Технология | Назначение |
|-----------|-----------|-----------|
| **Frontend** | Next.js 16, React 19, TypeScript | Web UI с reader и conversational interface |
| **Backend** | FastAPI, SQLAlchemy 2, Alembic | REST API, ORM, миграции БД |
| **Database** | PostgreSQL 18 + pgvector | Каталог, контекст пользователей, embeddings |
| **Cache/Queue** | Redis 7.4 | Background jobs (scan, index), session cache |
| **AI Runtime** | Gemini / OpenAI-compatible (`template` fallback) | Двухуровневый чат (`fast`/`strong`), embeddings |

Подробнее: [docs/architecture.md](docs/architecture.md)

---

## 📚 Документация

- **[docs/index.md](docs/index.md)** — навигация по всей документации
- **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)** — для разработчиков и контрибьюторов
- **[docs/operator/](docs/operator/)** — для операторов и пользователей
- **[specs/](specs/)** — детальные спецификации feature slices

---

## 🛠 Разработка и контрибьюции

### Запуск тестов

```bash
# Backend: pytest
cd backend && uv run pytest

# Frontend: Vitest
cd frontend && npm run test
```

### Quality gates

```bash
task quality          # Все тесты + линтеры
task version:check    # Валидация версионной политики
task release:check    # Полная pre-release валидация
```

### Процесс разработки

1. Создайте ветку: `git checkout -b feature/description`
2. Пишите код, следуя [Conventional Commits](https://www.conventionalcommits.org/)
3. Запустите `task quality` локально
4. Откройте Pull Request

Подробнее: [CONTRIBUTING.md](CONTRIBUTING.md) и [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)

---

## 🔧 Конфигурация

### Переменные окружения

```bash
# Database
KHOMELIB_DATABASE_URL=postgresql+psycopg://user:pass@localhost/khomelib

# Redis
KHOMELIB_REDIS_URL=redis://localhost:6379/0

# AI (опционально)
KHOMELIB_AI_CHAT_PROVIDER=template      # или: gemini, openai_compatible
KHOMELIB_GEMINI_API_KEY=...             # если используется gemini

# Централизованный учёт LLM/TTS в Pasparto (опционально)
KHOMELIB_PASPARTO_BASE_URL=...
KHOMELIB_PASPARTO_API_KEY=...           # = SERVICE_API_KEY в Pasparto
```

Полный пример: [.env.example](.env.example)

---

## 📋 Tech Stack

- **Backend**: Python 3.13, FastAPI, SQLAlchemy 2, Alembic
- **Database**: PostgreSQL 18 + pgvector
- **Frontend**: Node.js 26, Next.js 16, React 19, TypeScript
- **UI**: Tailwind CSS, Radix UI, shadcn/ui
- **AI**: Google Gemini (direct) / OpenAI-compatible fallback (`template` по умолчанию)
- **Deployment**: Docker Compose (pinned image versions, no `latest`)

Детальнее: [docs/adr/](docs/adr/)

---

## 🤝 Контрибьюции

Приветствуем issue, PR и feedback!

Прежде чем начинать:
1. Прочитайте [CONTRIBUTING.md](CONTRIBUTING.md)
2. Запустите `task quality` локально
3. Откройте PR с чётким описанием изменений

---

## 📝 Лицензия

Проект распространяется под лицензией **Apache 2.0**. Подробнее: [LICENSE](LICENSE)

---

## 💬 Контакт и поддержка

- **🔒 Security Issues**: [SECURITY.md](SECURITY.md)
- **❓ Вопросы и идеи**: GitHub Issues
- **💭 Дискуссии**: GitHub Discussions
