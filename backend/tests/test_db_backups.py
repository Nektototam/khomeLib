import sqlite3
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.services import db_backups

BOOKS_TABLE_SQL = (
    "CREATE TABLE books ("
    "id INTEGER PRIMARY KEY, "
    "title TEXT NOT NULL"
    ")"
)


def test_build_postgres_dump_plan_uses_pg_dump_and_password_env(
    tmp_path: Path,
) -> None:
    target = db_backups.resolve_database_target(
        "postgresql+psycopg://khomelib:change-me@localhost:5432/khomelib"
    )
    plan = db_backups.build_postgres_dump_plan(
        target,
        tmp_path / "backup.dump",
    )

    assert plan.command == [
        "pg_dump",
        "--format=custom",
        "--file",
        str(tmp_path / "backup.dump"),
        "--no-owner",
        "--no-privileges",
        "--host",
        "localhost",
        "--port",
        "5432",
        "--username",
        "khomelib",
        "--dbname",
        "khomelib",
    ]
    assert plan.environment == {
        db_backups.POSTGRES_PASSWORD_ENV_VAR: "change-me"
    }


def test_build_postgres_restore_plan_uses_pg_restore(tmp_path: Path) -> None:
    target = db_backups.resolve_database_target(
        "postgresql+psycopg://khomelib:change-me@db.internal:5433/khomelib"
    )
    plan = db_backups.build_postgres_restore_plan(
        target,
        tmp_path / "backup.dump",
    )

    assert plan.command == [
        "pg_restore",
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-privileges",
        "--host",
        "db.internal",
        "--port",
        "5433",
        "--username",
        "khomelib",
        "--dbname",
        "khomelib",
        str(tmp_path / "backup.dump"),
    ]
    assert plan.environment == {
        db_backups.POSTGRES_PASSWORD_ENV_VAR: "change-me"
    }


def test_build_postgres_container_dump_plan_streams_stdout(
    tmp_path: Path,
) -> None:
    target = db_backups.resolve_database_target(
        "postgresql+psycopg://khomelib:change-me@127.0.0.1:5432/khomelib"
    )

    plan = db_backups.build_postgres_container_dump_plan(
        "podman",
        target,
        tmp_path / "backup.dump",
    )

    assert plan.command == [
        "podman",
        "exec",
        "-i",
        db_backups.POSTGRES_CONTAINER_NAME,
        "pg_dump",
        "--format=custom",
        "--no-owner",
        "--no-privileges",
        "--username",
        "khomelib",
        "--dbname",
        "khomelib",
    ]
    assert plan.stdout_path == tmp_path / "backup.dump"
    assert plan.stdin_path is None


def test_build_postgres_container_restore_plan_streams_stdin(
    tmp_path: Path,
) -> None:
    target = db_backups.resolve_database_target(
        "postgresql+psycopg://khomelib:change-me@localhost:5432/khomelib"
    )

    plan = db_backups.build_postgres_container_restore_plan(
        "docker",
        target,
        tmp_path / "backup.dump",
    )

    assert plan.command == [
        "docker",
        "exec",
        "-i",
        db_backups.POSTGRES_CONTAINER_NAME,
        "pg_restore",
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-privileges",
        "--username",
        "khomelib",
        "--dbname",
        "khomelib",
    ]
    assert plan.stdin_path == tmp_path / "backup.dump"
    assert plan.stdout_path is None


def test_dump_database_uses_container_fallback_when_pg_dump_missing(
    tmp_path: Path,
    monkeypatch,
) -> None:
    settings = SimpleNamespace(
        database_url=(
            "postgresql+psycopg://khomelib:change-me@127.0.0.1:5432/khomelib"
        ),
        resolved_database_backup_dir=tmp_path / "backups",
    )
    output_path = tmp_path / "backup.dump"
    seen: dict[str, db_backups.ExternalCommandPlan] = {}

    def _fake_is_command_available(command_name: str) -> bool:
        return command_name == "podman"

    def _fake_run(
        plan: db_backups.ExternalCommandPlan,
        *,
        action: str,
    ) -> None:
        seen["plan"] = plan
        seen["action"] = action
        assert plan.stdout_path == output_path

    monkeypatch.setattr(
        db_backups,
        "_is_command_available",
        _fake_is_command_available,
    )
    monkeypatch.setattr(db_backups, "_run_external_command", _fake_run)

    result = db_backups.dump_database(settings, output_path=output_path)

    assert result.backend == "postgresql"
    assert result.output_path == output_path
    assert seen["action"] == db_backups.ACTION_DUMP_DATABASE
    assert seen["plan"].command[:5] == [
        "podman",
        "exec",
        "-i",
        db_backups.POSTGRES_CONTAINER_NAME,
        "pg_dump",
    ]


def test_restore_database_uses_container_fallback_when_pg_restore_missing(
    tmp_path: Path,
    monkeypatch,
) -> None:
    dump_path = tmp_path / "backup.dump"
    dump_path.write_bytes(b"PGDMP")
    settings = SimpleNamespace(
        database_url=(
            "postgresql+psycopg://khomelib:change-me@localhost:5432/khomelib"
        ),
        resolved_database_backup_dir=tmp_path / "backups",
    )
    seen: dict[str, db_backups.ExternalCommandPlan] = {}

    def _fake_is_command_available(command_name: str) -> bool:
        return command_name == "docker"

    def _fake_run(
        plan: db_backups.ExternalCommandPlan,
        *,
        action: str,
    ) -> None:
        seen["plan"] = plan
        seen["action"] = action
        assert plan.stdin_path == dump_path

    monkeypatch.setattr(
        db_backups,
        "_is_command_available",
        _fake_is_command_available,
    )
    monkeypatch.setattr(db_backups, "_run_external_command", _fake_run)

    result = db_backups.restore_database(dump_path, settings, force=True)

    assert result.backend == "postgresql"
    assert result.input_path == dump_path
    assert seen["action"] == db_backups.ACTION_RESTORE_DATABASE
    assert seen["plan"].command[:5] == [
        "docker",
        "exec",
        "-i",
        db_backups.POSTGRES_CONTAINER_NAME,
        "pg_restore",
    ]


def test_dump_database_reports_container_runtime_requirement_when_needed(
    tmp_path: Path,
    monkeypatch,
) -> None:
    settings = SimpleNamespace(
        database_url=(
            "postgresql+psycopg://khomelib:change-me@127.0.0.1:5432/khomelib"
        ),
        resolved_database_backup_dir=tmp_path / "backups",
    )

    monkeypatch.setattr(
        db_backups,
        "_is_command_available",
        lambda *_args: False,
    )

    with pytest.raises(db_backups.DatabaseBackupError) as exc_info:
        db_backups.dump_database(
            settings,
            output_path=tmp_path / "backup.dump",
        )

    assert "podman or docker" in str(exc_info.value)


def test_dump_database_does_not_offer_container_fallback_for_remote_host(
    tmp_path: Path,
    monkeypatch,
) -> None:
    settings = SimpleNamespace(
        database_url=(
            "postgresql+psycopg://khomelib:change-me@db.internal:5432/khomelib"
        ),
        resolved_database_backup_dir=tmp_path / "backups",
    )

    monkeypatch.setattr(
        db_backups,
        "_is_command_available",
        lambda *_args: False,
    )

    with pytest.raises(db_backups.DatabaseBackupError) as exc_info:
        db_backups.dump_database(
            settings,
            output_path=tmp_path / "backup.dump",
        )

    assert "local khomeLib PostgreSQL container target" in str(exc_info.value)


def test_dump_and_restore_sqlite_database_round_trip(tmp_path: Path) -> None:
    sqlite_path = tmp_path / "library.db"
    backup_dir = tmp_path / "backups"
    settings = SimpleNamespace(
        database_url=f"sqlite:///{sqlite_path.as_posix()}",
        resolved_database_backup_dir=backup_dir,
    )

    with sqlite3.connect(sqlite_path) as connection:
        connection.execute(BOOKS_TABLE_SQL)
        connection.execute("INSERT INTO books (title) VALUES (?)", ("Alpha",))
        connection.commit()

    dump_result = db_backups.dump_database(settings)

    assert dump_result.backend == "sqlite"
    assert dump_result.output_path.exists()
    dump_text = dump_result.output_path.read_text(encoding="utf-8")
    assert "CREATE TABLE books" in dump_text
    assert "INSERT INTO \"books\" VALUES(1,'Alpha')" in dump_text

    with sqlite3.connect(sqlite_path) as connection:
        connection.execute("DELETE FROM books")
        connection.commit()

    restore_result = db_backups.restore_database(
        dump_result.output_path,
        settings,
        force=True,
    )

    assert restore_result.backend == "sqlite"
    assert restore_result.input_path == dump_result.output_path
    with sqlite3.connect(sqlite_path) as connection:
        rows = connection.execute("SELECT id, title FROM books").fetchall()
    assert rows == [(1, "Alpha")]


def test_restore_database_requires_force_flag(tmp_path: Path) -> None:
    sqlite_path = tmp_path / "library.db"
    dump_path = tmp_path / "backup.sql"
    dump_path.write_text("BEGIN TRANSACTION;\nCOMMIT;\n", encoding="utf-8")
    settings = SimpleNamespace(
        database_url=f"sqlite:///{sqlite_path.as_posix()}",
        resolved_database_backup_dir=tmp_path / "backups",
    )

    with pytest.raises(db_backups.DatabaseSafetyError):
        db_backups.restore_database(dump_path, settings)


def test_dump_database_rejects_existing_output_without_overwrite(
    tmp_path: Path,
) -> None:
    sqlite_path = tmp_path / "library.db"
    output_path = tmp_path / "backup.sql"
    output_path.write_text("existing", encoding="utf-8")
    settings = SimpleNamespace(
        database_url=f"sqlite:///{sqlite_path.as_posix()}",
        resolved_database_backup_dir=tmp_path / "backups",
    )

    with sqlite3.connect(sqlite_path) as connection:
        connection.execute(BOOKS_TABLE_SQL)
        connection.commit()

    with pytest.raises(db_backups.DatabaseBackupError):
        db_backups.dump_database(settings, output_path=output_path)
