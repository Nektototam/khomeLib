import logging
from pathlib import Path

from app.core.config import Settings
from app.core.logging import (
    ContextEnrichmentFilter,
    build_logging_config,
    get_component_log_files,
    get_log_context,
    job_log_context,
    request_log_context,
    resolve_component_log_dir,
)
from app.main import logger as main_logger
from app.models.storage_root import StorageRoot
from app.schemas.admin import ScanRequest
from app.services import admin as admin_service
from app.services import scan_queue
from app.services.scan_jobs import lifecycle as scan_job_lifecycle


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
    assert handlers["console"]["filters"] == ["context"]
    assert handlers["main_file"]["filters"] == ["context"]
    assert handlers["access_file"]["filters"] == ["context"]

    loggers = config["loggers"]
    assert isinstance(loggers, dict)
    assert loggers["uvicorn.access"]["handlers"] == ["console", "access_file"]


def test_backend_access_formatter_handles_uvicorn_style_access_records(tmp_path: Path) -> None:
    settings = build_test_settings(log_dir=tmp_path)

    config = build_logging_config(settings, "backend")
    formatters = config["formatters"]
    assert isinstance(formatters, dict)
    access_formatter = logging.Formatter(
        fmt=formatters["access"]["format"],
        datefmt=formatters["access"]["datefmt"],
    )

    record = logging.LogRecord(
        name="uvicorn.access",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg='%s - "%s %s HTTP/%s" %d',
        args=("127.0.0.1:57095", "GET", "/api/v1/auth/me", "1.1", 401),
        exc_info=None,
    )
    ContextEnrichmentFilter().filter(record)

    rendered = access_formatter.format(record)

    assert 'uvicorn.access' in rendered
    assert '127.0.0.1:57095 - "GET /api/v1/auth/me HTTP/1.1" 401' in rendered


def test_context_filter_adds_request_and_job_identifiers() -> None:
    record = logging.LogRecord(
        name="app.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="hello",
        args=(),
        exc_info=None,
    )

    context_filter = ContextEnrichmentFilter()
    assert context_filter.filter(record) is True
    assert record.request_id == "-"
    assert record.job_id == "-"

    with request_log_context("req-123"), job_log_context("job-456"):
        record_with_context = logging.LogRecord(
            name="app.test",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="hello",
            args=(),
            exc_info=None,
        )

        assert context_filter.filter(record_with_context) is True
        assert record_with_context.request_id == "req-123"
        assert record_with_context.job_id == "job-456"


def test_request_middleware_preserves_request_id_and_logs_context(client, monkeypatch) -> None:
    captured: list[dict[str, str]] = []
    original_info = main_logger.info

    def fake_info(message, *args, **kwargs):
        if isinstance(message, str) and message.startswith("HTTP request completed"):
            captured.append(get_log_context())
        return original_info(message, *args, **kwargs)

    monkeypatch.setattr(main_logger, "info", fake_info)

    response = client.get("/api/v1/health/live", headers={"X-Request-ID": "req-test-1"})

    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "req-test-1"
    assert captured[-1] == {"request_id": "req-test-1", "job_id": "-"}


def test_request_logging_excludes_query_and_body_payloads(
    admin_client, db_session, monkeypatch
) -> None:
    captured_messages: list[str] = []
    original_info = main_logger.info

    def fake_info(message, *args, **kwargs):
        if isinstance(message, str) and message.startswith("HTTP request completed"):
            captured_messages.append(message % args if args else message)
        return original_info(message, *args, **kwargs)

    monkeypatch.setattr(main_logger, "info", fake_info)
    monkeypatch.setattr(scan_queue, "enqueue_scan_job", lambda payload: None)
    storage_root = StorageRoot(
        name="Privacy Root",
        source_type="nas",
        root_path=r"\\nas\privacy-root",
    )
    db_session.add(storage_root)
    db_session.commit()

    live_response = admin_client.get("/api/v1/health/live?token=super-secret-query")
    assert live_response.status_code == 200

    scan_response = admin_client.post(
        "/api/v1/admin/scan",
        json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
            "max_files": 1,
        },
    )
    assert scan_response.status_code == 202

    rendered = "\n".join(captured_messages)
    assert "path=/api/v1/health/live" in rendered
    assert "path=/api/v1/admin/scan" in rendered
    assert "super-secret-query" not in rendered
    assert str(storage_root.id) not in rendered
    assert '"max_files": 1' not in rendered


def test_admin_enqueue_scan_job_logs_request_and_job_context(db_session, monkeypatch) -> None:
    storage_root = StorageRoot(
        name="Logging Root",
        source_type="nas",
        root_path=r"\\nas\logging-root",
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    captured: list[dict[str, str]] = []
    original_info = scan_job_lifecycle.logger.info

    def fake_info(message, *args, **kwargs):
        if isinstance(message, str) and message.startswith("Enqueued scan job"):
            captured.append(get_log_context())
        return original_info(message, *args, **kwargs)

    monkeypatch.setattr(scan_queue, "enqueue_scan_job", lambda payload: None)
    monkeypatch.setattr(scan_job_lifecycle.logger, "info", fake_info)

    with request_log_context("req-admin-1"):
        job = admin_service.enqueue_scan_job(
            db_session,
            ScanRequest(storage_root_ids=[storage_root.id], mode="incremental"),
        )

    assert captured[-1] == {
        "request_id": "req-admin-1",
        "job_id": str(job.id),
    }
