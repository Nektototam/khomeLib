"""Optional Flibusta/MyHomeLib INPX catalog enrichment.

An `.inpx` file is a zip of pipe/SOH-delimited `.inp` rows plus `structure.info`.
When present next to a Flibusta-style zip library it supplies authors, series,
genres and titles without opening every fb2. Arbitrary document roots do not
need it: scan keeps working from file parsers alone.
"""

from __future__ import annotations

import logging
import zipfile
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.services.ingestion._models import DiscoveredFile, ExtractedMetadata
from app.services.ingestion.extractors import (
    build_searchable_labels,
    extract_float,
    extract_year,
    normalize_text,
)

logger = logging.getLogger(__name__)

INPX_SUFFIX = ".inpx"
INP_FIELD_SEPARATOR = "\x04"
DEFAULT_INPX_FIELDS = (
    "AUTHOR",
    "GENRE",
    "TITLE",
    "SERIES",
    "SERNO",
    "FILE",
    "SIZE",
    "LIBID",
    "DEL",
    "EXT",
    "DATE",
    "LANG",
    "LIBRATE",
    "KEYWORDS",
)
TEXT_ENCODINGS = ("utf-8-sig", "utf-8", "cp1251", "windows-1251")


@dataclass(slots=True)
class InpxRecord:
    file_id: str
    lib_id: str | None = None
    title: str | None = None
    authors: list[dict[str, str]] = field(default_factory=list)
    genres: list[dict[str, str | None]] = field(default_factory=list)
    series_name: str | None = None
    series_position: float | None = None
    language: str | None = None
    keywords: list[str] = field(default_factory=list)
    date_text: str | None = None
    publication_year: int | None = None
    extension: str | None = None
    size_bytes: int | None = None
    source_inpx: str | None = None


@dataclass(slots=True)
class _InpxSourceMeta:
    field_names: tuple[str, ...]
    field_indices: dict[str, int]
    genre_labels: dict[str, str]
    source_inpx: str


@dataclass(slots=True)
class InpxCatalog:
    records_by_key: dict[str, InpxRecord] = field(default_factory=dict)
    source_paths: list[str] = field(default_factory=list)
    newest_mtime: datetime | None = None
    record_count: int = 0
    skipped_deleted: int = 0
    _sources: list[_InpxSourceMeta] = field(default_factory=list, repr=False)
    _raw_by_key: dict[str, tuple[str, int]] = field(default_factory=dict, repr=False)

    @property
    def is_empty(self) -> bool:
        return self.record_count <= 0

    def lookup(self, file_path: DiscoveredFile) -> InpxRecord | None:
        lookup_keys = _lookup_keys_for_discovered_file(file_path)
        for key in lookup_keys:
            record = self.records_by_key.get(key)
            if record is not None:
                return record
            raw_entry = self._raw_by_key.get(key)
            if raw_entry is not None:
                return _parse_raw_entry(self._sources, raw_entry)

        for key in lookup_keys:
            if "." not in key:
                continue
            stem_key, _, ext_part = key.rpartition(".")
            raw_entry = self._raw_by_key.get(stem_key)
            if raw_entry is None:
                continue
            record = _parse_raw_entry(self._sources, raw_entry)
            if (
                record is not None
                and (record.extension or "fb2").lstrip(".").casefold() == ext_part
            ):
                return record
        return None


def discover_inpx_files(root_path: Path) -> list[Path]:
    """Find INPX sidecars at the storage-root top level or one directory down.

    A full recursive walk would re-traverse hundreds of thousands of zip files.
    Flibusta copies keep `*.inpx` next to the archive set.
    """
    found: list[Path] = []
    seen: set[Path] = set()
    for candidate in (
        *sorted(root_path.glob(f"*{INPX_SUFFIX}")),
        *sorted(root_path.glob(f"*/*{INPX_SUFFIX}")),
    ):
        if not candidate.is_file():
            continue
        resolved = candidate.resolve()
        if resolved in seen:
            continue
        if candidate.suffix.lower() != INPX_SUFFIX:
            continue
        seen.add(resolved)
        found.append(candidate)
    return found


def load_inpx_catalog(root_path: Path) -> InpxCatalog:
    catalog = InpxCatalog()
    for inpx_path in discover_inpx_files(root_path):
        try:
            _load_inpx_archive(inpx_path, catalog)
        except (OSError, zipfile.BadZipFile) as exc:
            logger.warning(
                "Skipping unreadable INPX relative_path=%s error=%s",
                inpx_path.relative_to(root_path).as_posix(),
                exc,
            )
    if catalog.record_count:
        logger.info(
            "Loaded INPX catalog from %s file(s): records=%s deleted_skipped=%s",
            len(catalog.source_paths),
            catalog.record_count,
            catalog.skipped_deleted,
        )
    return catalog


def inpx_requires_full_member_pass(
    catalog: InpxCatalog,
    last_scan_at: datetime | None,
) -> bool:
    """Re-read archive members when a newer INPX arrived after the last scan."""
    if catalog.is_empty or catalog.newest_mtime is None or last_scan_at is None:
        return False
    catalog_mtime = catalog.newest_mtime
    scan_at = last_scan_at
    if catalog_mtime.tzinfo is None:
        catalog_mtime = catalog_mtime.replace(tzinfo=UTC)
    if scan_at.tzinfo is None:
        scan_at = scan_at.replace(tzinfo=UTC)
    return catalog_mtime > scan_at


def build_metadata_from_inpx(record: InpxRecord) -> ExtractedMetadata:
    bibliographic_metadata = {
        "titles": {"original": None},
        "contributors": list(record.authors),
        "series": {"name": record.series_name, "position": record.series_position},
        "genres": list(record.genres),
        "keywords": list(record.keywords),
        "languages": {"current": record.language, "source": None},
        "publication": {"year": record.publication_year, "rawDate": record.date_text},
        "publisher": None,
        "identifiers": _inpx_identifiers(record),
        "catalogSource": "inpx",
        "inpxFileId": record.file_id,
        "inpxLibId": record.lib_id,
        "inpxSource": record.source_inpx,
    }
    bibliographic_metadata["searchableLabels"] = build_searchable_labels(
        title=record.title,
        summary=None,
        annotation=None,
        description=None,
        raw_metadata={"bibliographic": bibliographic_metadata},
    )
    return ExtractedMetadata(
        title=record.title,
        summary=None,
        language=record.language,
        publication_year=record.publication_year,
        content_type="book",
        has_cover=False,
        raw_metadata={
            "sourceFormat": "inpx",
            "catalogSource": "inpx",
            "authors": list(record.authors),
            "translators": [],
            "seriesName": record.series_name,
            "seriesPosition": record.series_position,
            "originalTitle": None,
            "genres": [
                genre.get("label") or genre.get("code")
                for genre in record.genres
                if genre.get("label") or genre.get("code")
            ],
            "keywords": list(record.keywords),
            "sourceLanguage": None,
            "rawPublicationDate": record.date_text,
            "publisher": None,
            "identifiers": bibliographic_metadata["identifiers"],
            "inpxFileId": record.file_id,
            "inpxLibId": record.lib_id,
            "inpxSource": record.source_inpx,
            "bibliographic": bibliographic_metadata,
        },
    )


def _load_inp_member(
    archive: zipfile.ZipFile,
    member: zipfile.ZipInfo,
    *,
    catalog: InpxCatalog,
    source_idx: int,
    del_idx: int | None,
    file_idx: int | None,
    libid_idx: int | None,
) -> None:
    payload = archive.read(member)
    text = _decode_inpx_text(payload)
    del payload
    raw_by_key = catalog._raw_by_key
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        values = _split_inp_fields(line)
        if del_idx is not None and del_idx < len(values) and _is_deleted_flag(values[del_idx]):
            catalog.skipped_deleted += 1
            continue
        if len(values) < 6:
            continue
        raw_file = (
            values[file_idx].strip() if file_idx is not None and file_idx < len(values) else ""
        )
        raw_libid = (
            values[libid_idx].strip() if libid_idx is not None and libid_idx < len(values) else ""
        )
        file_id = raw_file or raw_libid
        if not file_id:
            continue
        entry = (line, source_idx)
        file_key = file_id.casefold()
        raw_by_key[file_key] = entry
        if raw_libid:
            lib_key = raw_libid.casefold()
            if lib_key != file_key:
                raw_by_key[lib_key] = entry
        catalog.record_count += 1


def _load_inpx_archive(inpx_path: Path, catalog: InpxCatalog) -> None:
    source_relative = inpx_path.name
    stat = inpx_path.stat()
    mtime = datetime.fromtimestamp(stat.st_mtime, tz=UTC)
    if catalog.newest_mtime is None or mtime > catalog.newest_mtime:
        catalog.newest_mtime = mtime

    with zipfile.ZipFile(inpx_path) as archive:
        field_names = _parse_structure_info(archive)
        genre_labels = _parse_genre_labels(archive)
        field_indices = {name: idx for idx, name in enumerate(field_names)}
        catalog._sources.append(
            _InpxSourceMeta(
                field_names=field_names,
                field_indices=field_indices,
                genre_labels=genre_labels,
                source_inpx=source_relative,
            )
        )
        source_idx = len(catalog._sources) - 1
        del_idx = field_indices.get("DEL")
        file_idx = field_indices.get("FILE")
        libid_idx = field_indices.get("LIBID")
        catalog.source_paths.append(source_relative)
        for member in archive.infolist():
            if member.is_dir():
                continue
            if Path(member.filename).suffix.lower() != ".inp":
                continue
            _load_inp_member(
                archive,
                member,
                catalog=catalog,
                source_idx=source_idx,
                del_idx=del_idx,
                file_idx=file_idx,
                libid_idx=libid_idx,
            )


def _parse_structure_info(archive: zipfile.ZipFile) -> tuple[str, ...]:
    for name in archive.namelist():
        if Path(name).name.lower() == "structure.info":
            text = _decode_inpx_text(archive.read(name))
            fields = [
                part.strip().upper()
                for part in text.replace("\r", "\n").split("\n")[0].split(";")
                if part.strip()
            ]
            if fields:
                return tuple(fields)
    return DEFAULT_INPX_FIELDS


def _parse_genre_labels(archive: zipfile.ZipFile) -> dict[str, str]:
    labels: dict[str, str] = {}
    for name in archive.namelist():
        if Path(name).name.lower() not in {"genres.list", "genre.list"}:
            continue
        text = _decode_inpx_text(archive.read(name))
        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line or line[0].isdigit() and "|" not in line and ";" not in line:
                continue
            separator = "|" if "|" in line else ";"
            parts = [part.strip() for part in line.split(separator) if part.strip()]
            if len(parts) < 2:
                continue
            code, label = parts[0], parts[1]
            if code and label:
                labels[code.casefold()] = label
    return labels


def _get_field(
    values: list[str],
    field_indices: dict[str, int],
    name: str,
) -> str:
    idx = field_indices.get(name)
    if idx is None or idx >= len(values):
        return ""
    return values[idx].strip()


def _parse_raw_entry(
    sources: list[_InpxSourceMeta],
    raw_entry: tuple[str, int],
) -> InpxRecord | None:
    line, source_idx = raw_entry
    meta = sources[source_idx]
    return _parse_inp_line(
        line,
        field_names=meta.field_names,
        field_indices=meta.field_indices,
        genre_labels=meta.genre_labels,
        source_inpx=meta.source_inpx,
    )


def _parse_inp_line(
    raw_line: str,
    *,
    field_names: tuple[str, ...],
    field_indices: dict[str, int] | None = None,
    genre_labels: dict[str, str],
    source_inpx: str,
) -> InpxRecord | None:
    line = raw_line.strip()
    if not line:
        return None
    values = _split_inp_fields(line)
    if len(values) < 6:
        return None
    indices = field_indices if field_indices is not None else {
        name: idx for idx, name in enumerate(field_names)
    }
    if _is_deleted_flag(_get_field(values, indices, "DEL") or None):
        return None
    file_id = _get_field(values, indices, "FILE") or _get_field(values, indices, "LIBID")
    if not file_id:
        return None

    title = normalize_text(_get_field(values, indices, "TITLE")) or None
    authors = parse_inpx_authors(_get_field(values, indices, "AUTHOR"))
    genres = parse_inpx_genres(_get_field(values, indices, "GENRE"), genre_labels)
    keywords = parse_inpx_keywords(_get_field(values, indices, "KEYWORDS"))
    series_name = normalize_text(_get_field(values, indices, "SERIES")) or None
    series_position = extract_float(_get_field(values, indices, "SERNO") or None)
    language = normalize_text(_get_field(values, indices, "LANG")) or None
    date_text = normalize_text(_get_field(values, indices, "DATE")) or None
    extension = normalize_text(_get_field(values, indices, "EXT")) or None
    lib_id = normalize_text(_get_field(values, indices, "LIBID")) or None
    size_raw = _get_field(values, indices, "SIZE")
    size_bytes = int(size_raw) if size_raw.isdigit() else None

    return InpxRecord(
        file_id=file_id,
        lib_id=lib_id,
        title=title,
        authors=authors,
        genres=genres,
        series_name=series_name,
        series_position=series_position,
        language=language,
        keywords=keywords,
        date_text=date_text,
        publication_year=extract_year(date_text),
        extension=extension.lower() if extension else None,
        size_bytes=size_bytes,
        source_inpx=source_inpx,
    )


def parse_inpx_authors(value: str) -> list[dict[str, str]]:
    authors: list[dict[str, str]] = []
    seen: set[str] = set()
    for chunk in value.replace(";", ":").split(":"):
        display_name = _format_inpx_person(chunk)
        if display_name is None:
            continue
        key = display_name.casefold()
        if key in seen:
            continue
        seen.add(key)
        authors.append({"displayName": display_name, "role": "author"})
    return authors


def parse_inpx_genres(
    value: str,
    genre_labels: dict[str, str] | None = None,
) -> list[dict[str, str | None]]:
    labels = genre_labels or {}
    genres: list[dict[str, str | None]] = []
    seen: set[str] = set()
    for chunk in value.replace(";", ":").replace(",", ":").split(":"):
        code = normalize_text(chunk)
        if not code:
            continue
        key = code.casefold()
        if key in seen:
            continue
        seen.add(key)
        genres.append({"code": code, "label": labels.get(key) or code})
    return genres


def parse_inpx_keywords(value: str) -> list[str]:
    keywords: list[str] = []
    seen: set[str] = set()
    for chunk in value.replace(";", ",").replace(":", ",").split(","):
        keyword = normalize_text(chunk)
        if not keyword:
            continue
        key = keyword.casefold()
        if key in seen:
            continue
        seen.add(key)
        keywords.append(keyword)
    return keywords


def _format_inpx_person(value: str) -> str | None:
    cleaned = value.strip().strip(",")
    if not cleaned:
        return None
    if "," in cleaned:
        parts = [normalize_text(part) for part in cleaned.split(",") if normalize_text(part)]
        if not parts:
            return None
        last_name = parts[0]
        given = " ".join(parts[1:])
        return normalize_text(f"{given} {last_name}".strip())
    return normalize_text(cleaned)


def _split_inp_fields(line: str) -> list[str]:
    parts = line.split(INP_FIELD_SEPARATOR)
    if len(parts) >= 6:
        return parts
    if ";" in line:
        semi_parts = line.split(";")
        if len(semi_parts) >= 6:
            return semi_parts
    return parts


def _is_deleted_flag(value: str | None) -> bool:
    if value is None:
        return False
    return value.strip().casefold() in {"1", "true", "yes", "*", "del"}


def _line_is_deleted(raw_line: str, field_names: tuple[str, ...]) -> bool:
    values = _split_inp_fields(raw_line.strip())
    if "DEL" not in field_names:
        return False
    index = field_names.index("DEL")
    if index >= len(values):
        return False
    return _is_deleted_flag(values[index])


def _index_record(catalog: InpxCatalog, record: InpxRecord) -> None:
    keys = {record.file_id.casefold()}
    if record.lib_id:
        keys.add(record.lib_id.casefold())
    extension = record.extension or "fb2"
    dotted_ext = extension if extension.startswith(".") else f".{extension}"
    keys.add(f"{record.file_id.casefold()}{dotted_ext}")
    if record.lib_id:
        keys.add(f"{record.lib_id.casefold()}{dotted_ext}")
    for key in keys:
        catalog.records_by_key[key] = record
    catalog.record_count += 1


def _lookup_keys_for_discovered_file(file_path: DiscoveredFile) -> list[str]:
    keys: list[str] = []
    seen: set[str] = set()

    def add(value: str | None) -> None:
        if not value:
            return
        folded = value.casefold()
        if folded in seen:
            return
        seen.add(folded)
        keys.append(folded)

    add(file_path.stem)
    add(file_path.file_name)
    member_path = file_path.archive_member_path
    if member_path:
        member = Path(member_path.replace("\\", "/"))
        add(member.stem)
        add(member.name)
    return keys


def _inpx_identifiers(record: InpxRecord) -> list[dict[str, str]]:
    identifiers: list[dict[str, str]] = []
    if record.lib_id:
        identifiers.append({"scheme": "flibusta-libid", "value": record.lib_id})
    if record.file_id and record.file_id != record.lib_id:
        identifiers.append({"scheme": "flibusta-file", "value": record.file_id})
    return identifiers


def _decode_inpx_text(payload: bytes) -> str:
    for encoding in TEXT_ENCODINGS:
        try:
            return payload.decode(encoding)
        except UnicodeDecodeError:
            continue
    return payload.decode("cp1251", errors="replace")


def existing_metadata_has_inpx(raw_metadata: dict[str, Any] | None) -> bool:
    if not isinstance(raw_metadata, dict):
        return False
    if raw_metadata.get("catalogSource") == "inpx":
        return True
    bibliographic = raw_metadata.get("bibliographic")
    return isinstance(bibliographic, dict) and bibliographic.get("catalogSource") == "inpx"
