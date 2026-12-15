from datetime import UTC, datetime, timedelta
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from app.services.ingestion._models import DiscoveredFile
from app.services.ingestion.inpx import (
    build_metadata_from_inpx,
    discover_inpx_files,
    inpx_requires_full_member_pass,
    load_inpx_catalog,
    parse_inpx_authors,
    parse_inpx_genres,
)

INP_SEPARATOR = "\x04"


def _inp_row(*fields: str) -> str:
    return INP_SEPARATOR.join(fields)


def create_inpx(
    inpx_path: Path,
    *,
    rows: list[str],
    structure: str = (
        "AUTHOR;GENRE;TITLE;SERIES;SERNO;FILE;SIZE;LIBID;DEL;EXT;DATE;LANG;"
        "LIBRATE;KEYWORDS"
    ),
    genres_list: str | None = "sf|Научная фантастика|0\n",
) -> None:
    with ZipFile(inpx_path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("structure.info", structure)
        archive.writestr("fb2.inp", "\n".join(rows) + "\n")
        if genres_list is not None:
            archive.writestr("GENRES.LIST", genres_list)


def test_parse_inpx_authors_reorders_last_name() -> None:
    authors = parse_inpx_authors("Стругацкий,Аркадий,Натанович:Стругацкий,Борис,Натанович:")
    assert [author["displayName"] for author in authors] == [
        "Аркадий Натанович Стругацкий",
        "Борис Натанович Стругацкий",
    ]


def test_parse_inpx_genres_uses_label_map() -> None:
    genres = parse_inpx_genres("sf:sf_history:", {"sf": "Научная фантастика"})
    assert genres[0] == {"code": "sf", "label": "Научная фантастика"}
    assert genres[1]["label"] == "sf_history"


def test_load_inpx_catalog_indexes_file_and_libid(tmp_path: Path) -> None:
    create_inpx(
        tmp_path / "flibusta.inpx",
        rows=[
            _inp_row(
                "Стругацкий,Аркадий,Натанович:",
                "sf",
                "Пикник на обочине",
                "Стругацкие",
                "1",
                "42",
                "1024",
                "42",
                "0",
                "fb2",
                "1972-01-01",
                "ru",
                "0",
                "сталкеры",
            ),
            _inp_row(
                "Удалённый,Автор:",
                "sf",
                "Удалённая книга",
                "",
                "",
                "99",
                "10",
                "99",
                "1",
                "fb2",
                "2000-01-01",
                "ru",
                "0",
                "",
            ),
        ],
    )

    catalog = load_inpx_catalog(tmp_path)
    assert catalog.record_count == 1
    assert catalog.skipped_deleted == 1

    record = catalog.lookup(
        DiscoveredFile(
            source_path=tmp_path / "f.fb2-000.zip",
            relative_path="f.fb2-000.zip::42.fb2",
            file_name="42.fb2",
            suffix=".fb2",
            stem="42",
            archive_relative_path="f.fb2-000.zip",
            archive_member_path="42.fb2",
        )
    )
    assert record is not None
    assert record.title == "Пикник на обочине"
    assert record.series_name == "Стругацкие"
    assert record.language == "ru"
    assert record.publication_year == 1972
    assert record.keywords == ["сталкеры"]
    assert record.genres[0]["label"] == "Научная фантастика"

    metadata = build_metadata_from_inpx(record)
    assert metadata.title == "Пикник на обочине"
    assert metadata.raw_metadata is not None
    assert metadata.raw_metadata["catalogSource"] == "inpx"
    assert metadata.raw_metadata["bibliographic"]["contributors"][0]["displayName"] == (
        "Аркадий Натанович Стругацкий"
    )


def test_inpx_is_optional_when_absent(tmp_path: Path) -> None:
    catalog = load_inpx_catalog(tmp_path)
    assert catalog.is_empty
    assert discover_inpx_files(tmp_path) == []


def test_inpx_requires_full_member_pass_when_catalog_is_newer() -> None:
    from app.services.ingestion.inpx import InpxCatalog

    catalog = InpxCatalog(record_count=1, newest_mtime=datetime.now(UTC))
    last_scan = datetime.now(UTC) - timedelta(days=2)
    assert inpx_requires_full_member_pass(catalog, last_scan) is True
    assert inpx_requires_full_member_pass(
        catalog,
        datetime.now(UTC) + timedelta(hours=1),
    ) is False
    assert inpx_requires_full_member_pass(
        InpxCatalog(newest_mtime=datetime.now(UTC)),
        last_scan,
    ) is False


def test_lazy_inpx_lookup_handles_libid_overwrites_and_direct_records(tmp_path: Path) -> None:
    from app.services.ingestion.inpx import InpxCatalog, InpxRecord

    create_inpx(
        tmp_path / "flibusta.inpx",
        rows=[
            _inp_row(
                "Первый,Автор:",
                "sf",
                "Первая версия",
                "",
                "",
                "file-100",
                "100",
                "lib-200",
                "0",
                "fb2",
                "2001",
                "ru",
                "0",
                "",
            ),
            _inp_row(
                "Второй,Автор:",
                "sf",
                "Актуальная версия",
                "",
                "",
                "file-100",
                "120",
                "lib-200",
                "0",
                "fb2",
                "2002",
                "ru",
                "0",
                "",
            ),
            _inp_row(
                "Удалённый,Автор:",
                "sf",
                "Удалённая",
                "",
                "",
                "file-300",
                "10",
                "lib-300",
                "1",
                "fb2",
                "2003",
                "ru",
                "0",
                "",
            ),
        ],
    )

    catalog = load_inpx_catalog(tmp_path)
    assert catalog.record_count == 2
    assert catalog.skipped_deleted == 1

    by_libid = catalog.lookup(
        DiscoveredFile(
            source_path=tmp_path / "a.zip",
            relative_path="a.zip::lib-200.fb2",
            file_name="lib-200.fb2",
            suffix=".fb2",
            stem="lib-200",
            archive_relative_path="a.zip",
            archive_member_path="lib-200.fb2",
        )
    )
    assert by_libid is not None
    assert by_libid.title == "Актуальная версия"
    assert by_libid.publication_year == 2002

    # Extension mismatch on fallback should not falsely match when stem itself isn't in raw_by_key
    wrong_ext = catalog.lookup(
        DiscoveredFile(
            source_path=tmp_path / "a.zip",
            relative_path="a.zip::file-100.epub",
            file_name="file-100.epub",
            suffix=".epub",
            stem="other",
            archive_relative_path="a.zip",
            archive_member_path="other.epub",
        )
    )
    assert wrong_ext is None

    # Deleted record is skipped
    deleted = catalog.lookup(
        DiscoveredFile(
            source_path=tmp_path / "a.zip",
            relative_path="a.zip::file-300.fb2",
            file_name="file-300.fb2",
            suffix=".fb2",
            stem="file-300",
        )
    )
    assert deleted is None

    # Direct InpxCatalog(records_by_key=...) construction still works
    direct = InpxCatalog(
        records_by_key={"custom": InpxRecord(file_id="custom", title="Direct Record")},
        record_count=1,
    )
    direct_hit = direct.lookup(
        DiscoveredFile(
            source_path=tmp_path / "custom.fb2",
            relative_path="custom.fb2",
            file_name="custom.fb2",
            suffix=".fb2",
            stem="custom",
        )
    )
    assert direct_hit is not None
    assert direct_hit.title == "Direct Record"
