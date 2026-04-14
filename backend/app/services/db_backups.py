from __future__ import annotations

import os
import sqlite3
import subprocess
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from sqlalchemy.engine import URL, make_url

from app.core.config import Settings, get_settings

SupportedDatabaseBackend = Literal["postgresql", "sqlite"]
POSTGRES_PASSWORD_ENV_VAR = "PGPASSWORD"
ACTION_DUMP_DATABASE = "dump the database"
ACTION_RESTORE_DATABASE = "restore the database"


class DatabaseBackupError(RuntimeError):
    """Raised when creating a database dump fails."""


class DatabaseRestoreError(RuntimeError):
    """Raised when restoring a database dump fails."""


class DatabaseSafetyError(RuntimeError):
    """Raised when a destructive database operation needs confirmation."""


class UnsupportedDatabaseBackendError(RuntimeError):
    """Raised when the configured database backend is not supported."""


@dataclass(frozen=True)
class DatabaseTarget:
    backend: SupportedDatabaseBackend
    database_name: str
    url: URL
    sqlite_path: Path | None = None


@dataclass(frozen=True)
class ExternalCommandPlan:
    command: list[str]
    environment: dict[str, str]


@dataclass(frozen=True)
class DatabaseDumpResult:
    backend: SupportedDatabaseBackend
    output_path: Path


@dataclass(frozen=True)
class DatabaseRestoreResult:
    backend: SupportedDatabaseBackend
    input_path: Path


def _slugify_database_name(value: str) -> str:
    sanitized = [
        character.lower() if character.isalnum() else "-"
        for character in value.strip()
    ]
    normalized = "".join(sanitized).strip("-")
    return normalized or "database"


def resolve_database_target(database_url: str | URL) -> DatabaseTarget:
    url = make_url(str(database_url))
    backend_name = url.get_backend_name()

    if backend_name == "postgresql":
        if not url.database:
            raise UnsupportedDatabaseBackendError(
                "KHOMELIB_DATABASE_URL must include a PostgreSQL "
                "database name."
            )
        return DatabaseTarget(
            backend="postgresql",
            database_name=url.database,
            url=url,
        )

    if backend_name == "sqlite":
        database_name = url.database or ""
        if database_name == ":memory:":
            raise UnsupportedDatabaseBackendError(
                "SQLite in-memory databases cannot be dumped or restored "
                "via the backup CLI."
            )
        sqlite_path = Path(database_name)
        return DatabaseTarget(
            backend="sqlite",
            database_name=sqlite_path.stem or sqlite_path.name or "sqlite",
            url=url,
            sqlite_path=sqlite_path,
        )

    raise UnsupportedDatabaseBackendError(
        "Database dump/restore currently supports only PostgreSQL and SQLite."
    )


def build_default_dump_path(
    settings: Settings,
    target: DatabaseTarget,
    *,
    now: datetime | None = None,
) -> Path:
    timestamp = (now or datetime.now(UTC)).strftime("%Y%m%d-%H%M%S")
    extension = ".dump" if target.backend == "postgresql" else ".sql"
    return settings.resolved_database_backup_dir / (
        f"{_slugify_database_name(target.database_name)}-"
        f"{timestamp}{extension}"
    )


def _require_postgres_connection_value(value: str | None, label: str) -> str:
    normalized = (value or "").strip()
    if not normalized:
        raise UnsupportedDatabaseBackendError(
            f"KHOMELIB_DATABASE_URL must include PostgreSQL {label}."
        )
    return normalized


def _build_postgres_connection_arguments(target: DatabaseTarget) -> list[str]:
    return [
        "--host",
        _require_postgres_connection_value(target.url.host, "host"),
        "--port",
        str(target.url.port or 5432),
        "--username",
        _require_postgres_connection_value(target.url.username, "username"),
        "--dbname",
        target.database_name,
    ]


def _build_postgres_environment(target: DatabaseTarget) -> dict[str, str]:
    environment: dict[str, str] = {}
    if target.url.password:
        environment[POSTGRES_PASSWORD_ENV_VAR] = target.url.password
    return environment


def build_postgres_dump_plan(
    target: DatabaseTarget,
    output_path: Path,
) -> ExternalCommandPlan:
    return ExternalCommandPlan(
        command=[
            "pg_dump",
            "--format=custom",
            "--file",
            str(output_path),
            "--no-owner",
            "--no-privileges",
            *_build_postgres_connection_arguments(target),
        ],
        environment=_build_postgres_environment(target),
    )


def build_postgres_restore_plan(
    target: DatabaseTarget,
    input_path: Path,
) -> ExternalCommandPlan:
    return ExternalCommandPlan(
        command=[
            "pg_restore",
            "--clean",
            "--if-exists",
            "--no-owner",
            "--no-privileges",
            *_build_postgres_connection_arguments(target),
            str(input_path),
        ],
        environment=_build_postgres_environment(target),
    )


def _run_external_command(plan: ExternalCommandPlan, *, action: str) -> None:
    env = os.environ.copy()
    env.update(plan.environment)
    try:
        completed = subprocess.run(
            plan.command,
            check=False,
            capture_output=True,
            text=True,
            env=env,
        )
    except FileNotFoundError as exc:
        missing_tool = Path(plan.command[0]).name
        message = (
            f"Required external tool '{missing_tool}' was not found in PATH "
            f"while trying to {action}."
        )
        if action == ACTION_RESTORE_DATABASE:
            raise DatabaseRestoreError(message) from exc
        raise DatabaseBackupError(message) from exc

    if completed.returncode == 0:
        return

    error_output = (completed.stderr or completed.stdout or "").strip()
    message = error_output or (
        f"External command exited with code {completed.returncode}."
    )
    if action == ACTION_RESTORE_DATABASE:
        raise DatabaseRestoreError(message)
    raise DatabaseBackupError(message)


def _dump_sqlite_database(source_path: Path, output_path: Path) -> None:
    if not source_path.exists():
        raise DatabaseBackupError(
            f"SQLite database file was not found: {source_path}"
        )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(source_path) as connection:
        dump_script = "\n".join(connection.iterdump()) + "\n"
    output_path.write_text(dump_script, encoding="utf-8")


def _reset_sqlite_database(connection: sqlite3.Connection) -> None:
    connection.execute("PRAGMA foreign_keys = OFF")
    views = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'view' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    for (view_name,) in views:
        connection.execute(f'DROP VIEW IF EXISTS "{view_name}"')

    tables = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    for (table_name,) in tables:
        connection.execute(f'DROP TABLE IF EXISTS "{table_name}"')


def _restore_sqlite_database(target_path: Path, input_path: Path) -> None:
    if not input_path.exists():
        raise DatabaseRestoreError(f"Dump file was not found: {input_path}")

    script = input_path.read_text(encoding="utf-8")
    target_path.parent.mkdir(parents=True, exist_ok=True)

    with sqlite3.connect(target_path) as connection:
        _reset_sqlite_database(connection)
        connection.executescript(script)


def dump_database(
    settings: Settings | None = None,
    *,
    output_path: Path | None = None,
    overwrite: bool = False,
) -> DatabaseDumpResult:
    runtime_settings = settings or get_settings()
    target = resolve_database_target(runtime_settings.database_url)
    destination = output_path or build_default_dump_path(
        runtime_settings,
        target,
    )
    destination = destination.expanduser()

    if destination.exists() and not overwrite:
        raise DatabaseBackupError(
            f"Dump file already exists: {destination}. "
            "Use --overwrite to replace it."
        )

    destination.parent.mkdir(parents=True, exist_ok=True)
    if target.backend == "postgresql":
        plan = build_postgres_dump_plan(target, destination)
        _run_external_command(plan, action=ACTION_DUMP_DATABASE)
    else:
        assert target.sqlite_path is not None
        _dump_sqlite_database(target.sqlite_path, destination)

    return DatabaseDumpResult(backend=target.backend, output_path=destination)


def restore_database(
    input_path: Path,
    settings: Settings | None = None,
    *,
    force: bool = False,
) -> DatabaseRestoreResult:
    if not force:
        raise DatabaseSafetyError(
            "Database restore is destructive. Re-run with --force after "
            "verifying the dump path."
        )

    runtime_settings = settings or get_settings()
    target = resolve_database_target(runtime_settings.database_url)
    source = input_path.expanduser()
    if not source.exists():
        raise DatabaseRestoreError(f"Dump file was not found: {source}")

    if target.backend == "postgresql":
        plan = build_postgres_restore_plan(target, source)
        _run_external_command(plan, action=ACTION_RESTORE_DATABASE)
    else:
        assert target.sqlite_path is not None
        _restore_sqlite_database(target.sqlite_path, source)

    return DatabaseRestoreResult(
        backend=target.backend,
        input_path=source,
    )
