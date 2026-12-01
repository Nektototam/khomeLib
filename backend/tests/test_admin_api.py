import zipfile as _std_zipfile
from datetime import UTC, datetime, timedelta
from uuid import UUID
from zipfile import ZIP_DEFLATED, ZipFile

from sqlalchemy.orm import Session

# Pre-import submodules so monkeypatch string targets for their internal imports
# (zipfile in archive/extractors, persist in progress) resolve even if lazy-loaded.
import app.services.ingestion.progress as _progress_mod
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.ingest_event import IngestEvent
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.schemas.admin import ScanQueuePayload
from app.services import scan_queue, scan_worker

# Direct imports for decomposition surface (post 016 migration).
# The legacy 'ingestion' package reexports are still supported for external compat.
from app.services.ingestion.progress import persist_scan_job_progress as _persist_scan_job_progress


class FakeRedis:
    def __init__(self) -> None:
        self._items: list[tuple[str, str]] = []

    def rpush(self, key: str, value: str) -> int:
        self._items.append((key, value))
        return len(self._items)

    def lpop(self, key: str) -> str | None:
        if not self._items:
            return None
        queued_key, value = self._items.pop(0)
        assert queued_key == key
        return value

    def blpop(self, key: str, timeout: int = 0) -> tuple[str, str] | None:
        value = self.lpop(key)
        if value is None:
            return None
        return key, value

    def lrange(self, key: str, start: int, end: int) -> list[str]:
        values = [value for queued_key, value in self._items if queued_key == key]
        if end == -1:
            return values[start:]
        return values[start : end + 1]


def install_fake_scan_queue(monkeypatch) -> FakeRedis:
    fake_redis = FakeRedis()
    monkeypatch.setattr(scan_queue, "get_redis_client", lambda: fake_redis)
    return fake_redis


def process_single_queued_scan(db_session: Session) -> ScanJob:
    payload = scan_queue.dequeue_scan_job(block=False)
    assert payload is not None
    return scan_worker.process_scan_payload(db_session, payload)


def test_enqueue_scan_job_for_storage_root(admin_client, db_session: Session, monkeypatch) -> None:
    install_fake_scan_queue(monkeypatch)

    storage_root = StorageRoot(
        name="Main NAS Library",
        source_type="nas",
        root_path=r"\\nas\books",
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert response.status_code == 202
    payload = response.json()
    assert payload["status"] == "queued"

    stored_job = db_session.get(ScanJob, UUID(payload["job_id"]))
    assert stored_job is not None
    assert stored_job.storage_root_id == storage_root.id
    assert stored_job.mode == "incremental"
    assert stored_job.status == "queued"


def test_scan_runner_discovers_files_and_creates_events(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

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

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "full"},
    )
    assert response.status_code == 202
    stored_job = process_single_queued_scan(db_session)
    assert stored_job is not None
    assert stored_job.status == "completed"
    assert stored_job.stats["filesDiscovered"] == 2
    assert stored_job.stats["contentFilesCreated"] == 2
    assert stored_job.stats["ingestEventsCreated"] == 2

    content_files = db_session.query(ContentFile).order_by(ContentFile.file_name.asc()).all()
    assert len(content_files) == 2
    assert content_files[0].file_name == "roadside-picnic.fb2"
    assert content_files[0].media_format == "fb2"
    assert content_files[1].file_name == "stoicism-notes.pdf"
    assert content_files[1].media_format == "pdf"

    ingest_events = db_session.query(IngestEvent).order_by(IngestEvent.created_at.asc()).all()
    assert len(ingest_events) == 2
    assert ingest_events[0].event_type == "ingest_file"
    assert {event.event_type for event in ingest_events} == {
        "ingest_file",
    }

    content_items = db_session.query(ContentItem).order_by(ContentItem.title.asc()).all()
    assert len(content_items) == 2
    assert content_items[0].title == "Roadside Picnic"
    assert content_items[0].content_type == "book"
    assert content_items[1].content_type == "document"


def test_scan_runner_reads_json_escaped_windows_path(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "escaped-library"
    root_dir.mkdir()
    (root_dir / "alpha.fb2").write_text("demo fb2", encoding="utf-8")
    stored_path = str(root_dir).replace("\\", "\\\\")

    storage_root = StorageRoot(
        name="Escaped Path Root",
        source_type="nas",
        root_path=stored_path,
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "full"},
    )
    assert response.status_code == 202
    stored_job = process_single_queued_scan(db_session)
    assert stored_job is not None
    assert stored_job.status == "completed"
    assert stored_job.stats["filesDiscovered"] == 1
    assert stored_job.stats["missingRoots"] == 0


def test_incremental_scan_skips_unchanged_existing_files(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "incremental-library"
    root_dir.mkdir()
    source_file = root_dir / "alpha.fb2"
    source_file.write_text(
        "<?xml version='1.0' encoding='utf-8'?>"
        "<FictionBook><description><title-info><book-title>Alpha</book-title>"
        "</title-info></description><body><section><p>Alpha text</p>"
        "</section></body></FictionBook>",
        encoding="utf-8",
    )

    storage_root = StorageRoot(
        name="Incremental Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    first_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert first_response.status_code == 202
    first_job = process_single_queued_scan(db_session)
    assert first_job.status == "completed"

    content_file = db_session.query(ContentFile).one()
    first_indexed_at = content_file.indexed_at
    first_last_seen_at = content_file.last_seen_at
    initial_ingest_events = db_session.query(IngestEvent).count()

    second_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert second_response.status_code == 202
    second_job = process_single_queued_scan(db_session)
    assert second_job.status == "completed"
    assert second_job.stats["filesDiscovered"] == 1
    assert second_job.stats["contentFilesSkipped"] == 1
    assert second_job.stats["contentFilesCreated"] == 0
    assert second_job.stats["contentFilesUpdated"] == 0
    assert second_job.stats["ingestEventsCreated"] == 0

    db_session.refresh(content_file)
    assert db_session.query(IngestEvent).count() == initial_ingest_events
    assert content_file.indexed_at == first_indexed_at
    assert content_file.last_seen_at is not None
    assert first_last_seen_at is not None
    assert content_file.last_seen_at >= first_last_seen_at


def test_incremental_scan_reprocesses_changed_existing_files(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    import os

    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "incremental-changed-library"
    root_dir.mkdir()
    source_file = root_dir / "alpha.fb2"
    source_file.write_text(
        "<?xml version='1.0' encoding='utf-8'?>"
        "<FictionBook><description><title-info><book-title>Alpha</book-title>"
        "</title-info></description><body><section><p>Alpha text</p>"
        "</section></body></FictionBook>",
        encoding="utf-8",
    )

    storage_root = StorageRoot(
        name="Incremental Changed Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    first_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert first_response.status_code == 202
    first_job = process_single_queued_scan(db_session)
    assert first_job.status == "completed"

    content_file = db_session.query(ContentFile).one()
    first_indexed_at = content_file.indexed_at
    first_signature = content_file.content_signature

    source_file.write_text(
        "<?xml version='1.0' encoding='utf-8'?>"
        "<FictionBook><description><title-info><book-title>Beta</book-title>"
        "</title-info></description><body><section><p>Beta text changed</p>"
        "</section></body></FictionBook>",
        encoding="utf-8",
    )
    file_stat = source_file.stat()
    os.utime(source_file, ns=(file_stat.st_atime_ns, file_stat.st_mtime_ns + 5_000_000_000))

    second_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert second_response.status_code == 202
    second_job = process_single_queued_scan(db_session)
    assert second_job.status == "completed"
    assert second_job.stats["filesDiscovered"] == 1
    assert second_job.stats["contentFilesSkipped"] == 0
    assert second_job.stats["contentFilesUpdated"] == 1
    assert second_job.stats["ingestEventsCreated"] == 1

    db_session.expire_all()
    updated_content_file = db_session.query(ContentFile).one()
    updated_content_item = db_session.query(ContentItem).one()
    assert db_session.query(IngestEvent).count() == 2
    assert updated_content_file.indexed_at != first_indexed_at
    assert updated_content_file.content_signature != first_signature
    assert updated_content_item.title == "Beta"


def test_incremental_scan_fast_skips_unchanged_archive_members(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "incremental-archive-library"
    root_dir.mkdir()
    archive_path = root_dir / "f.fb2-001-042.zip"
    with ZipFile(archive_path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr(
            "flibusta/alpha.fb2",
            "<?xml version='1.0' encoding='utf-8'?>"
            "<FictionBook><description><title-info><book-title>Alpha</book-title>"
            "</title-info></description><body><section><p>Alpha text</p>"
            "</section></body></FictionBook>",
        )

    storage_root = StorageRoot(
        name="Incremental Archive Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    first_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert first_response.status_code == 202
    first_job = process_single_queued_scan(db_session)
    assert first_job.status == "completed"

    initial_ingest_events = db_session.query(IngestEvent).count()

    class UnexpectedArchiveOpen(RuntimeError):
        pass

    def fail_on_zip_open(*args, **kwargs):
        raise UnexpectedArchiveOpen("unchanged archive should not be reopened")

    monkeypatch.setattr(_std_zipfile, "ZipFile", fail_on_zip_open)

    second_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert second_response.status_code == 202
    second_job = process_single_queued_scan(db_session)
    assert second_job.status == "completed"
    assert second_job.stats["filesDiscovered"] == 1
    assert second_job.stats["contentFilesSkipped"] == 1
    assert second_job.stats["contentFilesCreated"] == 0
    assert second_job.stats["contentFilesUpdated"] == 0
    assert second_job.stats["ingestEventsCreated"] == 0
    assert second_job.stats["archivesFastSkipped"] == 1

    assert db_session.query(IngestEvent).count() == initial_ingest_events


def test_scan_runner_opens_fb2_archive_member_only_once_for_ingest(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "single-open-archive-library"
    root_dir.mkdir()
    archive_path = root_dir / "f.fb2-001-001.zip"
    with ZipFile(archive_path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr(
            "alpha.fb2",
            "<?xml version='1.0' encoding='utf-8'?>"
            "<FictionBook><description><title-info><book-title>Alpha</book-title>"
            "</title-info></description><body><section><p>Alpha text</p>"
            "</section></body></FictionBook>",
        )

    storage_root = StorageRoot(
        name="Single Open Archive Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    real_zip_file = _std_zipfile.ZipFile
    open_count = 0

    def counting_zip_file(*args, **kwargs):
        nonlocal open_count
        open_count += 1
        return real_zip_file(*args, **kwargs)

    monkeypatch.setattr(_std_zipfile, "ZipFile", counting_zip_file)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert response.status_code == 202

    stored_job = process_single_queued_scan(db_session)
    assert stored_job.status == "completed"
    assert stored_job.stats["filesDiscovered"] == 1
    assert stored_job.stats["contentFilesCreated"] == 1
    assert open_count == 1


def test_scan_runner_batches_progress_persistence_for_new_files(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "batched-progress-library"
    root_dir.mkdir()
    for index in range(120):
        (root_dir / f"book-{index:02d}.fb2").write_text(
            "<?xml version='1.0' encoding='utf-8'?>"
            f"<FictionBook><description><title-info><book-title>Book {index}</book-title>"
            "</title-info></description><body><section><p>Alpha text</p>"
            "</section></body></FictionBook>",
            encoding="utf-8",
        )

    storage_root = StorageRoot(
        name="Batched Progress Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    real_persist = _persist_scan_job_progress
    persist_calls = 0

    def counting_persist(*args, **kwargs):
        nonlocal persist_calls
        persist_calls += 1
        return real_persist(*args, **kwargs)

    monkeypatch.setattr(
        _progress_mod,
        "persist_scan_job_progress",
        counting_persist,
    )

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert response.status_code == 202

    stored_job = process_single_queued_scan(db_session)
    assert stored_job.status == "completed"
    assert stored_job.stats["filesDiscovered"] == 120
    assert stored_job.stats["contentFilesCreated"] == 120
    assert persist_calls <= 5


def test_scan_runner_batches_progress_persistence_for_fast_skipped_archives(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "batched-fast-skip-library"
    root_dir.mkdir()
    for index in range(8):
        archive_path = root_dir / f"f.fb2-{index:03d}.zip"
        with ZipFile(archive_path, "w", compression=ZIP_DEFLATED) as archive:
            archive.writestr(
                f"books/book-{index:03d}.fb2",
                "<?xml version='1.0' encoding='utf-8'?>"
                f"<FictionBook><description><title-info><book-title>Book {index}</book-title>"
                "</title-info></description><body><section><p>Alpha text</p>"
                "</section></body></FictionBook>",
            )

    storage_root = StorageRoot(
        name="Batched Fast Skip Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    first_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert first_response.status_code == 202
    first_job = process_single_queued_scan(db_session)
    assert first_job.status == "completed"

    real_persist = _persist_scan_job_progress
    persist_calls = 0

    def counting_persist(*args, **kwargs):
        nonlocal persist_calls
        persist_calls += 1
        return real_persist(*args, **kwargs)

    monkeypatch.setattr(
        _progress_mod,
        "persist_scan_job_progress",
        counting_persist,
    )

    second_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert second_response.status_code == 202

    stored_job = process_single_queued_scan(db_session)
    assert stored_job.status == "completed"
    assert stored_job.stats["filesDiscovered"] == 8
    assert stored_job.stats["contentFilesSkipped"] == 8
    assert stored_job.stats["archivesFastSkipped"] == 8
    assert persist_calls <= 4


def test_incremental_scan_marks_missing_files_and_hides_item(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "incremental-missing-library"
    root_dir.mkdir()
    source_file = root_dir / "alpha.fb2"
    source_file.write_text(
        "<?xml version='1.0' encoding='utf-8'?>"
        "<FictionBook><description><title-info><book-title>Alpha</book-title>"
        "</title-info></description><body><section><p>Alpha text</p>"
        "</section></body></FictionBook>",
        encoding="utf-8",
    )

    storage_root = StorageRoot(
        name="Incremental Missing Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    first_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert first_response.status_code == 202
    first_job = process_single_queued_scan(db_session)
    assert first_job.status == "completed"

    content_file = db_session.query(ContentFile).one()
    content_item = db_session.query(ContentItem).one()
    source_file.unlink()

    second_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert second_response.status_code == 202
    second_job = process_single_queued_scan(db_session)
    assert second_job.status == "completed"
    assert second_job.stats["filesDiscovered"] == 0
    assert second_job.stats["contentFilesMarkedMissing"] == 1
    assert second_job.stats["contentItemsMarkedDeleted"] == 1

    db_session.refresh(content_file)
    db_session.refresh(content_item)
    assert content_file.is_available is False
    assert content_item.is_deleted is True

    content_items_response = admin_client.get("/api/v1/content-items")
    assert content_items_response.status_code == 200
    assert content_items_response.json()["total"] == 0


def test_incremental_scan_restores_item_when_file_reappears(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "incremental-restore-library"
    root_dir.mkdir()
    source_file = root_dir / "alpha.fb2"
    source_file.write_text(
        "<?xml version='1.0' encoding='utf-8'?>"
        "<FictionBook><description><title-info><book-title>Alpha</book-title>"
        "</title-info></description><body><section><p>Alpha text</p>"
        "</section></body></FictionBook>",
        encoding="utf-8",
    )

    storage_root = StorageRoot(
        name="Incremental Restore Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert response.status_code == 202
    initial_job = process_single_queued_scan(db_session)
    assert initial_job.status == "completed"

    content_file = db_session.query(ContentFile).one()
    content_item = db_session.query(ContentItem).one()

    source_file.unlink()
    delete_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert delete_response.status_code == 202
    delete_job = process_single_queued_scan(db_session)
    assert delete_job.stats["contentItemsMarkedDeleted"] == 1

    source_file.write_text(
        "<?xml version='1.0' encoding='utf-8'?>"
        "<FictionBook><description><title-info><book-title>Alpha</book-title>"
        "</title-info></description><body><section><p>Alpha text</p>"
        "</section></body></FictionBook>",
        encoding="utf-8",
    )

    restore_response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )
    assert restore_response.status_code == 202
    restore_job = process_single_queued_scan(db_session)
    assert restore_job.status == "completed"
    assert restore_job.stats["contentItemsRestored"] == 1

    db_session.refresh(content_file)
    db_session.refresh(content_item)
    assert content_file.is_available is True
    assert content_item.is_deleted is False

    content_items_response = admin_client.get("/api/v1/content-items")
    assert content_items_response.status_code == 200
    assert content_items_response.json()["total"] == 1


def test_scan_runner_marks_missing_root_in_stats(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    missing_path = tmp_path / "missing-root"
    storage_root = StorageRoot(
        name="Missing Root",
        source_type="documents",
        root_path=str(missing_path),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)]},
    )
    assert response.status_code == 202
    stored_job = process_single_queued_scan(db_session)
    assert stored_job is not None
    assert stored_job.status == "error"
    assert stored_job.stats["missingRoots"] == 1
    assert stored_job.stats["filesDiscovered"] == 0
    assert stored_job.stats["errorReason"] == "missingStorageRoots"


def test_scan_runner_respects_max_files_limit(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "limited-library"
    root_dir.mkdir()
    (root_dir / "alpha.fb2").write_text("demo fb2", encoding="utf-8")
    (root_dir / "beta.txt").write_text("demo txt", encoding="utf-8")

    storage_root = StorageRoot(
        name="Limited Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
            "max_files": 1,
        },
    )
    assert response.status_code == 202

    stored_job = process_single_queued_scan(db_session)
    assert stored_job is not None
    assert stored_job.status == "completed"
    assert stored_job.stats["filesDiscovered"] == 1
    assert stored_job.stats["contentFilesCreated"] == 1
    assert stored_job.stats["ingestEventsCreated"] == 1
    assert stored_job.stats["scanLimitReached"] == 1
    assert stored_job.stats["maxFiles"] == 1

    assert db_session.query(ContentFile).count() == 1
    assert db_session.query(ContentItem).count() == 1


def test_scan_runner_respects_max_archive_members_per_archive(
    admin_client,
    db_session: Session,
    tmp_path,
    monkeypatch,
) -> None:
    import zipfile

    install_fake_scan_queue(monkeypatch)

    root_dir = tmp_path / "limited-zip-library"
    root_dir.mkdir()
    archive_path = root_dir / "sample.zip"
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.writestr(
            "one.fb2",
            "<?xml version='1.0' encoding='utf-8'?>"
            "<FictionBook><description><title-info><book-title>One</book-title>"
            "</title-info></description><body><section><p>One text</p>"
            "</section></body></FictionBook>",
        )
        archive.writestr(
            "two.fb2",
            "<?xml version='1.0' encoding='utf-8'?>"
            "<FictionBook><description><title-info><book-title>Two</book-title>"
            "</title-info></description><body><section><p>Two text</p>"
            "</section></body></FictionBook>",
        )

    storage_root = StorageRoot(
        name="Limited ZIP Library",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
            "max_archive_members_per_archive": 1,
        },
    )
    assert response.status_code == 202

    stored_job = process_single_queued_scan(db_session)
    assert stored_job is not None
    assert stored_job.status == "completed"
    assert stored_job.stats["archivesScanned"] == 1
    assert stored_job.stats["filesDiscovered"] == 1
    assert stored_job.stats["scanLimitReached"] == 1
    assert stored_job.stats["maxArchiveMembersPerArchive"] == 1
    assert db_session.query(ContentFile).count() == 1


def test_enqueue_scan_job_returns_503_when_queue_is_unavailable(
    admin_client,
    db_session: Session,
    monkeypatch,
) -> None:
    storage_root = StorageRoot(
        name="Queue Failure Library",
        source_type="nas",
        root_path=r"\\nas\books",
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    def raise_queue_error(_payload) -> None:
        raise scan_queue.ScanQueueUnavailableError()

    monkeypatch.setattr(scan_queue, "enqueue_scan_job", raise_queue_error)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)]},
    )

    assert response.status_code == 503
    stored_jobs = db_session.query(ScanJob).all()
    assert len(stored_jobs) == 1
    assert stored_jobs[0].status == "error"
    assert stored_jobs[0].stats["queueUnavailable"] == 1
    assert stored_jobs[0].stats["errorReason"] == "queueUnavailable"
    assert stored_jobs[0].stats["errorStage"] == "admin-enqueue"


def test_enqueue_scan_job_returns_404_for_missing_root(admin_client) -> None:
    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": ["aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"]},
    )
    assert response.status_code == 404


def test_enqueue_scan_job_returns_409_for_overlapping_active_target(
    admin_client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Busy Library",
        source_type="nas",
        root_path=r"\\nas\busy-books",
    )
    db_session.add(storage_root)
    db_session.flush()

    active_job = ScanJob(
        storage_root_id=storage_root.id,
        status="running",
        mode="incremental",
        started_at=datetime.now(UTC),
        stats={"lastProgressAtTs": int(datetime.now(UTC).timestamp())},
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
        },
    )
    db_session.add(active_job)
    db_session.commit()

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )

    assert response.status_code == 409
    assert "already covers this target" in response.json()["detail"]


def test_enqueue_scan_job_returns_409_when_aggregate_job_overlaps_requested_root(
    admin_client,
    db_session: Session,
) -> None:
    storage_root_a = StorageRoot(
        name="Root A",
        source_type="nas",
        root_path=r"\\nas\root-a",
    )
    storage_root_b = StorageRoot(
        name="Root B",
        source_type="nas",
        root_path=r"\\nas\root-b",
    )
    db_session.add_all([storage_root_a, storage_root_b])
    db_session.flush()

    active_job = ScanJob(
        status="running",
        mode="incremental",
        started_at=datetime.now(UTC),
        stats={"lastProgressAtTs": int(datetime.now(UTC).timestamp())},
        request_payload_json={
            "storage_root_ids": [str(storage_root_a.id), str(storage_root_b.id)],
            "mode": "incremental",
        },
    )
    db_session.add(active_job)
    db_session.commit()

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root_b.id)], "mode": "incremental"},
    )

    assert response.status_code == 409
    assert "already covers this target" in response.json()["detail"]


def test_enqueue_scan_job_marks_stale_running_overlap_as_error_and_allows_retry(
    admin_client,
    db_session: Session,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    storage_root = StorageRoot(
        name="Stale Library",
        source_type="nas",
        root_path=r"\\nas\stale-books",
    )
    db_session.add(storage_root)
    db_session.flush()

    stale_job = ScanJob(
        storage_root_id=storage_root.id,
        status="running",
        mode="incremental",
        started_at=datetime.now(UTC) - timedelta(minutes=30),
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
        },
    )
    db_session.add(stale_job)
    db_session.commit()

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)], "mode": "incremental"},
    )

    assert response.status_code == 202
    db_session.refresh(stale_job)
    assert stale_job.status == "error"
    assert stale_job.stats["staleDetected"] == 1
    assert stale_job.stats["staleBeforeFirstCheckpoint"] == 1
    assert stale_job.stats["errorReason"] == "staleBeforeFirstCheckpoint"


def test_list_scan_jobs_reconciles_stale_running_job_before_rendering(
    admin_client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Stale Visible Library",
        source_type="nas",
        root_path=r"\\nas\stale-visible-books",
    )
    db_session.add(storage_root)
    db_session.flush()

    stale_job = ScanJob(
        storage_root_id=storage_root.id,
        status="running",
        mode="incremental",
        started_at=datetime.now(UTC) - timedelta(minutes=30),
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
        },
    )
    db_session.add(stale_job)
    db_session.commit()

    response = admin_client.get("/api/v1/admin/scan-jobs")

    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["status"] == "error"

    db_session.refresh(stale_job)
    assert stale_job.status == "error"


def test_list_scan_jobs_keeps_recent_heartbeat_running_job_active(
    admin_client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Heartbeat Visible Library",
        source_type="nas",
        root_path=r"\\nas\heartbeat-visible-books",
    )
    db_session.add(storage_root)
    db_session.flush()

    heartbeat_job = ScanJob(
        storage_root_id=storage_root.id,
        status="running",
        mode="incremental",
        started_at=datetime.now(UTC) - timedelta(minutes=30),
        heartbeat_at=datetime.now(UTC) - timedelta(seconds=10),
        stats={"lastProgressAtTs": int((datetime.now(UTC) - timedelta(minutes=20)).timestamp())},
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
        },
    )
    db_session.add(heartbeat_job)
    db_session.commit()

    response = admin_client.get("/api/v1/admin/scan-jobs")

    assert response.status_code == 200
    payload = response.json()
    listed_job = next(item for item in payload["items"] if item["id"] == str(heartbeat_job.id))
    assert listed_job["status"] == "running"
    assert listed_job["heartbeat_at"] is not None

    db_session.refresh(heartbeat_job)
    assert heartbeat_job.status == "running"


def test_list_scan_jobs_suppresses_overlapping_queued_duplicates(
    admin_client,
    db_session: Session,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    storage_root = StorageRoot(
        name="Queued Duplicate Library",
        source_type="nas",
        root_path=r"\\nas\queued-duplicate-books",
    )
    db_session.add(storage_root)
    db_session.flush()

    now = datetime.now(UTC)
    first_job = ScanJob(
        storage_root_id=storage_root.id,
        status="queued",
        mode="incremental",
        started_at=now - timedelta(minutes=2),
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
        },
    )
    duplicate_job = ScanJob(
        storage_root_id=storage_root.id,
        status="queued",
        mode="incremental",
        started_at=now - timedelta(minutes=1),
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
        },
    )
    db_session.add_all([first_job, duplicate_job])
    db_session.commit()

    scan_queue.enqueue_scan_job(
        ScanQueuePayload(
            job_id=first_job.id,
            storage_root_ids=[storage_root.id],
            mode="incremental",
        )
    )

    response = admin_client.get("/api/v1/admin/scan-jobs")

    assert response.status_code == 200
    payload = response.json()
    returned_statuses = {item["id"]: item["status"] for item in payload["items"]}
    assert returned_statuses[str(first_job.id)] == "queued"
    assert returned_statuses[str(duplicate_job.id)] == "error"

    db_session.refresh(first_job)
    db_session.refresh(duplicate_job)
    assert first_job.status == "queued"
    assert duplicate_job.status == "error"
    assert duplicate_job.stats["duplicateSuppressed"] == 1
    assert duplicate_job.stats["errorReason"] == "duplicateSuppressed"


def test_list_scan_jobs_marks_orphaned_queued_job_as_error(
    admin_client,
    db_session: Session,
    monkeypatch,
) -> None:
    install_fake_scan_queue(monkeypatch)

    storage_root = StorageRoot(
        name="Orphaned Queue Library",
        source_type="nas",
        root_path=r"\\nas\orphaned-queue-books",
    )
    db_session.add(storage_root)
    db_session.flush()

    orphaned_job = ScanJob(
        storage_root_id=storage_root.id,
        status="queued",
        mode="incremental",
        started_at=datetime.now(UTC) - timedelta(minutes=2),
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
        },
    )
    db_session.add(orphaned_job)
    db_session.commit()

    response = admin_client.get("/api/v1/admin/scan-jobs")

    assert response.status_code == 200
    payload = response.json()
    returned_statuses = {item["id"]: item["status"] for item in payload["items"]}
    assert returned_statuses[str(orphaned_job.id)] == "error"

    db_session.refresh(orphaned_job)
    assert orphaned_job.status == "error"
    assert orphaned_job.stats["queueOrphaned"] == 1
    assert orphaned_job.stats["errorReason"] == "queueOrphaned"


def test_list_scan_jobs_still_responds_when_queue_is_unavailable(
    admin_client,
    db_session: Session,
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

    monkeypatch.setattr(
        scan_queue,
        "list_queued_scan_jobs",
        lambda: (_ for _ in ()).throw(scan_queue.ScanQueueUnavailableError()),
    )

    response = admin_client.get("/api/v1/admin/scan-jobs")

    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["id"] == str(job.id)
    assert payload["items"][0]["status"] == "queued"


def test_list_scan_jobs_with_filters(admin_client, db_session: Session) -> None:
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

    response = admin_client.get(
        f"/api/v1/admin/scan-jobs?status=queued&storage_root_id={storage_root.id}"
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["id"] == str(queued_job.id)
    assert payload["items"][0]["status"] == "queued"


def test_list_scan_jobs_applies_limit_and_offset_in_database_query(
    admin_client,
    db_session: Session,
) -> None:
    now = datetime.now(UTC)
    older_job = ScanJob(
        status="completed",
        mode="incremental",
        started_at=now - timedelta(minutes=2),
    )
    newer_job = ScanJob(
        status="error",
        mode="incremental",
        started_at=now - timedelta(minutes=1),
    )
    db_session.add_all([older_job, newer_job])
    db_session.commit()

    response = admin_client.get("/api/v1/admin/scan-jobs?limit=1&offset=1")

    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 2
    assert payload["limit"] == 1
    assert payload["offset"] == 1
    assert len(payload["items"]) == 1
    assert payload["items"][0]["id"] == str(older_job.id)


def test_list_scan_jobs_rejects_limit_above_bound(admin_client) -> None:
    response = admin_client.get("/api/v1/admin/scan-jobs?limit=101")

    assert response.status_code == 422
    payload = response.json()
    assert payload["detail"][0]["loc"][-1] == "limit"


def test_get_scan_job_detail(admin_client, db_session: Session) -> None:
    job = ScanJob(status="running", mode="incremental")
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = admin_client.get(f"/api/v1/admin/scan-jobs/{job.id}")
    assert response.status_code == 200
    payload = response.json()
    assert payload["id"] == str(job.id)
    assert payload["status"] == "running"


def test_get_missing_scan_job_returns_404(admin_client) -> None:
    response = admin_client.get("/api/v1/admin/scan-jobs/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "scan_job_not_found",
            "message": "Scan job not found.",
            "details": {"job_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"},
        }
    }

def test_pause_running_scan_job_registers_pending_action(admin_client, db_session: Session) -> None:
    job = ScanJob(
        status="running",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = admin_client.post(f"/api/v1/admin/scan-jobs/{job.id}/pause")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "running"
    assert payload["requested_action"] == "pause"
    assert payload["requested_action_at"] is not None


def test_pause_stale_running_scan_job_acknowledges_immediately(admin_client, db_session: Session) -> None:
    job = ScanJob(
        status="running",
        mode="incremental",
        stats={"lastProgressAtTs": int((datetime.now(UTC) - timedelta(minutes=2)).timestamp())},
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = admin_client.post(f"/api/v1/admin/scan-jobs/{job.id}/pause")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "paused"
    assert payload["requested_action"] is None

    db_session.refresh(job)
    assert job.status == "paused"
    assert job.checkpoint_json is not None
    assert job.stats["forcedPauseAcknowledged"] == 1


def test_pause_running_scan_job_with_recent_heartbeat_stays_pending(
    admin_client,
    db_session: Session,
) -> None:
    job = ScanJob(
        status="running",
        mode="incremental",
        heartbeat_at=datetime.now(UTC) - timedelta(seconds=5),
        stats={"lastProgressAtTs": int((datetime.now(UTC) - timedelta(minutes=2)).timestamp())},
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = admin_client.post(f"/api/v1/admin/scan-jobs/{job.id}/pause")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "running"
    assert payload["requested_action"] == "pause"

    db_session.refresh(job)
    assert job.status == "running"
    assert job.control_request_json is not None


def test_cancel_stale_running_scan_job_acknowledges_immediately(
    admin_client,
    db_session: Session,
) -> None:
    job = ScanJob(
        status="running",
        mode="incremental",
        stats={"lastProgressAtTs": int((datetime.now(UTC) - timedelta(minutes=2)).timestamp())},
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = admin_client.post(f"/api/v1/admin/scan-jobs/{job.id}/cancel")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "cancelled"
    assert payload["requested_action"] is None

    db_session.refresh(job)
    assert job.status == "cancelled"
    assert job.stats["forcedCancelAcknowledged"] == 1


def test_get_scan_job_reconciles_stale_pending_pause_request(admin_client, db_session: Session) -> None:
    requested_at = datetime.now(UTC) - timedelta(minutes=2)
    job = ScanJob(
        status="running",
        mode="incremental",
        stats={"lastProgressAtTs": int((datetime.now(UTC) - timedelta(minutes=3)).timestamp())},
        checkpoint_json={
            "storage_root_index": 0,
            "processed_files": 5,
            "last_completed_relative_path": "alpha.fb2",
            "last_completed_archive_member_path": None,
            "root_started": True,
            "updated_at": requested_at.isoformat(),
        },
        control_request_json={
            "action": "pause",
            "requested_at": requested_at.isoformat(),
        },
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = admin_client.get(f"/api/v1/admin/scan-jobs/{job.id}")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "paused"
    assert payload["requested_action"] is None

    db_session.refresh(job)
    assert job.status == "paused"
    assert job.control_request_json is None
    assert job.stats["forcedPauseAcknowledged"] == 1

def test_cancel_queued_scan_job_finishes_immediately(admin_client, db_session: Session) -> None:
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

    response = admin_client.post(f"/api/v1/admin/scan-jobs/{job.id}/cancel")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "cancelled"
    assert payload["requested_action"] is None

    db_session.refresh(job)
    assert job.finished_at is not None
    assert job.stats["cancelAcknowledged"] == 1

def test_resume_paused_scan_job_requeues_same_job(admin_client, db_session: Session, monkeypatch) -> None:
    fake_queue = install_fake_scan_queue(monkeypatch)

    storage_root = StorageRoot(
        name="Resume Library",
        source_type="nas",
        root_path=r"\\nas\resume-books",
    )
    db_session.add(storage_root)
    db_session.flush()

    job = ScanJob(
        storage_root_id=storage_root.id,
        status="paused",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [str(storage_root.id)],
            "mode": "incremental",
            "max_files": 5,
        },
        checkpoint_json={
            "storage_root_index": 0,
            "processed_files": 2,
            "last_completed_relative_path": "alpha.fb2",
            "root_started": True,
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = admin_client.post(f"/api/v1/admin/scan-jobs/{job.id}/resume")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "queued"

    db_session.refresh(job)
    assert job.status == "queued"
    assert job.stats["resumeCount"] == 1
    queued_payload = scan_queue.dequeue_scan_job(block=False)
    assert queued_payload is not None
    assert queued_payload.job_id == job.id
    assert queued_payload.storage_root_ids == [storage_root.id]
    assert queued_payload.max_files == 5
    assert fake_queue._items == []

def test_delete_terminal_scan_job_archives_it_from_history(admin_client, db_session: Session) -> None:
    job = ScanJob(
        status="completed",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = admin_client.delete(f"/api/v1/admin/scan-jobs/{job.id}")

    assert response.status_code == 204
    db_session.refresh(job)
    assert job.archived_at is not None
    assert admin_client.get(f"/api/v1/admin/scan-jobs/{job.id}").status_code == 404
    listed = admin_client.get("/api/v1/admin/scan-jobs")
    assert listed.status_code == 200
    assert listed.json()["total"] == 0

def test_delete_active_scan_job_returns_conflict(admin_client, db_session: Session) -> None:
    job = ScanJob(
        status="running",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [],
            "mode": "incremental",
        },
    )
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    response = admin_client.delete(f"/api/v1/admin/scan-jobs/{job.id}")

    assert response.status_code == 409
    assert "completed, cancelled, or errored" in response.json()["detail"]


def test_bulk_archive_terminal_scan_jobs_respects_statuses_and_storage_root(
    admin_client,
    db_session: Session,
) -> None:
    target_root = StorageRoot(
        name="Cleanup Target Root",
        source_type="nas",
        root_path=r"\\nas\cleanup-target",
    )
    other_root = StorageRoot(
        name="Cleanup Other Root",
        source_type="nas",
        root_path=r"\\nas\cleanup-other",
    )
    db_session.add_all([target_root, other_root])
    db_session.flush()

    target_error_job = ScanJob(
        storage_root_id=target_root.id,
        status="error",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [str(target_root.id)],
            "mode": "incremental",
        },
    )
    target_completed_job = ScanJob(
        storage_root_id=target_root.id,
        status="completed",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [str(target_root.id)],
            "mode": "incremental",
        },
    )
    other_error_job = ScanJob(
        storage_root_id=other_root.id,
        status="error",
        mode="incremental",
        request_payload_json={
            "storage_root_ids": [str(other_root.id)],
            "mode": "incremental",
        },
    )
    db_session.add_all([target_error_job, target_completed_job, other_error_job])
    db_session.commit()

    response = admin_client.post(
        "/api/v1/admin/scan-jobs/archive-terminal",
        json={
            "statuses": ["error"],
            "storage_root_id": str(target_root.id),
        },
    )

    assert response.status_code == 200
    assert response.json() == {"archived_count": 1}

    db_session.refresh(target_error_job)
    db_session.refresh(target_completed_job)
    db_session.refresh(other_error_job)
    assert target_error_job.archived_at is not None
    assert target_completed_job.archived_at is None
    assert other_error_job.archived_at is None


def test_bulk_archive_terminal_scan_jobs_rejects_non_terminal_statuses(
    admin_client,
) -> None:
    response = admin_client.post(
        "/api/v1/admin/scan-jobs/archive-terminal",
        json={"statuses": ["running"]},
    )

    assert response.status_code == 409
    assert (
        "Bulk cleanup only supports completed, cancelled, or errored"
        in response.json()["detail"]
    )


def test_list_ingest_events_with_filters(admin_client, db_session: Session) -> None:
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

    response = admin_client.get(
        f"/api/v1/admin/ingest-events?content_file_id={content_file.id}&status=completed"
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["event_type"] == "extract_text"
    assert payload["items"][0]["payload_json"]["pages"] == 10


def test_list_ingest_events_applies_limit_and_offset_in_database_query(
    admin_client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Paginated Events Root",
        source_type="documents",
        root_path=r"D:\PaginatedDocs",
    )
    db_session.add(storage_root)
    db_session.flush()
    content_item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="document",
        title="Paginated Notes",
    )
    db_session.add(content_item)
    db_session.flush()
    content_file = ContentFile(
        content_item_id=content_item.id,
        storage_root_id=storage_root.id,
        relative_path="notes/paginated.pdf",
        file_name="paginated.pdf",
    )
    db_session.add(content_file)
    db_session.flush()

    now = datetime.now(UTC)
    older_event = IngestEvent(
        content_file_id=content_file.id,
        event_type="discover",
        status="completed",
        payload_json={"meta": {"source": "older"}},
        created_at=now - timedelta(minutes=2),
    )
    newer_event = IngestEvent(
        content_file_id=content_file.id,
        event_type="metadata_extract",
        status="completed",
        payload_json={"meta": {"source": "newer"}},
        created_at=now - timedelta(minutes=1),
    )
    db_session.add_all([older_event, newer_event])
    db_session.commit()

    response = admin_client.get("/api/v1/admin/ingest-events?limit=1&offset=1")

    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 2
    assert payload["limit"] == 1
    assert payload["offset"] == 1
    assert len(payload["items"]) == 1
    assert payload["items"][0]["id"] == str(older_event.id)
    assert payload["items"][0]["payload_json"]["meta"]["source"] == "older"


def test_list_ingest_events_rejects_limit_above_bound(admin_client) -> None:
    response = admin_client.get("/api/v1/admin/ingest-events?limit=101")

    assert response.status_code == 422
    payload = response.json()
    assert payload["detail"][0]["loc"][-1] == "limit"
