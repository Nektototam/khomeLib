from __future__ import annotations

import logging.config
from pathlib import Path
from threading import Lock
from typing import Literal

from app.core.config import Settings, get_settings

LoggingComponent = Literal["backend", "worker"]

_LOGGING_LOCK = Lock()
_CONFIGURED_COMPONENT: LoggingComponent | None = None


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
            "formatter": "standard",
            "stream": "ext://sys.stdout",
        },
        "main_file": {
            "class": "logging.handlers.RotatingFileHandler",
            "level": settings.log_level,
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
        "formatters": {
            "standard": {
                "format": "%(asctime)s | %(levelname)-8s | %(process)d | %(name)s | %(message)s",
                "datefmt": "%Y-%m-%d %H:%M:%S",
            },
            "access": {
                "format": (
                    "%(asctime)s | %(levelname)-8s | %(process)d | uvicorn.access | "
                    "%(client_addr)s | \"%(request_line)s\" | %(status_code)s"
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
