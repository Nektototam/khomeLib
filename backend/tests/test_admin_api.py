from uuid import UUID

from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.ingest_event import IngestEvent
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot


def test_enqueue_scan_job_for_storage_root(client, db_session: Session) -> None:
    storage_root = StorageRoot(
        name="Main NAS Library",
        source_type="nas",
        root_path=r"\\nas\books",
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert response.status_code == 202
    payload = response.json()
    assert payload["status"] == "completed"

    stored_job = db_session.get(ScanJob, UUID(payload["job_id"]))
    assert stored_job is not None
    assert stored_job.storage_root_id == storage_root.id
    assert stored_job.mode == "incremental"


def test_scan_runner_discovers_files_and_creates_events(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    root_dir = tmp_path / "library"
    root_dir.mkdir()
    (root_dir / "roadside-picnic.fb2").write_text("demo fb2", encoding="utf-8")
    docs_dir = root_dir / "docs"
    docs_dir.mkdir()
    (docs_dir / "stoicism-notes.pdf").write_bytes(b"%PDF-1.4 demo")

    storage_root = StorageRoot(
        name="Tmp Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "full"},
    )
    assert response.status_code == 202
    payload = response.json()
    stored_job = db_session.get(ScanJob, UUID(payload["job_id"]))
    assert stored_job is not None
    assert stored_job.status == "completed"
    assert stored_job.stats["filesDiscovered"] == 2
    assert stored_job.stats["contentFilesCreated"] == 2
    assert stored_job.stats["ingestEventsCreated"] == 6

    content_files = db_session.query(ContentFile).order_by(ContentFile.file_name.asc()).all()
    assert len(content_files) == 2
    assert content_files[0].file_name == "roadside-picnic.fb2"
    assert content_files[0].media_format == "fb2"
    assert content_files[1].file_name == "stoicism-notes.pdf"
    assert content_files[1].media_format == "pdf"

    ingest_events = db_session.query(IngestEvent).order_by(IngestEvent.created_at.asc()).all()
    assert len(ingest_events) == 6
    assert ingest_events[0].event_type == "discover"
    assert {event.event_type for event in ingest_events} == {
        "discover",
        "metadata_extract",
        "text_extract",
    }

    content_items = db_session.query(ContentItem).order_by(ContentItem.title.asc()).all()
    assert len(content_items) == 2
    assert content_items[0].title == "Roadside Picnic"
    assert content_items[0].content_type == "book"
    assert content_items[1].content_type == "document"


def test_scan_runner_marks_missing_root_in_stats(client, db_session: Session, tmp_path) -> None:
    missing_path = tmp_path / "missing-root"
    storage_root = StorageRoot(
        name="Missing Root",
        source_type="documents",
        root_path=str(missing_path),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)]},
    )
    assert response.status_code == 202
    stored_job = db_session.get(ScanJob, UUID(response.json()["job_id"]))
    assert stored_job is not None
    assert stored_job.status == "completed"
    assert stored_job.stats["missingRoots"] == 1
    assert stored_job.stats["filesDiscovered"] == 0


def test_enqueue_scan_job_returns_404_for_missing_root(client) -> None:
    response = client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": ["aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"]},
    )
    assert response.status_code == 404


def test_list_scan_jobs_with_filters(client, db_session: Session) -> None:
    storage_root = StorageRoot(
        name="Docs",
        source_type="documents",
        root_path=r"D:\Docs",
    )
    db_session.add(storage_root)
    db_session.flush()
    queued_job = ScanJob(storage_root_id=storage_root.id, status="queued", mode="full")
    completed_job = ScanJob(status="completed", mode="incremental")
    db_session.add_all([queued_job, completed_job])
    db_session.commit()

    response = client.get(
        f"/api/v1/admin/scan-jobs?status=queued&storage_root_id={storage_root.id}"
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["id"] == str(queued_job.id)
    assert payload["items"][0]["status"] == "queued"


def test_get_scan_job_detail(client, db_session: Session) -> None:
    job = ScanJob(status="running", mode="incremental")
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = client.get(f"/api/v1/admin/scan-jobs/{job.id}")
    assert response.status_code == 200
    payload = response.json()
    assert payload["id"] == str(job.id)
    assert payload["status"] == "running"


def test_get_missing_scan_job_returns_404(client) -> None:
    response = client.get("/api/v1/admin/scan-jobs/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
    assert response.status_code == 404


def test_list_ingest_events_with_filters(client, db_session: Session) -> None:
    storage_root = StorageRoot(
        name="Docs",
        source_type="documents",
        root_path=r"D:\Docs",
    )
    db_session.add(storage_root)
    db_session.flush()
    content_item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="document",
        title="Notes",
    )
    db_session.add(content_item)
    db_session.flush()
    content_file = ContentFile(
        content_item_id=content_item.id,
        storage_root_id=storage_root.id,
        relative_path="notes/alpha.pdf",
        file_name="alpha.pdf",
    )
    db_session.add(content_file)
    db_session.flush()
    db_session.add_all(
        [
            IngestEvent(
                content_file_id=content_file.id,
                event_type="extract_text",
                status="completed",
                payload_json={"pages": 10},
            ),
            IngestEvent(
                content_file_id=content_file.id,
                event_type="build_embeddings",
                status="queued",
            ),
        ]
    )
    db_session.commit()

    response = client.get(
        f"/api/v1/admin/ingest-events?content_file_id={content_file.id}&status=completed"
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["event_type"] == "extract_text"
    assert payload["items"][0]["payload_json"]["pages"] == 10
