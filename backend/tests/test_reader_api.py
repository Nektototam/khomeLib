from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.storage_root import StorageRoot
from app.models.user_content_artifact import UserContentArtifact

PASSWORD = "password123"
DEFAULT_READER_ROOT_PATH = r"\\nas\reader"

FB2_MISDECLARED_CP1251_SAMPLE = """<?xml version=\"1.0\" encoding=\"utf-8\"?>
<FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\">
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


def _register_reader_user(client) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "reader", "password": PASSWORD},
    )
    assert response.status_code == 201


def _create_storage_root(
    db_session: Session,
    *,
    name: str,
    source_type: str,
    root_path: str,
) -> StorageRoot:
    storage_root = StorageRoot(
        name=name,
        source_type=source_type,
        root_path=root_path,
    )
    db_session.add(storage_root)
    db_session.flush()
    return storage_root


def _create_content_item(
    db_session: Session,
    *,
    storage_root: StorageRoot,
    content_type: str,
    title: str,
    has_text: bool,
    ingest_status: str,
) -> ContentItem:
    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type=content_type,
        title=title,
        has_text=has_text,
        ingest_status=ingest_status,
    )
    db_session.add(item)
    db_session.flush()
    return item


def _create_primary_file(
    db_session: Session,
    *,
    item: ContentItem,
    storage_root: StorageRoot,
    relative_path: str,
    file_name: str,
    media_format: str,
    mime_type: str,
    extract_status: str,
    absolute_path_cache: str | None = None,
    extension: str | None = None,
) -> ContentFile:
    content_file = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path=relative_path,
        absolute_path_cache=absolute_path_cache,
        file_name=file_name,
        extension=extension,
        media_format=media_format,
        mime_type=mime_type,
        is_primary=True,
        is_available=True,
        extract_status=extract_status,
    )
    db_session.add(content_file)
    db_session.flush()
    return content_file


def _add_content_text(
    db_session: Session,
    *,
    item: ContentItem,
    content_file: ContentFile,
    extraction_method: str,
    language: str,
    char_count: int,
    token_estimate: int,
    full_text: str | None,
) -> None:
    db_session.add(
        ContentText(
            content_item_id=item.id,
            source_file_id=content_file.id,
            extraction_method=extraction_method,
            language=language,
            full_text=full_text,
            char_count=char_count,
            token_estimate=token_estimate,
        )
    )


def test_reader_descriptor_ready_for_fb2_returns_rich_html_content(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    _register_reader_user(client)
    storage_root = _create_storage_root(
        db_session,
        name="Reader Root",
        source_type="nas",
        root_path=str(tmp_path),
    )

    fb2_path = tmp_path / "roadside-picnic.fb2"
    fb2_path.write_text(
        """<?xml version=\"1.0\" encoding=\"utf-8\"?>
<FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\">
    <description>
        <title-info>
            <book-title>Roadside Picnic</book-title>
            <lang>en</lang>
        </title-info>
    </description>
    <body>
        <section>
            <title><p>Chapter 1</p></title>
            <p>The road to the zone was <emphasis>quiet</emphasis>.</p>
            <p>Red knew better than to trust the silence.</p>
            <section>
                <title><p>Subsection</p></title>
                <p>The stalkers knew the route by heart.</p>
            </section>
        </section>
    </body>
</FictionBook>
""",
        encoding="utf-8",
    )

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="book",
        title="Roadside Picnic",
        has_text=True,
        ingest_status="indexed",
    )

    content_file = _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="roadside-picnic.fb2",
        absolute_path_cache=str(fb2_path),
        file_name="roadside-picnic.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        extract_status="indexed",
    )

    _add_content_text(
        db_session,
        item=item,
        content_file=content_file,
        extraction_method="fb2-body",
        language="en",
        full_text=(
            "The road to the zone was quiet.\n\n"
            "Red knew better than to trust the silence."
        ),
        char_count=75,
        token_estimate=16,
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "fb2-html"
    assert payload["reader_status"] == "ready"
    assert payload["content"]["mime_type"] == "text/plain"
    assert payload["content"]["html"] is None
    assert "The road to the zone was quiet." in payload["content"]["text"]
    assert "Red knew better than to trust the silence." in payload["content"]["text"]
    assert payload["personal_copy"]["storage_scope"] == "user-library"
    assert payload["chapters"] == []


def test_reader_descriptor_keeps_multi_book_chapters(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    _register_reader_user(client)
    storage_root = _create_storage_root(
        db_session,
        name="Reader Root",
        source_type="nas",
        root_path=str(tmp_path),
    )

    first_book_sections = "\n".join(
        (
            "        <section>"
            f"<title><p>Book One Chapter {chapter_number}</p></title>"
            f"<p>Section {chapter_number} from the first book.</p>"
            "</section>"
        )
        for chapter_number in range(1, 13)
    )

    fb2_path = tmp_path / "two-books.fb2"
    fb2_path.write_text(
        f"""<?xml version=\"1.0\" encoding=\"utf-8\"?>
<FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\">
    <description>
        <title-info>
            <book-title>Two Books</book-title>
            <lang>en</lang>
        </title-info>
    </description>
    <body>
        <title><p>Book One</p></title>
{first_book_sections}
    </body>
    <body>
        <title><p>Book Two</p></title>
        <section>
            <title><p>Book Two Chapter 1</p></title>
            <p>The second book should also appear in navigation.</p>
        </section>
    </body>
</FictionBook>
""",
        encoding="utf-8",
    )

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="book",
        title="Two Books",
        has_text=True,
        ingest_status="indexed",
    )

    content_file = _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="two-books.fb2",
        absolute_path_cache=str(fb2_path),
        file_name="two-books.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        extract_status="indexed",
    )

    _add_content_text(
        db_session,
        item=item,
        content_file=content_file,
        extraction_method="fb2-body",
        language="en",
        full_text="\n\n".join(
            [
                *(
                    f"Section {chapter_number} from the first book."
                    for chapter_number in range(1, 13)
                ),
                "The second book should also appear in navigation.",
            ]
        ),
        char_count=460,
        token_estimate=96,
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "fb2-html"
    assert payload["reader_status"] == "ready"
    assert payload["content"]["mime_type"] == "text/plain"
    assert payload["content"]["html"] is None
    assert "Section 1 from the first book." in payload["content"]["text"]
    assert "The second book should also appear in navigation." in payload["content"]["text"]
    assert payload["chapters"] == []


def test_reader_descriptor_keeps_long_fb2_table_of_contents(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    _register_reader_user(client)
    storage_root = _create_storage_root(
        db_session,
        name="Reader Root",
        source_type="nas",
        root_path=str(tmp_path),
    )

    chapter_count = 15
    chapter_sections = "\n".join(
        (
            "        <section>"
            f"<title><p>Chapter {chapter_number}</p></title>"
            f"<p>Long TOC section {chapter_number}.</p>"
            "</section>"
        )
        for chapter_number in range(1, chapter_count + 1)
    )

    fb2_path = tmp_path / "long-toc.fb2"
    fb2_path.write_text(
        f"""<?xml version=\"1.0\" encoding=\"utf-8\"?>
<FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\">
    <description>
        <title-info>
            <book-title>Long TOC</book-title>
            <lang>en</lang>
        </title-info>
    </description>
    <body>
{chapter_sections}
    </body>
</FictionBook>
""",
        encoding="utf-8",
    )

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="book",
        title="Long TOC",
        has_text=True,
        ingest_status="indexed",
    )

    content_file = _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="long-toc.fb2",
        absolute_path_cache=str(fb2_path),
        file_name="long-toc.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        extract_status="indexed",
    )

    _add_content_text(
        db_session,
        item=item,
        content_file=content_file,
        extraction_method="fb2-body",
        language="en",
        full_text="\n\n".join(
            f"Long TOC section {chapter_number}."
            for chapter_number in range(1, chapter_count + 1)
        ),
        char_count=420,
        token_estimate=90,
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "fb2-html"
    assert payload["reader_status"] == "ready"
    assert payload["content"]["mime_type"] == "text/plain"
    assert payload["content"]["html"] is None
    assert "Long TOC section 1." in payload["content"]["text"]
    assert f"Long TOC section {chapter_count}." in payload["content"]["text"]
    assert payload["chapters"] == []


def test_reader_descriptor_falls_back_to_plain_text_for_pdf(
    client,
    db_session: Session,
) -> None:
    _register_reader_user(client)
    storage_root = _create_storage_root(
        db_session,
        name="Docs Root",
        source_type="documents",
        root_path=r"D:\Docs",
    )

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="document",
        title="Stoicism Notes",
        has_text=True,
        ingest_status="indexed",
    )

    content_file = _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="notes.pdf",
        file_name="notes.pdf",
        media_format="pdf",
        mime_type="application/pdf",
        extract_status="partial",
    )

    _add_content_text(
        db_session,
        item=item,
        content_file=content_file,
        extraction_method="pdf-text",
        language="en",
        full_text="Control what you can control.",
        char_count=29,
        token_estimate=6,
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "plain-text"
    assert payload["reader_status"] == "fallback"
    assert payload["content"]["text"] == "Control what you can control."
    assert payload["chapters"] == []
    assert payload["personal_copy"]["storage_scope"] == "user-library"
    assert payload["status_message"] == (
        "Используется личная текстовая копия материала "
        "из вашей области чтения."
    )


def test_reader_descriptor_reports_pending_when_text_layer_is_missing(
    client,
    db_session: Session,
) -> None:
    _register_reader_user(client)
    storage_root = _create_storage_root(
        db_session,
        name="EPUB Root",
        source_type="nas",
        root_path=r"\\nas\epub",
    )

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="book",
        title="Stoic Primer",
        has_text=False,
        ingest_status="partial",
    )

    _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="stoic-primer.epub",
        file_name="stoic-primer.epub",
        media_format="epub",
        mime_type="application/epub+zip",
        extract_status="pending",
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "epub-html"
    assert payload["reader_status"] == "pending"
    assert payload["content"] is None
    assert payload["chapters"] == []
    assert payload["personal_copy"] is None


def test_reader_descriptor_requires_authenticated_user(
    client,
    db_session: Session,
) -> None:
    storage_root = _create_storage_root(
        db_session,
        name="Reader Root",
        source_type="nas",
        root_path=DEFAULT_READER_ROOT_PATH,
    )

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="book",
        title="Roadside Picnic",
        has_text=False,
        ingest_status="indexed",
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 401


def test_reader_descriptor_recovers_fb2_with_misdeclared_cp1251_encoding(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    _register_reader_user(client)
    storage_root = _create_storage_root(
        db_session,
        name="Reader Root",
        source_type="nas",
        root_path=str(tmp_path),
    )

    fb2_path = tmp_path / "piknik-na-obochine.fb2"
    fb2_path.write_bytes(FB2_MISDECLARED_CP1251_SAMPLE.encode("cp1251"))

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="book",
        title="Пикник на обочине",
        has_text=True,
        ingest_status="indexed",
    )

    content_file = _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="piknik-na-obochine.fb2",
        absolute_path_cache=str(fb2_path),
        file_name="piknik-na-obochine.fb2",
        extension=".fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        extract_status="indexed",
    )

    _add_content_text(
        db_session,
        item=item,
        content_file=content_file,
        extraction_method="fb2-body",
        language="ru",
        full_text=None,
        char_count=16,
        token_estimate=4,
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "fb2-html"
    assert payload["content"]["mime_type"] == "text/plain"
    assert payload["content"]["html"] is None
    assert "В Зоне было тихо." in payload["content"]["text"]


def test_reader_descriptor_uses_storage_root_path_when_absolute_cache_is_stale(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    _register_reader_user(client)
    root_dir = tmp_path / "restored-library"
    root_dir.mkdir()
    fb2_path = root_dir / "restored-book.fb2"
    fb2_path.write_text(
        """<?xml version=\"1.0\" encoding=\"utf-8\"?>
<FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\">
    <description>
        <title-info>
            <book-title>Restored Book</book-title>
            <lang>en</lang>
        </title-info>
    </description>
    <body>
        <section>
            <title><p>Recovered chapter</p></title>
            <p>Filesystem roots can move between hosts.</p>
        </section>
    </body>
</FictionBook>
""",
        encoding="utf-8",
    )

    storage_root = StorageRoot(
        name="Restored NAS Root",
        source_type="nas",
        root_path=str(root_dir),
    )
    db_session.add(storage_root)
    db_session.flush()

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="book",
        title="Restored Book",
        has_text=False,
        ingest_status="indexed",
    )

    _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="restored-book.fb2",
        absolute_path_cache=(
            r"\\nas61423c\libs\fb2.Flibusta.Net\restored-book.fb2"
        ),
        file_name="restored-book.fb2",
        extension=".fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        extract_status="indexed",
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "fb2-html"
    assert payload["reader_status"] == "ready"
    assert payload["content"]["mime_type"] == "text/plain"
    assert payload["content"]["html"] is None
    recovered_text = payload["content"]["text"]
    assert "Filesystem roots can move between hosts." in recovered_text
    assert payload["personal_copy"]["storage_scope"] == "user-library"


def test_reader_descriptor_decodes_cp1251_plain_text_source(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    _register_reader_user(client)
    storage_root = _create_storage_root(
        db_session,
        name="Docs Root",
        source_type="documents",
        root_path=str(tmp_path),
    )

    txt_path = tmp_path / "stoic-notes.txt"
    txt_path.write_bytes("Первая строка\n\nВторая строка".encode("cp1251"))

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="document",
        title="Stoicism Notes",
        has_text=True,
        ingest_status="indexed",
    )

    content_file = _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="stoic-notes.txt",
        absolute_path_cache=str(txt_path),
        file_name="stoic-notes.txt",
        extension=".txt",
        media_format="txt",
        mime_type="text/plain",
        extract_status="indexed",
    )

    _add_content_text(
        db_session,
        item=item,
        content_file=content_file,
        extraction_method="txt-plain",
        language="ru",
        full_text=None,
        char_count=28,
        token_estimate=4,
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()

    assert payload["reader_type"] == "plain-text"
    assert payload["reader_status"] == "fallback"
    assert payload["content"]["mime_type"] == "text/plain"
    assert "Первая строка" in payload["content"]["text"]
    assert "Вторая строка" in payload["content"]["text"]


def test_opening_reader_does_not_create_reader_state_until_explicit_progress(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    _register_reader_user(client)
    storage_root = _create_storage_root(
        db_session,
        name="Reader Root",
        source_type="nas",
        root_path=str(tmp_path),
    )

    fb2_path = tmp_path / "roadside-picnic.fb2"
    fb2_path.write_text(
        """<?xml version=\"1.0\" encoding=\"utf-8\"?>
<FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\">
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
        </section>
    </body>
</FictionBook>
""",
        encoding="utf-8",
    )

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="book",
        title="Roadside Picnic",
        has_text=True,
        ingest_status="indexed",
    )

    content_file = _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="roadside-picnic.fb2",
        absolute_path_cache=str(fb2_path),
        file_name="roadside-picnic.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        extract_status="indexed",
    )

    _add_content_text(
        db_session,
        item=item,
        content_file=content_file,
        extraction_method="fb2-body",
        language="en",
        full_text="The road to the zone was quiet.",
        char_count=31,
        token_estimate=7,
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200

    state_response = client.get(
        f"/api/v1/me/content-items/{item.id}/reader-state"
    )
    assert state_response.status_code == 404


def test_reader_personal_copy_is_isolated_from_repo_runtime_dir(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    _register_reader_user(client)
    storage_root = _create_storage_root(
        db_session,
        name="Reader Root",
        source_type="nas",
        root_path=DEFAULT_READER_ROOT_PATH,
    )

    fb2_path = tmp_path / "isolated-reader.fb2"
    fb2_path.write_text(
        """<?xml version=\"1.0\" encoding=\"utf-8\"?>
<FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\">
    <description>
        <title-info>
            <book-title>Isolated Reader</book-title>
            <lang>en</lang>
        </title-info>
    </description>
    <body>
        <section>
            <title><p>Chapter 1</p></title>
            <p>Runtime artifacts must stay inside pytest temp space.</p>
        </section>
    </body>
</FictionBook>
""",
        encoding="utf-8",
    )

    item = _create_content_item(
        db_session,
        storage_root=storage_root,
        content_type="book",
        title="Isolated Reader",
        has_text=True,
        ingest_status="indexed",
    )

    content_file = _create_primary_file(
        db_session,
        item=item,
        storage_root=storage_root,
        relative_path="isolated-reader.fb2",
        absolute_path_cache=str(fb2_path),
        file_name="isolated-reader.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        extract_status="indexed",
    )

    _add_content_text(
        db_session,
        item=item,
        content_file=content_file,
        extraction_method="fb2-body",
        language="en",
        full_text="Runtime artifacts must stay inside pytest temp space.",
        char_count=53,
        token_estimate=9,
    )
    db_session.commit()

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200

    artifact = db_session.scalar(
        select(UserContentArtifact).where(
            UserContentArtifact.user_id.is_not(None),
            UserContentArtifact.content_item_id == item.id,
        )
    )
    assert artifact is not None

    settings = get_settings()
    repo_runtime_dir = Path(__file__).resolve().parents[2] / "data" / "runtime"
    storage_path = Path(artifact.storage_path)

    assert settings.resolved_runtime_data_dir != repo_runtime_dir
    assert storage_path.is_relative_to(settings.resolved_runtime_data_dir)
    assert not storage_path.is_relative_to(repo_runtime_dir)
    assert storage_path.exists()
