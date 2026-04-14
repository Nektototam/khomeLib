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
