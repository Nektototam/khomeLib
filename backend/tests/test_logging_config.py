from pathlib import Path

from app.core.config import Settings
from app.core.logging import (
    build_logging_config,
    get_component_log_files,
    resolve_component_log_dir,
)


def build_test_settings(**overrides) -> Settings:
    values = {
        "log_dir": Path("logs"),
        "log_level": "INFO",
        "log_max_bytes": 5 * 1024 * 1024,
        "log_backup_count": 5,
    }
    values.update(overrides)
    return Settings.model_construct(**values)


def test_resolve_component_log_dir_uses_backend_relative_path(tmp_path: Path) -> None:
    settings = build_test_settings(log_dir=tmp_path)

    resolved_dir = resolve_component_log_dir(settings, "worker")

    assert resolved_dir == tmp_path / "worker"
    assert resolved_dir.exists()


def test_build_logging_config_adds_rotating_access_log_for_backend(tmp_path: Path) -> None:
    settings = build_test_settings(
        log_dir=tmp_path,
        log_max_bytes=4096,
        log_backup_count=3,
    )

    config = build_logging_config(settings, "backend")
    log_files = get_component_log_files(settings, "backend")

    handlers = config["handlers"]
    assert isinstance(handlers, dict)
    assert handlers["main_file"]["filename"] == str(log_files["main"])
    assert handlers["access_file"]["filename"] == str(log_files["access"])
    assert handlers["main_file"]["maxBytes"] == 4096
    assert handlers["main_file"]["backupCount"] == 3

    loggers = config["loggers"]
    assert isinstance(loggers, dict)
    assert loggers["uvicorn.access"]["handlers"] == ["console", "access_file"]
