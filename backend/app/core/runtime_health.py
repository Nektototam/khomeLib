from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from sqlalchemy import text

from app.db import engine
from app.services import scan_queue


@dataclass(frozen=True)
class DependencyProbeResult:
    status: Literal["ok", "error"]
    detail: str
    error_type: str | None = None


@dataclass(frozen=True)
class RuntimeReadinessReport:
    is_ready: bool
    checks: dict[str, DependencyProbeResult]


def probe_database() -> DependencyProbeResult:
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception as exc:  # pragma: no cover - exercised via monkeypatched tests
        return DependencyProbeResult(
            status="error",
            detail="database probe failed",
            error_type=type(exc).__name__,
        )

    return DependencyProbeResult(status="ok", detail="reachable")


def probe_redis() -> DependencyProbeResult:
    client = None
    try:
        client = scan_queue.create_redis_client()
        client.ping()
    except Exception as exc:  # pragma: no cover - exercised via monkeypatched tests
        return DependencyProbeResult(
            status="error",
            detail="redis probe failed",
            error_type=type(exc).__name__,
        )
    finally:
        if client is not None:
            close = getattr(client, "close", None)
            if callable(close):
                close()

    return DependencyProbeResult(status="ok", detail="reachable")


def get_runtime_readiness_report() -> RuntimeReadinessReport:
    checks = {
        "database": probe_database(),
        "redis": probe_redis(),
    }
    is_ready = all(check.status == "ok" for check in checks.values())
    return RuntimeReadinessReport(is_ready=is_ready, checks=checks)


__all__ = [
    "DependencyProbeResult",
    "RuntimeReadinessReport",
    "get_runtime_readiness_report",
    "probe_database",
    "probe_redis",
]