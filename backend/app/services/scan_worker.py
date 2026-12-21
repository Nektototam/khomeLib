from __future__ import annotations

import logging
import signal
import time
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any

import dramatiq
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import job_log_context
from app.db import SessionLocal, set_session_statement_timeout
from app.models.scan_job import ScanJob
from app.schemas.admin import ScanQueuePayload
from app.services import admin as admin_service
from app.services import scan_queue
from app.services.ingestion.scan import run_basic_scan

logger = logging.getLogger(__name__)


def _summarize_exception(exc: BaseException) -> str:
    message = str(exc).strip()
    if not message:
        return exc.__class__.__name__
    return f"{exc.__class__.__name__}: {message}"


def _attach_error_details(
    stats: dict[str, Any],
    *,
    reason: str,
    stage: str,
    message: str | None,
    occurred_at: datetime,
    checkpoint: Mapping[str, Any] | None,
) -> dict[str, Any]:
    updated_stats = dict(stats)
    updated_stats["errorReason"] = reason
    updated_stats["errorStage"] = stage
    updated_stats["errorOccurredAt"] = occurred_at.isoformat()

    if message:
        trimmed_message = message.strip()
        if trimmed_message:
            updated_stats["errorMessage"] = trimmed_message[:500]

    if isinstance(checkpoint, Mapping):
        storage_root_index = checkpoint.get("storage_root_index")
        if isinstance(storage_root_index, int) and storage_root_index >= 0:
            updated_stats["lastStorageRootIndex"] = storage_root_index

        relative_path = checkpoint.get("last_completed_relative_path")
        if isinstance(relative_path, str) and relative_path.strip():
            updated_stats["lastCompletedRelativePath"] = relative_path

        archive_member_path = checkpoint.get("last_completed_archive_member_path")
        if isinstance(archive_member_path, str) and archive_member_path.strip():
            updated_stats["lastCompletedArchiveMemberPath"] = archive_member_path

    return updated_stats


class ScanWorkerJobNotFoundError(Exception):
    """Raised when a queued scan job is missing from the database."""


def configure_scan_statement_timeout(db: Session) -> None:
    settings = get_settings()
    set_session_statement_timeout(
        db,
        settings.scan_database_statement_timeout_ms,
    )


def process_scan_payload(db: Session, payload: ScanQueuePayload) -> ScanJob:
    with job_log_context(payload.job_id):
        configure_scan_statement_timeout(db)
        scan_job = db.get(ScanJob, payload.job_id)
        if scan_job is None:
            logger.warning("Dequeued payload for missing scan job %s", payload.job_id)
            raise ScanWorkerJobNotFoundError()
        if scan_job.status != "queued":
            logger.info(
                "Skipping dequeued scan job %s because status is %s instead of queued",
                scan_job.id,
                scan_job.status,
            )
            return scan_job

        # Record the moment the worker actually begins processing this job.
        # started_at defaults to job creation time; we override it here so that
        # the field accurately reflects when work started, not when it was queued.
        scan_job.started_at = datetime.now(UTC)
        db.commit()

        request = admin_service.build_scan_request_for_job(scan_job, fallback=payload)
        storage_roots = admin_service.resolve_scan_roots(db, request.storage_root_ids)
        logger.info(
            "Worker started scan job %s (mode=%s, roots=%s)",
            scan_job.id,
            request.mode,
            len(storage_roots),
        )
        target_root_ids = {storage_root.id for storage_root in storage_roots}
        admin_service.reconcile_scan_job_health(
            db,
            target_root_ids=target_root_ids,
            exclude_job_id=scan_job.id,
        )
        admin_service.suppress_overlapping_queued_scan_jobs(
            db,
            primary_job=scan_job,
            target_root_ids=target_root_ids,
        )
        admin_service.ensure_no_overlapping_active_scan_jobs(
            db,
            target_root_ids=target_root_ids,
            exclude_job_id=scan_job.id,
        )
        configure_scan_statement_timeout(db)

        try:
            result = run_basic_scan(db, scan_job, storage_roots, payload=request)
            logger.info(
                "Worker finished scan job %s with status=%s",
                result.id,
                result.status,
            )
            return result
        except Exception as exc:
            db.rollback()
            errored_job = mark_scan_job_error(
                db,
                payload.job_id,
                reason="workerException",
                stage="scan-worker",
                message=_summarize_exception(exc),
            )
            logger.exception(
                (
                    "Worker failed scan job %s "
                    "(reason=%s, stage=%s, checkpoint=%s, stats=%s, request=%s)"
                ),
                payload.job_id,
                "workerException",
                "scan-worker",
                errored_job.checkpoint_json if errored_job is not None else None,
                errored_job.stats if errored_job is not None else None,
                request.model_dump(mode="json"),
            )
            raise


def mark_scan_job_error(
    db: Session,
    job_id,
    *,
    reason: str = "workerException",
    stage: str = "scan-worker",
    message: str | None = None,
) -> ScanJob | None:
    scan_job = db.get(ScanJob, job_id)
    if scan_job is None:
        return None
    if scan_job.status in {"cancelled", "paused", "completed"}:
        return scan_job
    evaluation_time = datetime.now(UTC)
    errored_stats = dict(scan_job.stats or {})
    errored_stats["errors"] = int(errored_stats.get("errors", 0)) + 1
    errored_stats = _attach_error_details(
        errored_stats,
        reason=reason,
        stage=stage,
        message=message,
        occurred_at=evaluation_time,
        checkpoint=(
            scan_job.checkpoint_json if isinstance(scan_job.checkpoint_json, Mapping) else None
        ),
    )
    scan_job.status = "error"
    scan_job.finished_at = evaluation_time
    scan_job.stats = errored_stats
    db.commit()
    db.refresh(scan_job)
    return scan_job


def register_scan_actor(broker: dramatiq.Broker | None = None) -> dramatiq.Actor:
    """Register the Dramatiq actor for scan jobs on the configured broker."""
    target_broker = broker or scan_queue.get_broker()
    queue_name = scan_queue.get_dramatiq_queue_name()
    target_broker.declare_queue(queue_name)

    existing = target_broker.actors.get(scan_queue.SCAN_ACTOR_NAME)
    if existing is not None:
        return existing

    def _execute_scan_job(raw_payload: str) -> None:
        payload = ScanQueuePayload.model_validate_json(raw_payload)
        db = SessionLocal()
        try:
            process_scan_payload(db, payload)
        except ScanWorkerJobNotFoundError:
            return
        finally:
            db.close()

    return dramatiq.actor(
        _execute_scan_job,
        broker=target_broker,
        queue_name=queue_name,
        actor_name=scan_queue.SCAN_ACTOR_NAME,
        max_retries=0,
    )


def process_next_scan_job(*, block: bool = True, timeout: int | None = None) -> ScanJob | None:
    consumed = scan_queue.consume_next_scan_message(block=block, timeout=timeout)
    if consumed is None:
        return None
    consumer, message_proxy, payload = consumed

    db = SessionLocal()
    try:
        job = process_scan_payload(db, payload)
    except ScanWorkerJobNotFoundError:
        consumer.ack(message_proxy)
        raise
    except Exception:
        consumer.nack(message_proxy)
        raise
    else:
        consumer.ack(message_proxy)
        return job
    finally:
        db.close()
        close = getattr(consumer, "close", None)
        if callable(close):
            close()


def reconcile_worker_health_on_idle() -> None:
    db = SessionLocal()
    try:
        admin_service.reconcile_pending_scan_job_controls(db)
        admin_service.reconcile_scan_job_health(db)
        admin_service.reconcile_orphaned_queued_scan_jobs(db)
    finally:
        db.close()


def _run_dramatiq_daemon_worker(*, poll_timeout: int | None = None) -> int:
    broker = scan_queue.get_broker()
    register_scan_actor(broker)
    queue_name = scan_queue.get_dramatiq_queue_name()
    worker_timeout_ms = max(250, int((poll_timeout or 1) * 1000))

    try:
        reconcile_worker_health_on_idle()
    except Exception:
        logger.exception("Unhandled exception while reconciling scan jobs on startup")

    worker = dramatiq.Worker(
        broker,
        queues={queue_name},
        worker_timeout=worker_timeout_ms,
        worker_threads=1,
    )
    stop_requested = False

    def _handle_stop(_signum, _frame) -> None:
        nonlocal stop_requested
        stop_requested = True

    previous_sigint = signal.signal(signal.SIGINT, _handle_stop)
    previous_sigterm = signal.signal(signal.SIGTERM, _handle_stop)

    logger.info(
        "Starting Dramatiq worker (queue=%s, timeout_ms=%s)",
        queue_name,
        worker_timeout_ms,
    )
    worker.start()
    try:
        while not stop_requested:
            time.sleep(0.5)
    finally:
        worker.stop()
        signal.signal(signal.SIGINT, previous_sigint)
        signal.signal(signal.SIGTERM, previous_sigterm)
    return 0


def run_worker_loop(
    *,
    once: bool = False,
    max_jobs: int | None = None,
    poll_timeout: int | None = None,
    exit_on_idle: bool = False,
) -> int:
    if not once and max_jobs is None and not exit_on_idle:
        return _run_dramatiq_daemon_worker(poll_timeout=poll_timeout)

    processed_jobs = 0
    logger.info(
        "Entering worker loop (once=%s, max_jobs=%s, poll_timeout=%s, exit_on_idle=%s)",
        once,
        max_jobs,
        poll_timeout,
        exit_on_idle,
    )
    should_block_for_work = not once
    consecutive_errors = 0

    while True:
        try:
            job = process_next_scan_job(
                block=should_block_for_work,
                timeout=poll_timeout,
            )
            consecutive_errors = 0
        except ScanWorkerJobNotFoundError:
            consecutive_errors = 0
            processed_jobs += 1
            if once or (max_jobs is not None and processed_jobs >= max_jobs):
                return processed_jobs
            continue
        except Exception:
            processed_jobs += 1
            logger.exception("Unhandled exception while processing scan payload in worker loop")
            if once or (max_jobs is not None and processed_jobs >= max_jobs):
                raise
            consecutive_errors += 1
            backoff_seconds = min(0.5 * (2 ** (consecutive_errors - 1)), 30.0)
            time.sleep(backoff_seconds)
            continue

        if job is None:
            if should_block_for_work:
                try:
                    reconcile_worker_health_on_idle()
                except Exception:
                    logger.exception("Unhandled exception while reconciling scan jobs on idle")
            if once or exit_on_idle:
                logger.info(
                    "Worker exiting after idle poll (processed_jobs=%s)",
                    processed_jobs,
                )
                return processed_jobs
            continue

        processed_jobs += 1
        if once or (max_jobs is not None and processed_jobs >= max_jobs):
            return processed_jobs
