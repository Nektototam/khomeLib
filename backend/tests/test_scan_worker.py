from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.core.logging import get_log_context
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.schemas.admin import ScanQueuePayload
from app.services import scan_worker


def test_run_worker_loop_continues_after_idle_until_job_processed(monkeypatch) -> None:
    events = iter([None, SimpleNamespace(id="job-1")])
    calls: list[tuple[bool, int | None]] = []

    def fake_process_next_scan_job(*, block: bool = True, timeout=None):
        calls.append((block, timeout))
        return next(events)

    monkeypatch.setattr(scan_worker, "process_next_scan_job", fake_process_next_scan_job)
    monkeypatch.setattr(scan_worker, "reconcile_worker_health_on_idle", lambda: None)

    processed_jobs = scan_worker.run_worker_loop(max_jobs=1, poll_timeout=1)

    assert processed_jobs == 1
    assert calls == [(True, 1), (True, 1)]


def test_run_worker_loop_can_exit_on_idle_when_requested(monkeypatch) -> None:
    calls: list[tuple[bool, int | None]] = []

    monkeypatch.setattr(
        scan_worker,
        "process_next_scan_job",
        lambda **kwargs: calls.append((kwargs["block"], kwargs.get("timeout"))) or None,
    )
    monkeypatch.setattr(scan_worker, "reconcile_worker_health_on_idle", lambda: None)

    processed_jobs = scan_worker.run_worker_loop(exit_on_idle=True, poll_timeout=1)

    assert processed_jobs == 0
    assert calls == [(True, 1)]


def test_run_worker_loop_once_still_exits_without_job(monkeypatch) -> None:
    calls: list[tuple[bool, int | None]] = []

    monkeypatch.setattr(
        scan_worker,
        "process_next_scan_job",
        lambda **kwargs: calls.append((kwargs["block"], kwargs.get("timeout"))) or None,
    )
    reconcile_calls = {"count": 0}
    monkeypatch.setattr(
        scan_worker,
        "reconcile_worker_health_on_idle",
        lambda: reconcile_calls.__setitem__("count", reconcile_calls["count"] + 1),
    )

    processed_jobs = scan_worker.run_worker_loop(once=True, poll_timeout=1)

    assert processed_jobs == 0
    assert calls == [(False, 1)]
    assert reconcile_calls["count"] == 0


def test_run_worker_loop_stays_idle_without_scan_jobs(monkeypatch) -> None:
    calls = {"count": 0}

    def fake_process_next_scan_job(**kwargs):
        calls["count"] += 1
        return None

    monkeypatch.setattr(scan_worker, "process_next_scan_job", fake_process_next_scan_job)
    reconcile_calls = {"count": 0}
    monkeypatch.setattr(
        scan_worker,
        "reconcile_worker_health_on_idle",
        lambda: reconcile_calls.__setitem__("count", reconcile_calls["count"] + 1),
    )

    processed_jobs = scan_worker.run_worker_loop(once=True, poll_timeout=1)

    assert processed_jobs == 0
    assert calls["count"] == 1
    assert reconcile_calls["count"] == 0


def test_run_worker_loop_reconciles_health_after_idle_blocking_poll(monkeypatch) -> None:
    events = iter([None, SimpleNamespace(id="job-1")])
    reconcile_calls = {"count": 0}

    monkeypatch.setattr(
        scan_worker,
        "process_next_scan_job",
        lambda **kwargs: next(events),
    )
    monkeypatch.setattr(
        scan_worker,
        "reconcile_worker_health_on_idle",
        lambda: reconcile_calls.__setitem__("count", reconcile_calls["count"] + 1),
    )

    processed_jobs = scan_worker.run_worker_loop(max_jobs=1, poll_timeout=1)

    assert processed_jobs == 1
    assert reconcile_calls["count"] == 1


def test_configure_scan_statement_timeout_sets_postgres_session_value(monkeypatch) -> None:
    statements: list[tuple[str, dict[str, str]]] = []

    class FakeBind:
        dialect = SimpleNamespace(name="postgresql")

    class FakeSession:
        def get_bind(self):
            return FakeBind()

        def execute(self, statement, params=None):
            statements.append((str(statement), params or {}))

    monkeypatch.setattr(
        scan_worker,
        "get_settings",
        lambda: SimpleNamespace(scan_database_statement_timeout_ms=30000),
    )

    scan_worker.configure_scan_statement_timeout(FakeSession())

    assert statements == [
        (
            "SELECT set_config('statement_timeout', :timeout_ms, false)",
            {"timeout_ms": "30000"},
        )
    ]


def test_configure_scan_statement_timeout_skips_non_postgres_sessions() -> None:
    class FakeBind:
        dialect = SimpleNamespace(name="sqlite")

    class FakeSession:
        def get_bind(self):
            return FakeBind()

        def execute(self, statement, params=None):
            raise AssertionError("execute should not be called for sqlite")

    scan_worker.configure_scan_statement_timeout(FakeSession())


def test_process_scan_payload_prefers_persisted_request_payload(db_session, monkeypatch) -> None:
    job = ScanJob(
        status="queued",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [],
            "mode": "full",
            "max_files": 2,
            "max_archive_members_per_archive": 3,
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    captured = {}

    monkeypatch.setattr(scan_worker.admin_service, "resolve_scan_roots", lambda db, ids: [])

    def fake_run_basic_scan(db, scan_job, storage_roots, *, payload=None):
        captured["payload"] = payload
        return scan_job

    monkeypatch.setattr(scan_worker, "run_basic_scan", fake_run_basic_scan)

    payload = ScanQueuePayload(
        job_id=job.id,
        storage_root_ids=[uuid4()],
        mode="incremental",
    )

    result = scan_worker.process_scan_payload(db_session, payload)

    assert result.id == job.id
    assert captured["payload"] is not None
    assert captured["payload"].mode == "full"
    assert captured["payload"].max_files == 2
    assert captured["payload"].max_archive_members_per_archive == 3


def test_process_scan_payload_reapplies_timeout_before_scan_run(
    db_session,
    monkeypatch,
) -> None:
    job = ScanJob(
        status="queued",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    events: list[str] = []

    monkeypatch.setattr(
        scan_worker,
        "configure_scan_statement_timeout",
        lambda db: events.append("configure"),
    )
    monkeypatch.setattr(scan_worker.admin_service, "resolve_scan_roots", lambda db, ids: [])
    monkeypatch.setattr(
        scan_worker.admin_service,
        "reconcile_scan_job_health",
        lambda *args, **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker.admin_service,
        "suppress_overlapping_queued_scan_jobs",
        lambda *args, **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker.admin_service,
        "ensure_no_overlapping_active_scan_jobs",
        lambda *args, **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker,
        "run_basic_scan",
        lambda db, scan_job, storage_roots, *, payload=None: events.append("run") or scan_job,
    )

    payload = ScanQueuePayload(
        job_id=job.id,
        storage_root_ids=[],
        mode="incremental",
    )

    result = scan_worker.process_scan_payload(db_session, payload)

    assert result.id == job.id
    assert events[-2:] == ["configure", "run"]
    assert events.count("configure") >= 2


def test_process_scan_payload_marks_worker_exception_reason(db_session, monkeypatch) -> None:
    job = ScanJob(
        status="queued",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    monkeypatch.setattr(scan_worker.admin_service, "resolve_scan_roots", lambda db, ids: [])
    monkeypatch.setattr(
        scan_worker,
        "run_basic_scan",
        lambda db, scan_job, storage_roots, *, payload=None: (_ for _ in ()).throw(
            RuntimeError("boom")
        ),
    )

    payload = ScanQueuePayload(
        job_id=job.id,
        storage_root_ids=[],
        mode="incremental",
    )

    with pytest.raises(RuntimeError, match="boom"):
        scan_worker.process_scan_payload(db_session, payload)

    db_session.refresh(job)
    assert job.status == "error"
    assert job.stats["errorReason"] == "workerException"
    assert job.stats["errorStage"] == "scan-worker"
    assert "RuntimeError: boom" in job.stats["errorMessage"]
    assert isinstance(job.stats["errorOccurredAt"], str)


def test_process_scan_payload_logs_job_context(db_session, monkeypatch) -> None:
    job = ScanJob(
        status="queued",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    captured: list[dict[str, str]] = []
    original_info = scan_worker.logger.info

    def fake_info(message, *args, **kwargs):
        if isinstance(message, str) and message.startswith("Worker started scan job"):
            captured.append(get_log_context())
        return original_info(message, *args, **kwargs)

    monkeypatch.setattr(scan_worker.logger, "info", fake_info)
    monkeypatch.setattr(scan_worker.admin_service, "resolve_scan_roots", lambda db, ids: [])
    monkeypatch.setattr(
        scan_worker.admin_service,
        "reconcile_scan_job_health",
        lambda *args, **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker.admin_service,
        "suppress_overlapping_queued_scan_jobs",
        lambda *args, **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker.admin_service,
        "ensure_no_overlapping_active_scan_jobs",
        lambda *args, **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker,
        "run_basic_scan",
        lambda db, scan_job, storage_roots, *, payload=None: scan_job,
    )

    payload = ScanQueuePayload(
        job_id=job.id,
        storage_root_ids=[],
        mode="incremental",
    )

    result = scan_worker.process_scan_payload(db_session, payload)

    assert result.id == job.id
    assert captured[-1] == {"request_id": "-", "job_id": str(job.id)}

def test_mark_scan_job_error_keeps_cancelled_status(db_session) -> None:
    job = ScanJob(
        status="cancelled",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    scan_worker.mark_scan_job_error(db_session, job.id)
    db_session.refresh(job)

    assert job.status == "cancelled"
    assert job.stats == {}


def test_process_scan_payload_suppresses_overlapping_queued_duplicates(
    db_session,
    monkeypatch,
) -> None:
    storage_root = StorageRoot(
        name="Duplicate Queue Root",
        source_type="nas",
        root_path=r"\\nas\duplicate-root",
    )
    db_session.add(storage_root)
    db_session.flush()

    primary_job = ScanJob(
        storage_root_id=storage_root.id,
        status="queued",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
        },
    )
    duplicate_job = ScanJob(
        storage_root_id=storage_root.id,
        status="queued",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
        },
    )
    db_session.add_all([primary_job, duplicate_job])
    db_session.commit()
    db_session.refresh(primary_job)
    db_session.refresh(duplicate_job)

    monkeypatch.setattr(
        scan_worker,
        "run_basic_scan",
        lambda db, scan_job, storage_roots, *, payload=None: scan_job,
    )

    payload = ScanQueuePayload(
        job_id=primary_job.id,
        storage_root_ids=[storage_root.id],
        mode="incremental",
    )

    result = scan_worker.process_scan_payload(db_session, payload)

    assert result.id == primary_job.id
    db_session.refresh(primary_job)
    db_session.refresh(duplicate_job)
    comparison_now = datetime.now(UTC)
    if primary_job.started_at.tzinfo is None:
        comparison_now = comparison_now.replace(tzinfo=None)
    assert primary_job.started_at <= comparison_now
    assert duplicate_job.status == "error"
    assert duplicate_job.stats["duplicateSuppressed"] == 1


def test_process_next_scan_job_acks_on_success_and_nacks_on_error(monkeypatch) -> None:
    events: list[str] = []

    class FakeConsumer:
        def ack(self, message) -> None:
            events.append("ack")

        def nack(self, message) -> None:
            events.append("nack")

        def close(self) -> None:
            events.append("close")

    class FakeSession:
        def close(self) -> None:
            events.append("db_close")

    payload = ScanQueuePayload(job_id=uuid4(), storage_root_ids=[], mode="incremental")
    monkeypatch.setattr(scan_worker, "SessionLocal", lambda: FakeSession())
    monkeypatch.setattr(
        scan_worker.scan_queue,
        "consume_next_scan_message",
        lambda **kwargs: (FakeConsumer(), object(), payload),
    )
    monkeypatch.setattr(
        scan_worker,
        "process_scan_payload",
        lambda db, p: SimpleNamespace(id=p.job_id),
    )

    result = scan_worker.process_next_scan_job(block=False)
    assert result.id == payload.job_id
    assert events == ["ack", "db_close", "close"]

    events.clear()
    monkeypatch.setattr(
        scan_worker,
        "process_scan_payload",
        lambda db, p: (_ for _ in ()).throw(RuntimeError("crash")),
    )
    with pytest.raises(RuntimeError, match="crash"):
        scan_worker.process_next_scan_job(block=False)
    assert events == ["nack", "db_close", "close"]
