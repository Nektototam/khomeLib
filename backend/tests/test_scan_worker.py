from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.schemas.admin import ScanQueuePayload
from app.services import scan_worker


def test_run_worker_loop_continues_after_idle_until_job_processed(monkeypatch) -> None:
    events = iter([None, SimpleNamespace(id="job-1")])

    def fake_process_next_scan_job(*, block: bool = True, timeout=None):
        return next(events)

    monkeypatch.setattr(scan_worker, "process_next_scan_job", fake_process_next_scan_job)
    monkeypatch.setattr(
        scan_worker.embedding_worker,
        "process_next_embedding_job",
        lambda **kwargs: None,
    )

    processed_jobs = scan_worker.run_worker_loop(max_jobs=1, poll_timeout=1)

    assert processed_jobs == 1


def test_run_worker_loop_can_exit_on_idle_when_requested(monkeypatch) -> None:
    monkeypatch.setattr(
        scan_worker,
        "process_next_scan_job",
        lambda **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker.embedding_worker,
        "process_next_embedding_job",
        lambda **kwargs: None,
    )

    processed_jobs = scan_worker.run_worker_loop(exit_on_idle=True, poll_timeout=1)

    assert processed_jobs == 0


def test_run_worker_loop_once_still_exits_without_job(monkeypatch) -> None:
    monkeypatch.setattr(
        scan_worker,
        "process_next_scan_job",
        lambda **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker.embedding_worker,
        "process_next_embedding_job",
        lambda **kwargs: None,
    )

    processed_jobs = scan_worker.run_worker_loop(once=True, poll_timeout=1)

    assert processed_jobs == 0


def test_run_worker_loop_processes_embedding_job_when_scan_queue_is_empty(monkeypatch) -> None:
    monkeypatch.setattr(scan_worker, "process_next_scan_job", lambda **kwargs: None)
    monkeypatch.setattr(
        scan_worker.embedding_worker,
        "process_next_embedding_job",
        lambda **kwargs: 3,
    )

    processed_jobs = scan_worker.run_worker_loop(max_jobs=1, poll_timeout=1)

    assert processed_jobs == 1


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

    monkeypatch.setattr(scan_worker.ingestion, "run_basic_scan", fake_run_basic_scan)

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
        scan_worker.ingestion,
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
        scan_worker.ingestion,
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