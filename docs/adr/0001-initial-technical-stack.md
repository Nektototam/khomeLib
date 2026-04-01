# ADR 0001: Initial Technical Stack

## Status
Accepted

## Context
Нужен стек, который одинаково хорошо подходит для web API, обработки текстов, фоновых задач и локальной AI-интеграции.

## Decision
Принять стартовый стек:
- backend: Python + FastAPI;
- primary database: PostgreSQL;
- queue/cache: Redis;
- vector layer: pgvector на старте, с возможностью перехода на Qdrant;
- frontend: Next.js;
- local LLM runtime: Ollama.

## Consequences
### Positive
- единый практичный стек для MVP;
- сильная Python-экосистема для парсинга и AI;
- простой путь от MVP к production-like архитектуре.

### Negative
- потребуется аккуратная граница между backend API и ingestion/worker логикой;
- контейнерная локальная среда будет состоять из нескольких сервисов.
