# AI-провайдеры

Настройка chat-модели и embedding-провайдеров для Аристотеля.

## Содержание

- [Обзор провайдеров](#обзор-провайдеров)
- [Быстрый старт: .env](#быстрый-старт-env)
- [Профиль: template (offline dev)](#профиль-template-offline-dev)
- [Профиль: Gemini (direct cloud — рекомендуемый)](#профиль-gemini-direct-cloud--рекомендуемый)
- [Профиль: OpenAI-compatible (fallback)](#профиль-openai-compatible-fallback)
- [Embeddings и semantic layer](#embeddings-и-semantic-layer)
- [Smoke chat](#smoke-chat)
- [Admin eval](#admin-eval)
- [Безопасность](#безопасность)

---

## Обзор провайдеров

| Provider | Назначение | Когда использовать |
|----------|------------|-------------------|
| `template` | Deterministic fallback без внешних API | Dev, smoke, CI, offline-демо |
| `gemini` | Прямой доступ к Google Gemini (`google-genai` SDK) | Основной продуктовый режим с двухтировым роутингом (`fast`/`strong`) |
| `openai_compatible` | Любой OpenAI-compatible endpoint | Запасной режим (локальный Ollama/vLLM/LM Studio или иной API) |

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
KHOMELIB_AI_CHAT_MODEL=gemini-3.5-flash-lite
KHOMELIB_AI_CHAT_TEMPERATURE=0.2
KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS=2048
KHOMELIB_AI_CHAT_CONTEXT_BUDGET_CHARS=32000
```

**Что ожидать:**

- Ответы **детерминированы** и предсказуемы — удобно для smoke/regression без затрат на API.
- Качество и глубина ответов **не** соответствуют реальной LLM; это не продуктовый режим для конечного пользователя.
- Retrieval и sources по-прежнему работают — template provider подставляет шаблонный текст поверх реального контекста.

Используйте для: локальной разработки, проверки auth/chat pipeline, admin eval без внешних зависимостей.

---

## Профиль: Gemini (direct cloud — рекомендуемый)

Прямое подключение к Google Gemini через официальный `google-genai` SDK без агрегаторов, с поддержкой двухтирового роутинга (`fast` для планирования инструментов и простых ходов, `strong` для кросс-книжного синтеза и `llm_judge`).

**Шаг 1 — получить API key** в Google AI Studio. Для приватности личных заметок и фрагментов книг рекомендуется **Paid API tier** (данные не используются для дообучения моделей).

**Шаг 2 — настроить `.env`:**

```env
KHOMELIB_AI_CHAT_PROVIDER=gemini
KHOMELIB_GEMINI_API_KEY=AIza...
# Префикс gemini: или models/ опционален — нормализуется автоматически
KHOMELIB_AI_CHAT_MODEL=gemini-3.5-flash-lite
KHOMELIB_AI_CHAT_MODEL_FAST=gemini-3.5-flash-lite
KHOMELIB_AI_CHAT_MODEL_STRONG=gemini-3.8-flash

KHOMELIB_AI_CHAT_TEMPERATURE=0.2
KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS=2048
KHOMELIB_AI_CHAT_CONTEXT_BUDGET_CHARS=32000
KHOMELIB_AI_CHAT_REASONING_EFFORT=low
```

**Примечания:**

- Ключ храните **только** в `.env` (файл в `.gitignore`).
- На шаге планирования инструментов (`planning`) используется минимальный поддерживаемый уровень thinking (`MINIMAL` для Flash-Lite и `LOW` для Flash/Pro), чтобы не тратить лишние output-токены на выбор инструмента.
- Для `llm_judge` в Gemini используется нативный Structured Output (`response_schema`).

---

## Профиль: OpenAI-compatible (fallback)

Запасной профиль для любого OpenAI-совместимого API (`/chat/completions`), включая локальные серверы (Ollama `/v1`, vLLM, LM Studio) или альтернативные облачные эндпоинты:

```env
KHOMELIB_AI_CHAT_PROVIDER=openai_compatible
KHOMELIB_OPENAI_COMPATIBLE_BASE_URL=http://localhost:11434/v1
KHOMELIB_OPENAI_COMPATIBLE_API_KEY=ollama
KHOMELIB_AI_CHAT_MODEL=qwen3.5:4b
```

Если для локальной модели не нужен огромный контекст, можно уменьшить `KHOMELIB_AI_CHAT_CONTEXT_BUDGET_CHARS` (например, до `6000`).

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

## Smoke chat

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
- `KHOMELIB_GEMINI_API_KEY` и ключи fallback-провайдеров — только в локальном `.env` или secrets manager на production-хосте.
- Для Gemini используйте Paid API tier, чтобы содержимое личной библиотеки не использовалось для обучения моделей.
- `template` provider безопасен для публичных dev-инстансов (нет исходящих вызовов к LLM).

Пользовательское описание AI-возможностей: [chat-and-ai.md](../product/chat-and-ai.md)
