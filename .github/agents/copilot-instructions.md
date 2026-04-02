# khomeLib Development Guidelines

Auto-generated from all feature plans. Last updated: 2026-04-02

## Active Technologies
- Python 3.13 + FastAPI 0.115, SQLAlchemy 2, Alembic, pydantic-settings 2, psycopg3 (007-quality-improvements)
- PostgreSQL (pgvector/pgvector:pg17); SQLite for tests (007-quality-improvements)
- Python 3.13 + FastAPI 0.115, SQLAlchemy 2, Alembic, pydantic-settings 2, psycopg3, pgvector>=0.3 (NEW) (007-pgvector-native-column)
- PostgreSQL pgvector/pgvector:pg17 (production); SQLite in-memory (tests) (007-pgvector-native-column)

- TypeScript 5.x, Node.js 22 LTS, Python 3.13 for backend enabling work + Next.js App Router, React 19, built-in `fetch`, FastAPI, SQLAlchemy 2 (002-catalog-frontend-mvp)

## Project Structure

```text
backend/
frontend/
tests/
```

## Commands

cd src; pytest; ruff check .

## Code Style

TypeScript 5.x, Node.js 22 LTS, Python 3.13 for backend enabling work: Follow standard conventions

## Recent Changes
- 007-pgvector-native-column: Added Python 3.13 + FastAPI 0.115, SQLAlchemy 2, Alembic, pydantic-settings 2, psycopg3, pgvector>=0.3 (NEW)
- 007-quality-improvements: Added Python 3.13 + FastAPI 0.115, SQLAlchemy 2, Alembic, pydantic-settings 2, psycopg3
- 002-catalog-frontend-mvp: Added TypeScript 5.x, Node.js 22 LTS, Python 3.13 for backend enabling work + Next.js App Router, React 19, built-in `fetch`, FastAPI, SQLAlchemy 2


<!-- MANUAL ADDITIONS START -->
<!-- MANUAL ADDITIONS END -->
