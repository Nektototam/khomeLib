"""DTO mapping helpers for scan job service decomposition.

This module is introduced by spec 016 as the target home for scan-job specific
schema/DTO translation helpers currently concentrated in `app.services.admin`.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime

from app.models.ingest_event import IngestEvent
from app.models.scan_job import ScanJob
from app.schemas.admin import IngestEventDto, LifecycleControlAction, ScanJobDto

LIFECYCLE_ACTIONS = {"pause", "cancel"}


def _get_requested_action(model: ScanJob) -> tuple[LifecycleControlAction | None, datetime | None]:
	raw_control_request = model.control_request_json
	if not isinstance(raw_control_request, Mapping):
		return None, None

	raw_action = raw_control_request.get("action")
	action: LifecycleControlAction | None = (
		raw_action if raw_action in LIFECYCLE_ACTIONS else None
	)
	raw_requested_at = raw_control_request.get("requested_at")
	if not isinstance(raw_requested_at, str):
		return action, None

	try:
		return action, datetime.fromisoformat(raw_requested_at)
	except ValueError:
		return action, None


def to_dto(model: ScanJob) -> ScanJobDto:
	requested_action, requested_action_at = _get_requested_action(model)
	return ScanJobDto(
		id=model.id,
		storage_root_id=model.storage_root_id,
		job_type=model.job_type,
		mode=model.mode,
		status=model.status,
		started_at=model.started_at,
		heartbeat_at=model.heartbeat_at,
		finished_at=model.finished_at,
		stats=model.stats or {},
		requested_action=requested_action,
		requested_action_at=requested_action_at,
	)


def to_ingest_event_dto(model: IngestEvent) -> IngestEventDto:
	return IngestEventDto(
		id=model.id,
		content_file_id=model.content_file_id,
		event_type=model.event_type,
		status=model.status,
		payload_json=model.payload_json or {},
		created_at=model.created_at,
	)


__all__ = ["to_dto", "to_ingest_event_dto"]
