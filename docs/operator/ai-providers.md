# AI-провайдеры

Настройка chat-модели и embedding-провайдеров для Аристотеля.

## Содержание

- [Обзор провайдеров](#обзор-провайдеров)
- [Быстрый старт: .env](#быстрый-старт-env)
- [Профиль: template (offline dev)](#профиль-template-offline-dev)
- [Профиль: Ollama (локальная модель)](#профиль-ollama-локальная-модель)
- [Профиль: OpenRouter (cloud)](#профиль-openrouter-cloud)
- [Embeddings и semantic layer](#embeddings-и-semantic-layer)
- [Warmup и smoke chat](#warmup-и-smoke-chat)
- [Admin eval](#admin-eval)
- [Безопасность](#безопасность)

---

## Обзор провайдеров

| Provider | Назначение | Когда использовать |
|----------|------------|-------------------|
| `template` | Deterministic fallback без внешних API | Dev, smoke, CI, offline-демо |
| `ollama` | Локальная LLM через `/api/chat` | Приватность, self-host без облака |
| `openrouter` | Cloud models (OpenAI-compatible) | Качество ответов, production-like |

Chat provider задаётся переменной `KHOMELIB_AI_CHAT_PROVIDER`. Embeddings и rerank настраиваются отдельно.

**Связанные документы:** [architecture-ai-conversational.md](../architecture-ai-conversational.md), [configuration-reference.md](configuration-reference.md), `.env.example`

---

## Быстрый старт: .env

1. Скопируйте `.env.example` → `.env` в **корне репозитория**.
2. Backend, worker и compose читают один и тот же `.env`.
3. После изменения `.env` перезапустите backend.

Безопасный профиль по умолчанию (работает без API keys):

```env
KHOMELIB_AI_CHAT_PROVIDER=template
```

---

## Профиль: template (offline dev)

```env
KHOMELIB_AI_CHAT_PROVIDER=template
KHOMELIB_AI_CHAT_MODEL=qwen3.5:4b
KHOMELIB_AI_CHAT_TEMPERATURE=0.2
KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS=900
KHOMELIB_AI_CHAT_WARMUP_ENABLED=false
```

**Что ожидать:**

- Ответы **детерминированы** и предсказуемы — удобно для smoke/regression без затрат на API.
- Качество и глубина ответов **не** соответствуют реальной LLM; это не продуктовый режим для конечного пользователя.
- Retrieval и sources по-прежнему работают — template provider подставляет шаблонный текст поверх реального контекста.

Используйте для: локальной разработки, проверки auth/chat pipeline, admin eval без внешних зависимостей.

---

## Профиль: Ollama (локальная модель)

**Шаг 1 — поднять Ollama** (опциональный compose profile):

```bash
task infra:up-ai
# или: podman compose --profile ai up -d ollama
```

**Шаг 2 — загрузить модель** (вручную в Ollama):

```bash
ollama pull qwen3.5:4b
```

**Шаг 3 — настроить `.env`:**

```env
KHOMELIB_AI_CHAT_PROVIDER=ollama
KHOMELIB_OLLAMA_BASE_URL=http://localhost:11434
KHOMELIB_AI_CHAT_MODEL=qwen3.5:4b
KHOMELIB_AI_CHAT_KEEP_ALIVE=-1
KHOMELIB_AI_CHAT_WARMUP_ENABLED=true
KHOMELIB_AI_CHAT_WARMUP_TIMEOUT_SECONDS=180

# Опционально — embeddings через Ollama:
# KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER=ollama
# KHOMELIB_SEMANTIC_EMBEDDING_MODEL=nomic-embed-text
```

**Примечания:**

- `KHOMELIB_OLLAMA_BASE_URL` должен быть доступен процессу backend.
- Warmup (`KHOMELIB_AI_CHAT_WARMUP_ENABLED=true`) сокращает latency первого запроса после старта.
- Качество зависит от выбранной модели и ресурсов хоста (RAM, GPU).

---

## Профиль: OpenRouter (cloud)

**Шаг 1 — получить API key** на [openrouter.ai](https://openrouter.ai).

**Шаг 2 — настроить `.env`:**

```env
KHOMELIB_AI_CHAT_PROVIDER=openrouter
KHOMELIB_OPENROUTER_API_KEY=sk-or-...
KHOMELIB_OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
KHOMELIB_OPENROUTER_SITE_URL=https://your-host.example
KHOMELIB_OPENROUTER_SITE_NAME=Аристотель

KHOMELIB_AI_CHAT_MODEL=deepseek/deepseek-v4-flash
KHOMELIB_AI_CHAT_TEMPERATURE=0.15
KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS=1200
KHOMELIB_AI_CHAT_REASONING_EFFORT=low
KHOMELIB_AI_CHAT_REASONING_MAX_TOKENS=512

# Опционально — rerank через OpenRouter:
# KHOMELIB_SEMANTIC_RERANK_PROVIDER=openrouter
# KHOMELIB_SEMANTIC_RERANK_MODEL=cohere/rerank-4-fast
```

**Примечания:**

- Ключ храните **только** в `.env` (файл в `.gitignore`).
- `KHOMELIB_OPENROUTER_SITE_URL` и `SITE_NAME` — рекомендуемые метаданные для OpenRouter dashboard.
- Модель можно менять без изменения кода; следите за лимитами и стоимостью.

---

## Embeddings и semantic layer

Отдельно от chat provider:

| Переменная | Default (dev) | Назначение |
|------------|---------------|------------|
| `KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER` | `local-hash` | Провайдер эмбеддингов |
| `KHOMELIB_SEMANTIC_EMBEDDING_MODEL` | `local-hash-v2` | Модель эмбеддингов |
| `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` | `64` | Размерность вектора |
| `KHOMELIB_VECTOR_BACKEND` | `pgvector` | Хранилище векторов |
| `KHOMELIB_SEMANTIC_RERANK_PROVIDER` | `none` | Rerank (опционально) |

`local-hash` — лёгкий deterministic провайдер для dev без GPU/API. Для production-like semantic search рассмотрите Ollama embeddings или cloud rerank (см. закомментированные блоки в `.env.example`).

Conversation cache TTL (transient chunks непрочитанных книг):

```env
KHOMELIB_CONVERSATION_CACHE_TTL_MINUTES=45
```

---

## Warmup и smoke chat

### Session auth обязателен

Chat endpoints требуют активную сессию. Если `POST /api/v1/ai/chat` или UI `/chat` возвращает `401`:

1. Зарегистрируйтесь на `/register`.
2. Войдите на `/login`.
3. Первый зарегистрированный пользователь автоматически получает роль **admin**.

### Smoke через UI

1. Убедитесь, что `KHOMELIB_AI_CHAT_PROVIDER=template` (или выбранный провайдер доступен).
2. Откройте `http://127.0.0.1:3000/` (главная = чат).
3. Отправьте сообщение — ответ должен содержать текст и блок sources (если retrieval нашёл контекст).

### Smoke через API

```http
POST /api/v1/ai/chat
Cookie: khomelib_session=...

{
  "message": "Что есть в моей библиотеке?"
}
```

---

## Admin eval

Conversational regression smoke для оператора:

| Surface | URL / endpoint |
|---------|----------------|
| UI | `/admin/eval` |
| API | `POST /api/v1/admin/eval/conversational` |

Eval выполняется **синхронно** и рассчитан на небольшой golden/regression набор, а не на batch runner по всей библиотеке.

**Связанные документы:** spec [022-conversational-core](../../specs/022-conversational-core/spec.md)

---

## Безопасность

- Не коммитьте `.env` и API keys.
- OpenRouter key — только в локальном `.env` или secrets manager на production-хосте.
- `template` provider безопасен для публичных dev-инстансов (нет исходящих вызовов к LLM).
- Для Ollama убедитесь, что порт `11434` не exposed в интернет без аутентификации.

Пользовательское описание AI-возможностей: [chat-and-ai.md](../product/chat-and-ai.md)
