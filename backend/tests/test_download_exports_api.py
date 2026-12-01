from __future__ import annotations

import zipfile
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_file_export import ContentFileExportArtifact
from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot
from app.services import content_exports


def _seed_content_file(
    db_session: Session,
    *,
    root_path: Path,
    relative_path: str,
    file_name: str,
    media_format: str,
    mime_type: str,
    is_available: bool = True,
    absolute_path_cache: str | None = None,
    raw_metadata_json: dict[str, object] | None = None,
    content_signature: str | None = "sig-v1",
) -> ContentFile:
    storage_root = StorageRoot(
        name="Exports Root",
        source_type="local",
        root_path=str(root_path),
    )
    db_session.add(storage_root)
    db_session.flush()

    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Picnic",
        has_text=True,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.flush()

    content_file = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path=relative_path,
        absolute_path_cache=absolute_path_cache,
        file_name=file_name,
        media_format=media_format,
        mime_type=mime_type,
        is_primary=True,
        is_available=is_available,
        extract_status="indexed",
        raw_metadata_json=raw_metadata_json or {},
        content_signature=content_signature,
    )
    db_session.add(content_file)
    db_session.commit()
    db_session.refresh(content_file)
    return content_file


def _patch_successful_converter(
    monkeypatch,
    *,
    call_log: list[tuple[str, str]] | None = None,
) -> None:
    monkeypatch.setattr(content_exports, "locate_converter_command", lambda: "ebook-convert")

    def fake_run_conversion(source_path: Path, target_path: Path, *, entry) -> None:
        target_path.write_text(
            f"converted:{entry.target_format}:{source_path.read_text(encoding='utf-8')}",
            encoding="utf-8",
        )
        if call_log is not None:
            call_log.append((str(source_path), str(target_path)))

    monkeypatch.setattr(content_exports, "_run_conversion_command", fake_run_conversion)


def test_list_download_offers_and_prepare_export_happy_path(
    auth_client,
    db_session: Session,
    tmp_path: Path,
    monkeypatch,
) -> None:
    source_path = tmp_path / "roadside-picnic.fb2"
    source_path.write_text("Roadside Picnic", encoding="utf-8")
    content_file = _seed_content_file(
        db_session,
        root_path=tmp_path,
        relative_path=source_path.name,
        file_name=source_path.name,
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
    )
    _patch_successful_converter(monkeypatch)

    offers_response = auth_client.get(f"/api/v1/content-files/{content_file.id}/downloads")
    assert offers_response.status_code == 200
    offers_payload = offers_response.json()
    assert offers_payload["content_file_id"] == str(content_file.id)
    assert [offer["kind"] for offer in offers_payload["offers"]] == [
        "original",
        "converted",
        "converted",
    ]
    assert offers_payload["offers"][0]["availability_status"] == "ready"
    assert offers_payload["offers"][1]["target_format"] == "epub"
    assert offers_payload["offers"][1]["availability_status"] == "can_generate"
    assert offers_payload["offers"][2]["target_format"] == "azw3"

    prepare_response = auth_client.post(
        f"/api/v1/content-files/{content_file.id}/exports",
        json={"target_format": "epub", "delivery_profile": "universal-epub"},
    )
    assert prepare_response.status_code == 200
    prepare_payload = prepare_response.json()
    assert prepare_payload["status"] == "ready"
    assert prepare_payload["file_name"] == "roadside-picnic.epub"
    assert prepare_payload["download_url"].endswith(
        "/content-file-exports/"
        + prepare_payload["export_id"]
        + "/download"
    )

    download_response = auth_client.get(prepare_payload["download_url"])
    assert download_response.status_code == 200
    assert download_response.content == b"converted:epub:Roadside Picnic"
    assert (
        'attachment; filename="roadside-picnic.epub"'
        in download_response.headers["content-disposition"]
    )

    refreshed_offers = auth_client.get(f"/api/v1/content-files/{content_file.id}/downloads")
    assert refreshed_offers.status_code == 200
    ready_offer = next(
        offer
        for offer in refreshed_offers.json()["offers"]
        if offer["kind"] == "converted" and offer["target_format"] == "epub"
    )
    assert ready_offer["availability_status"] == "ready"
    assert ready_offer["download_url"] == prepare_payload["download_url"]


def test_prepare_export_reuses_cached_artifact_without_reconversion(
    auth_client,
    db_session: Session,
    tmp_path: Path,
    monkeypatch,
) -> None:
    source_path = tmp_path / "roadside-picnic.fb2"
    source_path.write_text("Roadside Picnic", encoding="utf-8")
    content_file = _seed_content_file(
        db_session,
        root_path=tmp_path,
        relative_path=source_path.name,
        file_name=source_path.name,
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
    )
    call_log: list[tuple[str, str]] = []
    _patch_successful_converter(monkeypatch, call_log=call_log)

    first_prepare = auth_client.post(
        f"/api/v1/content-files/{content_file.id}/exports",
        json={"target_format": "epub", "delivery_profile": "universal-epub"},
    )
    second_prepare = auth_client.post(
        f"/api/v1/content-files/{content_file.id}/exports",
        json={"target_format": "epub", "delivery_profile": "universal-epub"},
    )

    assert first_prepare.status_code == 200
    assert second_prepare.status_code == 200
    assert len(call_log) == 1
    assert first_prepare.json()["export_id"] == second_prepare.json()["export_id"]
    assert second_prepare.json()["message"] == "Использован уже подготовленный export-артефакт."


def test_prepare_export_marks_old_artifact_stale_when_source_signature_changes(
    auth_client,
    db_session: Session,
    tmp_path: Path,
    monkeypatch,
) -> None:
    source_path = tmp_path / "roadside-picnic.fb2"
    source_path.write_text("Roadside Picnic", encoding="utf-8")
    content_file = _seed_content_file(
        db_session,
        root_path=tmp_path,
        relative_path=source_path.name,
        file_name=source_path.name,
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        content_signature="sig-v1",
    )
    call_log: list[tuple[str, str]] = []
    _patch_successful_converter(monkeypatch, call_log=call_log)

    first_prepare = auth_client.post(
        f"/api/v1/content-files/{content_file.id}/exports",
        json={"target_format": "epub", "delivery_profile": "universal-epub"},
    )
    assert first_prepare.status_code == 200

    content_file.content_signature = "sig-v2"
    db_session.commit()

    second_prepare = auth_client.post(
        f"/api/v1/content-files/{content_file.id}/exports",
        json={"target_format": "epub", "delivery_profile": "universal-epub"},
    )
    assert second_prepare.status_code == 200
    assert len(call_log) == 2
    assert first_prepare.json()["export_id"] != second_prepare.json()["export_id"]

    artifacts = list(
        db_session.scalars(
            select(ContentFileExportArtifact).where(
                ContentFileExportArtifact.content_file_id == content_file.id
            )
        )
    )
    assert len(artifacts) == 2
    assert sorted(artifact.status for artifact in artifacts) == ["ready", "stale"]


def test_list_download_offers_reports_converter_unavailable_and_prepare_returns_error(
    auth_client,
    db_session: Session,
    tmp_path: Path,
    monkeypatch,
) -> None:
    source_path = tmp_path / "roadside-picnic.fb2"
    source_path.write_text("Roadside Picnic", encoding="utf-8")
    content_file = _seed_content_file(
        db_session,
        root_path=tmp_path,
        relative_path=source_path.name,
        file_name=source_path.name,
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
    )
    monkeypatch.setattr(content_exports, "locate_converter_command", lambda: None)

    offers_response = auth_client.get(f"/api/v1/content-files/{content_file.id}/downloads")
    assert offers_response.status_code == 200
    converted_offers = [
        offer for offer in offers_response.json()["offers"] if offer["kind"] == "converted"
    ]
    assert converted_offers
    assert all(offer["availability_status"] == "unsupported" for offer in converted_offers)
    assert all("ebook-convert" in offer["unsupported_reason"] for offer in converted_offers)

    prepare_response = auth_client.post(
        f"/api/v1/content-files/{content_file.id}/exports",
        json={"target_format": "epub", "delivery_profile": "universal-epub"},
    )
    assert prepare_response.status_code == 200
    assert prepare_response.json()["status"] == "error"
    assert "ebook-convert" in prepare_response.json()["message"]


def test_prepare_export_rejects_unsupported_target_format(
    auth_client,
    db_session: Session,
    tmp_path: Path,
    monkeypatch,
) -> None:
    source_path = tmp_path / "roadside-picnic.fb2"
    source_path.write_text("Roadside Picnic", encoding="utf-8")
    content_file = _seed_content_file(
        db_session,
        root_path=tmp_path,
        relative_path=source_path.name,
        file_name=source_path.name,
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
    )
    _patch_successful_converter(monkeypatch)

    response = auth_client.post(
        f"/api/v1/content-files/{content_file.id}/exports",
        json={"target_format": "mobi", "delivery_profile": "legacy-kindle"},
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "Этот формат пока не поддерживается для выбранного файла."


def test_prepare_export_materializes_archive_backed_source(
    auth_client,
    db_session: Session,
    tmp_path: Path,
    monkeypatch,
) -> None:
    archive_path = tmp_path / "library.zip"
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.writestr("books/roadside-picnic.fb2", "Roadside Picnic From Archive")

    content_file = _seed_content_file(
        db_session,
        root_path=tmp_path,
        relative_path="library.zip::books/roadside-picnic.fb2",
        file_name="roadside-picnic.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_available=False,
        absolute_path_cache=str(archive_path),
        raw_metadata_json={
            "archiveBacked": True,
            "archivePath": "library.zip",
            "archiveMemberPath": "books/roadside-picnic.fb2",
        },
    )
    _patch_successful_converter(monkeypatch)

    prepare_response = auth_client.post(
        f"/api/v1/content-files/{content_file.id}/exports",
        json={"target_format": "epub", "delivery_profile": "universal-epub"},
    )
    assert prepare_response.status_code == 200
    assert prepare_response.json()["status"] == "ready"

    download_response = auth_client.get(prepare_response.json()["download_url"])
    assert download_response.status_code == 200
    assert download_response.content == b"converted:epub:Roadside Picnic From Archive"


def test_list_download_offers_marks_missing_archive_member_as_unavailable(
    auth_client,
    db_session: Session,
    tmp_path: Path,
    monkeypatch,
) -> None:
    archive_path = tmp_path / "broken-library.zip"
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.writestr("books/other-book.fb2", "Other Book")

    content_file = _seed_content_file(
        db_session,
        root_path=tmp_path,
        relative_path="broken-library.zip::books/missing.fb2",
        file_name="missing.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_available=False,
        absolute_path_cache=str(archive_path),
        raw_metadata_json={
            "archiveBacked": True,
            "archivePath": "broken-library.zip",
            "archiveMemberPath": "books/missing.fb2",
        },
    )
    _patch_successful_converter(monkeypatch)

    offers_response = auth_client.get(f"/api/v1/content-files/{content_file.id}/downloads")
    assert offers_response.status_code == 200
    offers = offers_response.json()["offers"]
    assert offers[0]["kind"] == "original"
    assert offers[0]["availability_status"] == "unsupported"
    assert offers[1]["availability_status"] == "unsupported"
    assert offers[1]["unsupported_reason"] == "Сначала должен быть доступен исходный файл."
