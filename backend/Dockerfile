# syntax=docker/dockerfile:1.7
FROM python:3.13-slim AS builder
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /uvx /bin/

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/app/.venv

WORKDIR /app

COPY pyproject.toml uv.lock README.md ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-install-project --no-dev

COPY app ./app
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev


FROM python:3.13-slim AS runtime
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /bin/

ARG INSTALL_CALIBRE=0

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_PROJECT_ENVIRONMENT=/app/.venv \
    UV_NO_SYNC=1 \
    PATH="/app/.venv/bin:${PATH}" \
    HOME="/tmp" \
    KHOMELIB_EXPORT_CONVERTER_COMMAND=ebook-convert

RUN apt-get update && \
    if [ "$INSTALL_CALIBRE" = "1" ]; then \
        apt-get install -y --no-install-recommends ffmpeg calibre; \
    else \
        apt-get install -y --no-install-recommends ffmpeg; \
    fi && \
    rm -rf /var/lib/apt/lists/* && \
    groupadd --system --gid 10001 khomelib && \
    useradd --system --uid 10001 --gid khomelib --home-dir /app --shell /usr/sbin/nologin khomelib

WORKDIR /app

COPY --from=builder /app/.venv /app/.venv
COPY pyproject.toml alembic.ini ./
COPY app ./app
COPY alembic ./alembic

RUN mkdir -p /data/logs /data/runtime/db-backups /data/runtime/exports /data/runtime/tts && \
    chown -R khomelib:khomelib /app /data

USER khomelib

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
