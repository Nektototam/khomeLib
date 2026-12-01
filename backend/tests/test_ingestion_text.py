from zipfile import ZIP_DEFLATED, ZipFile

from app.models import ContentItem, ContentText, IngestEvent, StorageRoot

FB2_TEXT_SAMPLE = """<?xml version='1.0' encoding='utf-8'?>
<FictionBook xmlns='http://www.gribuser.ru/xml/fictionbook/2.0'>
  <description>
    <title-info>
      <book-title>Roadside Picnic</book-title>
      <lang>en</lang>
    </title-info>
  </description>
  <body>
    <section>
      <title><p>Chapter 1</p></title>
      <p>The road to the zone was quiet.</p>
      <p>Nothing good ever came from the artifacts.</p>
    </section>
    <section>
      <title><p>Chapter 2</p></title>
      <p>Red walked ahead and checked the markers.</p>
    </section>
  </body>
</FictionBook>
"""

FB2_MISDECLARED_CP1251_SAMPLE = """<?xml version='1.0' encoding='utf-8'?>
<FictionBook xmlns='http://www.gribuser.ru/xml/fictionbook/2.0'>
  <description>
    <title-info>
      <book-title>Пикник на обочине</book-title>
      <lang>ru</lang>
    </title-info>
  </description>
  <body>
    <section>
      <title><p>Глава 1</p></title>
      <p>В Зоне было тихо.</p>
    </section>
  </body>
</FictionBook>
"""


EPUB_HTML = (
  "<html xmlns='http://www.w3.org/1999/xhtml'><body><h1>Intro</h1>"
  "<p>Stoic practice starts with attention.</p><p>Then comes discipline.</p>"
  "</body></html>"
)


def create_text_epub(epub_path) -> None:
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
            <package xmlns='http://www.idpf.org/2007/opf' version='3.0'>
              <metadata xmlns:dc='http://purl.org/dc/elements/1.1/'>
                <dc:title>Stoic Primer</dc:title>
                <dc:language>en</dc:language>
              </metadata>
            </package>
            """,
        )
        archive.writestr("OEBPS/chapter1.xhtml", EPUB_HTML)


def create_fb2_zip(zip_path, member_path: str = "flibusta/roadside-picnic.fb2") -> None:
    with ZipFile(zip_path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr(member_path, FB2_TEXT_SAMPLE)


def test_scan_runner_extracts_fb2_text_metadata(
  admin_client,
  db_session,
  tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "fb2-texts"
    root_dir.mkdir()
    (root_dir / "roadside-picnic.fb2").write_text(FB2_TEXT_SAMPLE, encoding="utf-8")
    storage_root = StorageRoot(name="FB2 Text Root", source_type="nas", root_path=str(root_dir))
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202

    process_single_queued_scan()

    content_text = db_session.query(ContentText).one()
    assert content_text.full_text is None
    assert content_text.char_count > 20
    assert content_text.extraction_method == "fb2-body"

    item = db_session.query(ContentItem).one()
    assert item.has_text is True
    assert item.ingest_status == "indexed"

    text_event = (
        db_session.query(IngestEvent)
      .filter(IngestEvent.event_type == "ingest_file")
        .one()
    )
    assert text_event.status == "completed"
    assert text_event.payload_json["text"]["char_count"] == content_text.char_count
    assert text_event.payload_json["text"]["extracted"] is True


def test_content_item_text_status_uses_runtime_reader_readiness(
  admin_client,
  db_session,
  tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "txt-texts"
    root_dir.mkdir()
    (root_dir / "notes.txt").write_text(
        "Stoicism Notes\nFocus on what you can control.\nPractice daily.",
        encoding="utf-8",
    )
    storage_root = StorageRoot(name="TXT Root", source_type="documents", root_path=str(root_dir))
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202

    process_single_queued_scan()

    item = db_session.query(ContentItem).one()
    status_response = admin_client.get(f"/api/v1/content-items/{item.id}/text-status")
    assert status_response.status_code == 200
    payload = status_response.json()
    assert payload["has_text"] is True
    assert payload["reader_status"] == "ready"
    assert payload["char_count"] > 0
    assert payload["extraction_method"] == "txt-plain"
    assert payload["text_storage_strategy"] == "metadata-plus-runtime"


def test_scan_runner_extracts_epub_text_metadata(
  admin_client,
  db_session,
  tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "epub-texts"
    root_dir.mkdir()
    create_text_epub(root_dir / "stoic-primer.epub")
    storage_root = StorageRoot(name="EPUB Text Root", source_type="nas", root_path=str(root_dir))
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202

    process_single_queued_scan()

    content_text = db_session.query(ContentText).one()
    assert content_text.full_text is None
    assert content_text.char_count > 20
    assert content_text.extraction_method == "epub-html"


def test_scan_runner_extracts_fb2_text_from_zip_archive(
    admin_client,
    db_session,
    tmp_path,
    fake_scan_queue,
    process_single_queued_scan,
) -> None:
    root_dir = tmp_path / "zip-texts"
    root_dir.mkdir()
    create_fb2_zip(root_dir / "f.fb2-777.zip")
    storage_root = StorageRoot(name="ZIP Text Root", source_type="nas", root_path=str(root_dir))
    db_session.add(storage_root)
    db_session.commit()
    db_session.refresh(storage_root)

    response = admin_client.post("/api/v1/admin/scan", json={"storage_root_ids": [str(storage_root.id)]})
    assert response.status_code == 202

    process_single_queued_scan()

    content_text = db_session.query(ContentText).one()
    assert content_text.full_text is None
    assert content_text.char_count > 20
    assert content_text.extraction_method == "fb2-body"

    item = db_session.query(ContentItem).one()
    assert item.has_text is True
    assert item.ingest_status == "indexed"


def test_scan_runner_extracts_fb2_text_when_xml_encoding_is_misdeclared(
  admin_client,
  db_session,
  tmp_path,
  fake_scan_queue,
  process_single_queued_scan,
) -> None:
  root_dir = tmp_path / "fb2-cp1251"
  root_dir.mkdir()
  (root_dir / "piknik-na-obochine.fb2").write_bytes(
    FB2_MISDECLARED_CP1251_SAMPLE.encode("cp1251")
  )
  storage_root = StorageRoot(
    name="FB2 CP1251 Root",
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
  assert item.title == "Пикник на обочине"
  assert item.language == "ru"
  assert item.has_text is True

  content_text = db_session.query(ContentText).one()
  assert content_text.char_count > 10
  assert content_text.extraction_method == "fb2-body"
