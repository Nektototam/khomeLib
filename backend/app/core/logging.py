from __future__ import annotations

import logging
import logging.config
from contextlib import contextmanager
from contextvars import ContextVar, Token
from pathlib import Path
from threading import Lock
from typing import Literal

from app.core.config import Settings, get_settings

LoggingComponent = Literal["backend", "worker"]

_LOGGING_LOCK = Lock()
_CONFIGURED_COMPONENT: LoggingComponent | None = None
_REQUEST_ID_CONTEXT: ContextVar[str | None] = ContextVar("request_id", default=None)
_JOB_ID_CONTEXT: ContextVar[str | None] = ContextVar("job_id", default=None)


def get_request_id() -> str | None:
    return _REQUEST_ID_CONTEXT.get()


def get_job_id() -> str | None:
    return _JOB_ID_CONTEXT.get()


def get_log_context() -> dict[str, str]:
    return {
        "request_id": get_request_id() or "-",
        "job_id": get_job_id() or "-",
    }


@contextmanager
def request_log_context(request_id: str):
    token: Token[str | None] = _REQUEST_ID_CONTEXT.set(request_id)
    try:
        yield
    finally:
        _REQUEST_ID_CONTEXT.reset(token)


@contextmanager
def job_log_context(job_id: object):
    token: Token[str | None] = _JOB_ID_CONTEXT.set(str(job_id))
    try:
        yield
    finally:
        _JOB_ID_CONTEXT.reset(token)


class ContextEnrichmentFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        context = get_log_context()
        record.request_id = context["request_id"]
        record.job_id = context["job_id"]
        return True


def resolve_component_log_dir(settings: Settings, component: LoggingComponent) -> Path:
    component_dir = settings.resolved_log_dir / component
    component_dir.mkdir(parents=True, exist_ok=True)
    return component_dir


def get_component_log_files(settings: Settings, component: LoggingComponent) -> dict[str, Path]:
    component_dir = resolve_component_log_dir(settings, component)
    files = {"main": component_dir / f"{component}.log"}
    if component == "backend":
        files["access"] = component_dir / "access.log"
    return files


def build_logging_config(settings: Settings, component: LoggingComponent) -> dict[str, object]:
    log_files = get_component_log_files(settings, component)
    handler_names = ["console", "main_file"]
    handlers: dict[str, dict[str, object]] = {
        "console": {
            "class": "logging.StreamHandler",
            "level": settings.log_level,
            "filters": ["context"],
            "formatter": "standard",
            "stream": "ext://sys.stdout",
        },
        "main_file": {
            "class": "logging.handlers.RotatingFileHandler",
            "level": settings.log_level,
            "filters": ["context"],
            "formatter": "standard",
            "filename": str(log_files["main"]),
            "maxBytes": settings.log_max_bytes,
            "backupCount": settings.log_backup_count,
            "encoding": "utf-8",
            "delay": True,
        },
    }
    loggers: dict[str, dict[str, object]] = {
        "app": {
            "level": settings.log_level,
            "handlers": handler_names,
            "propagate": False,
        },
        "__main__": {
            "level": settings.log_level,
            "handlers": handler_names,
            "propagate": False,
        },
    }

    if component == "backend":
        handlers["access_file"] = {
            "class": "logging.handlers.RotatingFileHandler",
            "level": settings.log_level,
            "filters": ["context"],
            "formatter": "access",
            "filename": str(log_files["access"]),
            "maxBytes": settings.log_max_bytes,
            "backupCount": settings.log_backup_count,
            "encoding": "utf-8",
            "delay": True,
        }
        loggers.update(
            {
                "uvicorn": {
                    "level": settings.log_level,
                    "handlers": handler_names,
                    "propagate": False,
                },
                "uvicorn.error": {
                    "level": settings.log_level,
                    "handlers": handler_names,
                    "propagate": False,
                },
                "uvicorn.access": {
                    "level": settings.log_level,
                    "handlers": ["console", "access_file"],
                    "propagate": False,
                },
            }
        )

    return {
        "version": 1,
        "disable_existing_loggers": False,
        "filters": {
            "context": {
                "()": "app.core.logging.ContextEnrichmentFilter",
            }
        },
        "formatters": {
            "standard": {
                "format": (
                    "%(asctime)s | %(levelname)-8s | %(process)d | req=%(request_id)s | "
                    "job=%(job_id)s | %(name)s | %(message)s"
                ),
                "datefmt": "%Y-%m-%d %H:%M:%S",
            },
            "access": {
                "format": (
                    "%(asctime)s | %(levelname)-8s | %(process)d | req=%(request_id)s | "
                    "job=%(job_id)s | uvicorn.access | %(message)s"
                ),
                "datefmt": "%Y-%m-%d %H:%M:%S",
            },
        },
        "handlers": handlers,
        "loggers": loggers,
        "root": {
            "level": settings.log_level,
            "handlers": handler_names,
        },
    }


def configure_logging(component: LoggingComponent) -> None:
    global _CONFIGURED_COMPONENT

    with _LOGGING_LOCK:
        if _CONFIGURED_COMPONENT == component:
            return

        settings = get_settings()
        logging.config.dictConfig(build_logging_config(settings, component))
        _CONFIGURED_COMPONENT = component


__all__ = [
    "ContextEnrichmentFilter",
    "build_logging_config",
    "configure_logging",
    "get_component_log_files",
    "get_job_id",
    "get_log_context",
    "get_request_id",
    "job_log_context",
    "request_log_context",
    "resolve_component_log_dir",
]
