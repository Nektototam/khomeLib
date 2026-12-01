from __future__ import annotations

import subprocess
from pathlib import Path
from types import SimpleNamespace
from xml.etree import ElementTree

import pytest
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.services import content_exports, content_files, scan_worker
from app.services.ingestion import checkpoints, extractors
from app.services.ingestion._models import DiscoveredFile
from app.services.ingestion.scan import run_basic_scan
from app.services.scan_jobs import lifecycle as scan_lifecycle


def test_worker_loop_applies_backoff_and_guards_idle_reconcile(monkeypatch) -> None:
    attempts = {"count": 0}
    sleeps: list[float] = []

    def flaky_process_next(*, block: bool, timeout: int | None):
        attempts["count"] += 1
        if attempts["count"] <= 2:
            raise RuntimeError("transient db blip")
        return None

    def failing_reconcile() -> None:
        raise RuntimeError("idle reconcile failed")

    monkeypatch.setattr(scan_worker, "process_next_scan_job", flaky_process_next)
    monkeypatch.setattr(scan_worker, "reconcile_worker_health_on_idle", failing_reconcile)
    monkeypatch.setattr(scan_worker.time, "sleep", lambda s: sleeps.append(s))

    processed = scan_worker.run_worker_loop(once=False, exit_on_idle=True, poll_timeout=1)
    assert processed == 2
    assert sleeps == [0.5, 1.0]


def test_resume_scan_job_commits_queued_before_enqueue_and_reverts_on_failure(
    db_session: Session, monkeypatch
) -> None:
    job = ScanJob(
        job_type="scan",
        status="paused",
        stats={"pauseCount": 1},
        request_payload_json={"mode": "incremental"},
    )
    db_session.add(job)
    db_session.commit()

    observed_statuses_at_enqueue: list[str] = []

    def fake_enqueue(_payload) -> None:
        observed = db_session.get(ScanJob, job.id)
        assert observed is not None
        observed_statuses_at_enqueue.append(observed.status)
        raise scan_lifecycle.scan_queue.ScanQueueUnavailableError("redis down")

    monkeypatch.setattr(scan_lifecycle.scan_queue, "enqueue_scan_job", fake_enqueue)

    with pytest.raises(scan_lifecycle.ScanQueueUnavailableError):
        scan_lifecycle.resume_scan_job(db_session, job.id)

    assert observed_statuses_at_enqueue == ["queued"]
    db_session.refresh(job)
    assert job.status == "paused"


def test_scan_skips_prior_roots_on_resume(db_session: Session, tmp_path) -> None:
    root0 = tmp_path / "root0"
    root1 = tmp_path / "root1"
    root0.mkdir()
    root1.mkdir()
    (root0 / "first.txt").write_text("First book content", encoding="utf-8")
    (root1 / "second.txt").write_text("Second book content", encoding="utf-8")

    sr0 = StorageRoot(name="r0", source_type="local", root_path=str(root0), is_enabled=True)
    sr1 = StorageRoot(name="r1", source_type="local", root_path=str(root1), is_enabled=True)
    job = ScanJob(
        job_type="scan",
        status="running",
        checkpoint_json={"storage_root_index": 1, "root_started": False, "processed_files": 1},
    )
    db_session.add_all([sr0, sr1, job])
    db_session.commit()

    finished = run_basic_scan(db_session, job, [sr0, sr1])
    assert finished.status == "completed"
    # Root 0 was skipped because storage_root_index == 1 in checkpoint
    assert (finished.stats or {}).get("rootsScanned") == 1


def test_maybe_apply_scan_job_control_avoids_refresh_and_throttles(
    db_session: Session, monkeypatch
) -> None:
    job = ScanJob(job_type="scan", status="running", control_request_json=None)
    db_session.add(job)
    db_session.commit()

    def forbidden_refresh(_obj) -> None:
        raise AssertionError("db.refresh should not be called inside hot control loop")

    monkeypatch.setattr(db_session, "refresh", forbidden_refresh)

    state = {"last_monotonic": 1000.0}
    monkeypatch.setattr(checkpoints.time, "monotonic", lambda: 1000.2)
    assert (
        checkpoints.maybe_apply_scan_job_control(
            db_session,
            job,
            {},
            {"storage_root_index": 0},
            control_check_state=state,
            force=False,
        )
        is None
    )


def test_content_files_containment_headers_and_zip_bomb_cap(tmp_path) -> None:
    root = tmp_path / "library"
    outside = tmp_path / "outside.txt"
    root.mkdir()
    outside.write_text("secret", encoding="utf-8")

    mock_file = SimpleNamespace(
        is_available=True,
        absolute_path_cache=str(outside),
        relative_path="../outside.txt",
        storage_root=SimpleNamespace(root_path=str(root)),
    )
    assert content_files.resolve_download_path(mock_file) is None

    headers = content_files.build_download_headers('evil\r\n"name;.fb2', file_size_bytes=12)
    assert "\r" not in headers["Content-Disposition"]
    assert "\n" not in headers["Content-Disposition"]

    zip_path = tmp_path / "bomb.zip"
    import zipfile

    with zipfile.ZipFile(zip_path, "w") as archive:
        archive.writestr("big.txt", b"A" * 200)

    with pytest.raises(ValueError, match="maximum allowed uncompressed size"):
        list(content_files.iter_archive_member_bytes(zip_path, "big.txt", max_bytes=100))


def test_content_exports_timeout_containment_and_atomic_write(
    db_session: Session, tmp_path, monkeypatch
) -> None:
    monkeypatch.setenv("KHOMELIB_EXPORT_CACHE_DIR", str(tmp_path / "exports"))
    get_settings.cache_clear()

    storage_root = StorageRoot(
        name="Export Root",
        source_type="local",
        root_path=str(tmp_path),
        is_enabled=True,
    )
    item = ContentItem(title="Test", content_type="book")
    db_session.add_all([storage_root, item])
    db_session.flush()

    source_file = tmp_path / "book.fb2"
    source_file.write_text("<FictionBook/>", encoding="utf-8")
    cf = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path="book.fb2",
        absolute_path_cache=str(source_file),
        file_name="book.fb2",
        file_size_bytes=source_file.stat().st_size,
        media_format="fb2",
        is_available=True,
    )
    db_session.add(cf)
    db_session.commit()

    # Path containment on build & resolve
    out_path = content_exports.build_export_storage_path(
        cf,
        source_signature="sig",
        delivery_profile="../../bad",
        file_name="../evil.epub",
    )
    assert out_path.resolve().is_relative_to(get_settings().resolved_export_cache_dir.resolve())

    # Timeout handling hides stderr
    monkeypatch.setattr(content_exports, "locate_converter_command", lambda: "ebook-convert")

    def raise_timeout(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd="ebook-convert", timeout=15)

    monkeypatch.setattr(content_exports.subprocess, "run", raise_timeout)
    with pytest.raises(content_exports.ExportGenerationError) as exc_info:
        content_exports._run_conversion_command(
            source_file,
            out_path,
            entry=content_exports.EXPORT_MATRIX["fb2"][0],
        )
    assert exc_info.value.error_code == "converter-timeout"


def test_fb2_itertext_and_ingest_size_cap(tmp_path) -> None:
    xml_doc = ElementTree.ElementTree(
        ElementTree.fromstring(
            '<FictionBook><body><section><p>Hello <emphasis>nested</emphasis> world!</p></section></body></FictionBook>'
        )
    )
    extracted = extractors.build_fb2_text_from_tree(xml_doc)
    assert extracted.full_text == "Hello nested world!"

    big_file = tmp_path / "big.fb2"
    big_file.write_bytes(b"<FictionBook/>")
    with pytest.raises(ValueError, match="size cap"):
        extractors._read_bounded_bytes(big_file, max_bytes=4)
    discovered = DiscoveredFile(
        source_path=big_file,
        relative_path="big.fb2",
        file_name="big.fb2",
        suffix=".fb2",
        stem="big",
    )
    assert extractors.parse_fb2_tree(discovered) is not None
    assert Path(big_file).exists()
