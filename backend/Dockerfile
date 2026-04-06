# syntax=docker/dockerfile:1.7
FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.7.21 /uv /uvx /bin/

ARG INSTALL_CALIBRE=0

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/app/.venv \
    KHOMELIB_EXPORT_CONVERTER_COMMAND=ebook-convert

RUN if [ "$INSTALL_CALIBRE" = "1" ]; then \
        apt-get update && \
        apt-get install -y --no-install-recommends calibre && \
        rm -rf /var/lib/apt/lists/*; \
    fi

WORKDIR /app

COPY pyproject.toml uv.lock README.md ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-install-project --dev

COPY app ./app
COPY tests ./tests
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --dev

EXPOSE 8000

CMD ["uv", "run", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]
