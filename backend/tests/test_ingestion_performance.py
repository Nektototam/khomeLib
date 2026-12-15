from __future__ import annotations

import zipfile as _std_zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.models import ContentFile, ContentItem, ContentText, IngestEvent, ScanJob, StorageRoot
from app.schemas.admin import ScanRequest
from app.services.ingestion._models import DiscoveredFile
from app.services.ingestion.extractors import (
    extract_metadata,
    extract_metadata_and_text,
    extract_text,
)
from app.services.ingestion.scan import run_basic_scan
from app.services.ingestion.upsert import reconcile_storage_root_missing_files
from tests.test_ingestion_metadata import PDF_SAMPLE, create_epub
from tests.test_inpx import _inp_row, create_inpx

FB2_TEMPLATE = (
    "<?xml version='1.0' encoding='utf-8'?>"
    "<FictionBook xmlns='http://www.gribuser.ru/xml/fictionbook/2.0'>"
    "<description><title-info>"
    "<book-title>Book {idx}</book-title>"
    "<annotation><p>Annotation {idx}</p></annotation>"
    "<lang>ru</lang><date>2020</date>"
    "</title-info></description>"
    "<body><section><p>Body paragraph {idx}</p></section></body>"
    "</FictionBook>"
)


def _attach_sql_counter(db_session: Session) -> list[int]:
    counts = [0]
    engine = db_session.get_bind()

    def _count(*_args, **_kwargs) -> None:
        counts[0] += 1

    event.listen(engine, "before_cursor_execute", _count)
    return counts


def test_full_scan_batches_sql_and_opens_zip_once_without_inpx(
    db_session: Session,
    tmp_path: Path,
    monkeypatch,
) -> None:
    root_dir = tmp_path / "zip-batch-fb2"
    root_dir.mkdir()
    archive_path = root_dir / "books.zip"
    with ZipFile(archive_path, "w", compression=ZIP_DEFLATED) as archive:
        for idx in range(50):
            archive.writestr(f"book_{idx:03d}.fb2", FB2_TEMPLATE.format(idx=idx))

    storage_root = StorageRoot(name="Batch FB2", source_type="nas", root_path=str(root_dir))
    scan_job = ScanJob(job_type="scan", status="queued", mode="full")
    db_session.add_all([storage_root, scan_job])
    db_session.commit()

    real_zip = _std_zipfile.ZipFile
    zip_opens = 0

    def counting_zip(*args, **kwargs):
        nonlocal zip_opens
        zip_opens += 1
        return real_zip(*args, **kwargs)

    monkeypatch.setattr(_std_zipfile, "ZipFile", counting_zip)

    sql_counts = _attach_sql_counter(db_session)
    finished = run_basic_scan(
        db_session,
        scan_job,
        [storage_root],
        payload=ScanRequest(storage_root_ids=[storage_root.id], mode="full"),
    )

    assert finished.status == "completed"
    assert finished.stats["contentFilesCreated"] == 50
    assert finished.stats["contentItemsCreated"] == 50
    assert finished.stats["textsExtracted"] == 50
    assert db_session.query(ContentItem).count() == 50
    assert db_session.query(ContentFile).count() == 50
    assert db_session.query(ContentText).count() == 50
    assert db_session.query(IngestEvent).count() == 50
    assert zip_opens == 1
    assert sql_counts[0] < 40


def test_full_scan_batches_sql_with_inpx_catalog(
    db_session: Session,
    tmp_path: Path,
) -> None:
    root_dir = tmp_path / "zip-batch-inpx"
    root_dir.mkdir()
    rows = [
        _inp_row(
            "Author,Test:",
            "sf",
            f"INPX Book {idx}",
            "Series",
            str(idx + 1),
            str(idx),
            "1024",
            str(idx),
            "0",
            "fb2",
            "2021-01-01",
            "ru",
            "0",
            "tag",
        )
        for idx in range(50)
    ]
    create_inpx(root_dir / "catalog.inpx", rows=rows)
    with ZipFile(root_dir / "f.fb2-000.zip", "w", compression=ZIP_DEFLATED) as archive:
        for idx in range(50):
            archive.writestr(f"{idx}.fb2", FB2_TEMPLATE.format(idx=idx))

    storage_root = StorageRoot(name="Batch INPX", source_type="nas", root_path=str(root_dir))
    scan_job = ScanJob(job_type="scan", status="queued", mode="full")
    db_session.add_all([storage_root, scan_job])
    db_session.commit()

    sql_counts = _attach_sql_counter(db_session)
    finished = run_basic_scan(
        db_session,
        scan_job,
        [storage_root],
        payload=ScanRequest(storage_root_ids=[storage_root.id], mode="full"),
    )

    assert finished.status == "completed"
    assert finished.stats["contentFilesCreated"] == 50
    assert finished.stats["inpxMetadataHits"] == 50
    assert sql_counts[0] < 40


def test_reconcile_missing_files_uses_bulk_sql_and_preserves_multifile_items(
    db_session: Session,
    tmp_path: Path,
) -> None:
    storage_root = StorageRoot(name="Reconcile Root", source_type="local", root_path=str(tmp_path))
    db_session.add(storage_root)
    db_session.flush()

    now = datetime.now(UTC)
    old_seen = now - timedelta(hours=2)
    cutoff = now - timedelta(minutes=5)

    item_gone = ContentItem(storage_root_id=storage_root.id, content_type="book", title="Gone")
    item_kept = ContentItem(storage_root_id=storage_root.id, content_type="book", title="Kept")
    db_session.add_all([item_gone, item_kept])
    db_session.flush()

    file_gone = ContentFile(
        content_item_id=item_gone.id,
        storage_root_id=storage_root.id,
        relative_path="gone.fb2",
        file_name="gone.fb2",
        is_available=True,
        last_seen_at=old_seen,
    )
    file_kept_stale = ContentFile(
        content_item_id=item_kept.id,
        storage_root_id=storage_root.id,
        relative_path="kept-old.fb2",
        file_name="kept-old.fb2",
        is_available=True,
        last_seen_at=old_seen,
    )
    file_kept_fresh = ContentFile(
        content_item_id=item_kept.id,
        storage_root_id=storage_root.id,
        relative_path="kept-new.epub",
        file_name="kept-new.epub",
        is_available=True,
        last_seen_at=now,
    )
    db_session.add_all([file_gone, file_kept_stale, file_kept_fresh])
    db_session.commit()

    stats: dict[str, int] = {}
    sql_counts = _attach_sql_counter(db_session)
    reconcile_storage_root_missing_files(
        db_session,
        storage_root=storage_root,
        seen_cutoff=cutoff,
        stats=stats,
    )

    assert sql_counts[0] <= 5
    assert stats["contentFilesMarkedMissing"] == 2
    assert stats["contentItemsMarkedDeleted"] == 1

    db_session.refresh(item_gone)
    db_session.refresh(item_kept)
    db_session.refresh(file_gone)
    db_session.refresh(file_kept_stale)
    db_session.refresh(file_kept_fresh)

    assert file_gone.is_available is False
    assert file_kept_stale.is_available is False
    assert file_kept_fresh.is_available is True
    assert item_gone.is_deleted is True
    assert item_kept.is_deleted is False


def test_single_pass_extractors_for_epub_pdf_and_txt(
    tmp_path: Path,
    monkeypatch,
) -> None:
    storage_root = StorageRoot(name="Single Pass", source_type="documents", root_path=str(tmp_path))

    epub_path = tmp_path / "book.epub"
    create_epub(epub_path)
    with ZipFile(epub_path, "a", compression=ZIP_DEFLATED) as archive:
        archive.writestr("OEBPS/ch1.xhtml", "<html><body><p>Hello EPUB</p></body></html>")

    real_zip = _std_zipfile.ZipFile
    epub_opens = 0

    def counting_zip(*args, **kwargs):
        nonlocal epub_opens
        epub_opens += 1
        return real_zip(*args, **kwargs)

    monkeypatch.setattr(_std_zipfile, "ZipFile", counting_zip)
    epub_discovered = DiscoveredFile(
        source_path=epub_path,
        relative_path="book.epub",
        file_name="book.epub",
        suffix=".epub",
        stem="book",
    )
    epub_meta, epub_text = extract_metadata_and_text(epub_discovered, storage_root)
    assert epub_opens == 1
    assert epub_meta.title == "The Pragmatic Stoic"
    assert epub_text.full_text == "Hello EPUB"

    pdf_path = tmp_path / "manual.pdf"
    pdf_path.write_bytes(PDF_SAMPLE + b"\n(Long enough extracted paragraph)\n")
    pdf_discovered = DiscoveredFile(
        source_path=pdf_path,
        relative_path="manual.pdf",
        file_name="manual.pdf",
        suffix=".pdf",
        stem="manual",
    )
    assert extract_metadata_and_text(pdf_discovered, storage_root) == (
        extract_metadata(pdf_discovered, storage_root),
        extract_text(pdf_discovered, storage_root),
    )

    txt_path = tmp_path / "notes.txt"
    txt_path.write_text("First Heading\nBody line here.\n", encoding="utf-8")
    txt_discovered = DiscoveredFile(
        source_path=txt_path,
        relative_path="notes.txt",
        file_name="notes.txt",
        suffix=".txt",
        stem="notes",
    )
    assert extract_metadata_and_text(txt_discovered, storage_root) == (
        extract_metadata(txt_discovered, storage_root),
        extract_text(txt_discovered, storage_root),
    )
