from pathlib import Path
from xml.etree import ElementTree

from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot

ATOM_NS = {"atom": "http://www.w3.org/2005/Atom"}


def _seed_book(
    db_session: Session,
    *,
    root_path: str,
    title: str,
    summary: str,
    relative_path: str,
    is_available: bool = True,
    storage_root: StorageRoot | None = None,
) -> tuple[StorageRoot, ContentItem, ContentFile]:
    if storage_root is None:
        storage_root = StorageRoot(
            name="OPDS Root",
            source_type="local",
            root_path=root_path,
        )
        db_session.add(storage_root)
        db_session.flush()

    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title=title,
        summary=summary,
        has_text=True,
        ingest_status="indexed",
        metadata_quality="normalized",
    )
    db_session.add(item)
    db_session.flush()

    content_file = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path=relative_path,
        file_name=Path(relative_path).name,
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_primary=True,
        is_available=is_available,
        extract_status="indexed",
    )
    db_session.add(content_file)
    db_session.commit()
    return storage_root, item, content_file


def test_opds_root_feed_exposes_navigation_links(auth_client) -> None:
    response = auth_client.get("/opds/v1")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith(
        "application/atom+xml;profile=opds-catalog;kind=navigation"
    )

    root = ElementTree.fromstring(response.text)
    title = root.findtext("atom:title", namespaces=ATOM_NS)
    assert title == "Аристотель OPDS Catalog"

    links = root.findall("atom:link", namespaces=ATOM_NS)
    hrefs = {link.get("href") for link in links}
    assert "http://testserver/opds/v1/navigation/recent" in hrefs
    assert "http://testserver/opds/v1/navigation/authors" in hrefs
    assert "http://testserver/opds/v1/navigation/series" in hrefs


def test_opds_recent_feed_returns_acquisition_entries(
    auth_client,
    db_session: Session,
    tmp_path: Path,
) -> None:
    book_path = tmp_path / "roadside-picnic.fb2"
    book_path.write_text("Roadside Picnic", encoding="utf-8")
    _seed_book(
        db_session,
        root_path=str(tmp_path),
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        relative_path=book_path.name,
    )

    response = auth_client.get("/opds/v1/navigation/recent")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith(
        "application/atom+xml;profile=opds-catalog;kind=acquisition"
    )

    root = ElementTree.fromstring(response.text)
    entries = root.findall("atom:entry", namespaces=ATOM_NS)
    assert len(entries) == 1
    assert entries[0].findtext("atom:title", namespaces=ATOM_NS) == "Roadside Picnic"

    acquisition_link = next(
        link
        for link in entries[0].findall("atom:link", namespaces=ATOM_NS)
        if link.get("rel") == "http://opds-spec.org/acquisition"
    )
    first_item = db_session.query(ContentItem).first()
    assert first_item is not None
    assert acquisition_link.get("href", "").endswith(
        f"/opds/v1/acquisition/{first_item.id}"
    )


def test_opds_search_feed_filters_results(auth_client, db_session: Session, tmp_path: Path) -> None:
    picnic_path = tmp_path / "roadside-picnic.fb2"
    picnic_path.write_text("Roadside Picnic", encoding="utf-8")
    storage_root, _, _ = _seed_book(
        db_session,
        root_path=str(tmp_path),
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        relative_path=picnic_path.name,
    )
    notes_path = tmp_path / "stoicism-notes.fb2"
    notes_path.write_text("Stoicism Notes", encoding="utf-8")
    _seed_book(
        db_session,
        root_path=str(tmp_path),
        title="Stoicism Notes",
        summary="Практики стоицизма",
        relative_path=notes_path.name,
        storage_root=storage_root,
    )

    response = auth_client.get("/opds/v1/search", params={"q": "Stoic"})
    assert response.status_code == 200

    root = ElementTree.fromstring(response.text)
    entries = root.findall("atom:entry", namespaces=ATOM_NS)
    assert len(entries) == 1
    assert entries[0].findtext("atom:title", namespaces=ATOM_NS) == "Stoicism Notes"


def test_opds_acquisition_redirects_to_download(
    auth_client,
    db_session: Session,
    tmp_path: Path,
) -> None:
    book_path = tmp_path / "roadside-picnic.fb2"
    book_path.write_text("Roadside Picnic", encoding="utf-8")
    _, item, content_file = _seed_book(
        db_session,
        root_path=str(tmp_path),
        title="Roadside Picnic",
        summary="Мрачная интеллектуальная фантастика",
        relative_path=book_path.name,
    )

    response = auth_client.get(f"/opds/v1/acquisition/{item.id}", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"].endswith(
        f"/api/v1/content-files/{content_file.id}/download"
    )


def test_opds_navigation_placeholders_are_available(auth_client) -> None:
    authors = auth_client.get("/opds/v1/navigation/authors")
    assert authors.status_code == 200
    assert "author" in authors.text.lower()

    series = auth_client.get("/opds/v1/navigation/series")
    assert series.status_code == 200
    assert "series" in series.text.lower()