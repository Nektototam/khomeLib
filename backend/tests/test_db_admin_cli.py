import sys
from pathlib import Path

from app import db_admin
from app.services import db_backups


def test_build_parser_accepts_restore_force_flag() -> None:
    args = db_admin.build_parser().parse_args([
        "restore",
        "backup.dump",
        "--force",
    ])

    assert args.command == "restore"
    assert args.force is True
    assert args.input_path == Path("backup.dump")


def test_main_prints_dump_success_message(
    monkeypatch,
    capsys,
    tmp_path: Path,
) -> None:
    dump_path = tmp_path / "backup.dump"

    monkeypatch.setattr(db_admin, "configure_logging", lambda *_args: None)
    monkeypatch.setattr(sys, "argv", ["db_admin", "dump"])
    monkeypatch.setattr(
        db_backups,
        "dump_database",
        lambda **_kwargs: db_backups.DatabaseDumpResult(
            backend="sqlite",
            output_path=dump_path,
        ),
    )

    exit_code = db_admin.main()
    captured = capsys.readouterr()

    assert exit_code == 0
    assert str(dump_path) in captured.out


def test_main_prints_restore_error_message(
    monkeypatch,
    capsys,
) -> None:
    monkeypatch.setattr(db_admin, "configure_logging", lambda *_args: None)
    monkeypatch.setattr(
        sys,
        "argv",
        ["db_admin", "restore", "backup.dump", "--force"],
    )

    def _raise_restore_error(*_args, **_kwargs):
        raise db_backups.DatabaseRestoreError("restore failed")

    monkeypatch.setattr(db_backups, "restore_database", _raise_restore_error)

    exit_code = db_admin.main()
    captured = capsys.readouterr()

    assert exit_code == 2
    assert "restore failed" in captured.err
