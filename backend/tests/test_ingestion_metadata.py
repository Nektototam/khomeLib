import io
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.models import ContentFile, ContentItem, IngestEvent, ScanJob, StorageRoot
from app.services.ingestion.extractors import (
    METADATA_SUMMARY_MAX_CHARS,
    SEARCHABLE_METADATA_TEXT_MAX_CHARS,
)
from tests.test_inpx import _inp_row, create_inpx

FB2_SAMPLE = """<?xml version='1.0' encoding='utf-8'?>
<FictionBook xmlns='http://www.gribuser.ru/xml/fictionbook/2.0'>
  <description>
    <title-info>
      <book-title>Пикник на обочине</book-title>
      <annotation><p>Философская научная фантастика.</p></annotation>
      <lang>ru</lang>
      <date>1972</date>
      <coverpage><image l:href='#cover.jpg' xmlns:l='http://www.w3.org/1999/xlink' /></coverpage>
    </title-info>
  </description>
</FictionBook>
"""

def _build_pdf_sample() -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=400, height=200)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    font_ref = writer._add_object(font)
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})}
    )
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 20 100 Td (Focus on what you can control.) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(stream)
    writer.add_metadata(
        {
            "/Title": "Stoicism Manual",
            "/Subject": "Practical notes",
            "/CreationDate": "D:20240101000000",
        }
    )
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


PDF_SAMPLE = _build_pdf_sample()


def create_epub(epub_path: Path) -> None:
    with ZipFile(epub_path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr(
            "META-INF/container.xml",
            """<?xml version='1.0'?>
            <container version='1.0' xmlns='urn:oasis:names:tc:opendocument:xmlns:container'>
              <rootfiles>
                <rootfile full-path='OEBPS/content.opf' media-type='application/oebps-package+xml'/>
              </rootfiles>
            </container>
            """,
        )
        archive.writestr(
            "OEBPS/content.opf",
            """<?xml version='1.0' encoding='utf-8'?>
            <package xmlns='http://www.idpf.org/2007/opf' version='3.0' unique-identifier='bookid'>
              <metadata xmlns:dc='http://purl.org/dc/elements/1.1/'>
                <dc:title>The Pragmatic Stoic</dc:title>
                <dc:language>en</dc:language>
                <dc:description>Stoic practices for everyday life.</dc:description>
                <dc:date>2021-09-10</dc:date>
              </metadata>
              <manifest>
                <item id='cover' href='cover.jpg' media-type='image/jpeg' properties='cover-image'/>
              </manifest>
            </package>
            """,
        )


def create_fb2_zip(zip_path: Path, member_path: str = "flibusta/roadside-picnic.fb2") -> None:
    with ZipFile(zip_path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr(member_path, FB2_SAMPLE)



def test_scan_runner_extracts_fb2_metadata(
  admin_client,
  db_session,
  tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "fb2-library"
    root_dir.mkdir()
    (root_dir / "roadside-picnic.fb2").write_text(FB2_SAMPLE, encoding="utf-8")
    storage_root = StorageRoot(name="FB2 Root", source_type="nas", root_path=str(root_dir))
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202

    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    assert item.title == "Пикник на обочине"
    assert item.language == "ru"
    assert item.publication_year == 1972
    assert item.summary == "Философская научная фантастика."
    assert item.has_cover is True
    assert item.metadata_quality == "normalized"

    content_file = db_session.query(ContentFile).one()
    assert content_file.raw_metadata_json["metadataExtracted"] is True
    assert content_file.raw_metadata_json["sourceFormat"] == "fb2"



def test_scan_runner_extracts_epub_metadata(
  admin_client,
  db_session,
  tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "epub-library"
    root_dir.mkdir()
    create_epub(root_dir / "pragmatic-stoic.epub")
    storage_root = StorageRoot(name="EPUB Root", source_type="nas", root_path=str(root_dir))
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202

    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    assert item.title == "The Pragmatic Stoic"
    assert item.language == "en"
    assert item.publication_year == 2021
    assert item.summary == "Stoic practices for everyday life."
    assert item.has_cover is True



def test_scan_runner_extracts_pdf_metadata_and_logs_metadata_event(
    admin_client,
    db_session,
    tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "pdf-library"
    root_dir.mkdir()
    (root_dir / "stoicism-manual.pdf").write_bytes(PDF_SAMPLE)
    storage_root = StorageRoot(name="PDF Root", source_type="documents", root_path=str(root_dir))
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202

    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    assert item.title == "Stoicism Manual"
    assert item.summary == "Practical notes"
    assert item.publication_year == 2024
    assert item.content_type == "document"

    job = db_session.query(ScanJob).one()
    assert job.stats["metadataExtracted"] == 1

    metadata_event = (
        db_session.query(IngestEvent)
      .filter(IngestEvent.event_type == "ingest_file")
        .one()
    )
    assert metadata_event.status == "completed"
    assert metadata_event.payload_json["metadata"]["title"] == "Stoicism Manual"
    assert metadata_event.payload_json["metadata"]["extracted"] is True


def test_scan_runner_extracts_fb2_metadata_from_zip_archive(
  admin_client,
  db_session,
  tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "zip-library"
    root_dir.mkdir()
    create_fb2_zip(root_dir / "f.fb2-001-042.zip")
    storage_root = StorageRoot(name="Flibusta ZIP Root", source_type="nas", root_path=str(root_dir))
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202

    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    assert item.title == "Пикник на обочине"
    assert item.language == "ru"
    assert item.publication_year == 1972

    content_file = db_session.query(ContentFile).one()
    assert content_file.relative_path == "f.fb2-001-042.zip::flibusta/roadside-picnic.fb2"
    assert content_file.archive_relative_path == "f.fb2-001-042.zip"
    assert content_file.archive_member_path == "flibusta/roadside-picnic.fb2"
    assert content_file.file_name == "roadside-picnic.fb2"
    assert content_file.media_format == "fb2"
    assert content_file.is_available is False
    assert content_file.raw_metadata_json["archiveBacked"] is True
    assert content_file.raw_metadata_json["archivePath"] == "f.fb2-001-042.zip"
    assert content_file.raw_metadata_json["archiveMemberPath"] == "flibusta/roadside-picnic.fb2"


def test_scan_runner_truncates_oversized_fb2_annotation_metadata(
  admin_client,
  db_session,
  tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
    repeated_paragraph = " ".join(["Очень длинная аннотация"] * 400)
    huge_annotation = "".join(
        f"<p>{repeated_paragraph}</p>" for _ in range(6)
    )
    fb2_payload = f"""<?xml version='1.0' encoding='utf-8'?>
<FictionBook xmlns='http://www.gribuser.ru/xml/fictionbook/2.0'>
  <description>
    <title-info>
      <book-title>Очень длинная книга</book-title>
      <annotation>{huge_annotation}</annotation>
      <lang>ru</lang>
    </title-info>
  </description>
</FictionBook>
"""
    root_dir = tmp_path / "huge-fb2-library"
    root_dir.mkdir()
    (root_dir / "huge-summary.fb2").write_text(fb2_payload, encoding="utf-8")
    storage_root = StorageRoot(name="Huge FB2 Root", source_type="nas", root_path=str(root_dir))
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)]},
    )
    assert response.status_code == 202

    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    assert item.title == "Очень длинная книга"
    assert item.summary is not None
    assert len(item.summary) <= METADATA_SUMMARY_MAX_CHARS
    assert item.summary.endswith("…")
    assert item.searchable_metadata_text is not None
    assert (
        len(item.searchable_metadata_text)
        <= SEARCHABLE_METADATA_TEXT_MAX_CHARS
    )
    assert "Очень длинная книга" in item.searchable_metadata_text


def test_scan_runner_handles_empty_fb2_sequence_name(
  admin_client,
  db_session,
  tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
    fb2_payload = """<?xml version='1.0' encoding='utf-8'?>
<FictionBook xmlns='http://www.gribuser.ru/xml/fictionbook/2.0'>
  <description>
    <title-info>
      <book-title>Пустая серия</book-title>
      <annotation><p>Проверка на пустое имя серии.</p></annotation>
      <sequence name='' number='1'/>
      <lang>ru</lang>
    </title-info>
  </description>
</FictionBook>
"""
    root_dir = tmp_path / "empty-sequence-library"
    root_dir.mkdir()
    (root_dir / "empty-sequence.fb2").write_text(fb2_payload, encoding="utf-8")
    storage_root = StorageRoot(
        name="Empty Sequence Root",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post(
        "/api/v1/admin/scan",
        json={"storage_root_ids": [str(storage_root.id)]},
    )
    assert response.status_code == 202

    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    assert item.title == "Пустая серия"
    assert item.summary == "Проверка на пустое имя серии."
    assert item.searchable_metadata_text is not None
    assert "Пустая серия" in item.searchable_metadata_text


def test_scan_uses_inpx_metadata_without_requiring_fb2_title(
    admin_client,
    db_session,
    tmp_path,
    fake_scan_queue,
    process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "flibusta-inpx"
    root_dir.mkdir()
    create_fb2_zip(root_dir / "f.fb2-000.zip", member_path="42.fb2")
    create_inpx(
        root_dir / "flibusta.inpx",
        rows=[
            _inp_row(
                "Стругацкий,Аркадий,Натанович:Стругацкий,Борис,Натанович:",
                "sf",
                "Пикник из INPX",
                "Миры Стругацких",
                "3",
                "42",
                "2048",
                "42",
                "0",
                "fb2",
                "1972-05-01",
                "ru",
                "0",
                "зона,сталкер",
            )
        ],
    )
    storage_root = StorageRoot(
        name="Flibusta INPX Root",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202
    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    assert item.title == "Пикник из INPX"
    assert item.language == "ru"
    assert item.publication_year == 1972
    assert item.searchable_metadata_text is not None
    assert "Аркадий Натанович Стругацкий" in item.searchable_metadata_text
    assert "Миры Стругацких" in item.searchable_metadata_text

    content_file = db_session.query(ContentFile).one()
    assert content_file.raw_metadata_json["catalogSource"] == "inpx"
    assert content_file.raw_metadata_json["inpxFileId"] == "42"
    assert content_file.raw_metadata_json["seriesName"] == "Миры Стругацких"
    assert "Научная фантастика" in content_file.raw_metadata_json["genres"]


def test_scan_without_inpx_still_reads_fb2_inside_zip(
    admin_client,
    db_session,
    tmp_path,
    fake_scan_queue,
    process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "documents-no-inpx"
    root_dir.mkdir()
    create_fb2_zip(root_dir / "notes.zip", member_path="notes/local.fb2")
    storage_root = StorageRoot(
        name="Documents ZIP Root",
        source_type="documents",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202
    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    assert item.title == "Пикник на обочине"
    content_file = db_session.query(ContentFile).one()
    assert content_file.raw_metadata_json.get("catalogSource") != "inpx"
    assert content_file.raw_metadata_json["sourceFormat"] == "fb2"


def test_scan_falls_back_to_fb2_when_inpx_has_no_matching_file(
    admin_client,
    db_session,
    tmp_path,
    fake_scan_queue,
    process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "partial-inpx"
    root_dir.mkdir()
    create_fb2_zip(root_dir / "f.fb2-000.zip", member_path="unmatched.fb2")
    create_inpx(
        root_dir / "flibusta.inpx",
        rows=[
            _inp_row(
                "Другой,Автор:",
                "sf",
                "Другая книга",
                "",
                "",
                "999",
                "10",
                "999",
                "0",
                "fb2",
                "2001-01-01",
                "ru",
                "0",
                "",
            )
        ],
    )
    storage_root = StorageRoot(
        name="Partial INPX Root",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202
    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    assert item.title == "Пикник на обочине"
    content_file = db_session.query(ContentFile).one()
    assert content_file.raw_metadata_json.get("catalogSource") != "inpx"
    assert content_file.raw_metadata_json["sourceFormat"] == "fb2"
