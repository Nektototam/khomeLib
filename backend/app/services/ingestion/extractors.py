"""Format-specific metadata and text extraction logic.

Covers FB2, EPUB, PDF, TXT parsers, encoding detection, XML helpers,
searchable-labels builders, and ingest-event constructors.
"""

from __future__ import annotations

import codecs
import io
import logging
import re
import zipfile
from html import unescape
from pathlib import Path
from typing import Any

from charset_normalizer import from_bytes
from lxml import etree
from lxml import html as lxml_html
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.models.content_file import ContentFile
from app.models.ingest_event import IngestEvent
from app.models.storage_root import StorageRoot
from app.services.ingestion._models import DiscoveredFile, ExtractedMetadata, ExtractedText

logger = logging.getLogger(__name__)

MAX_INGEST_FILE_BYTES = 50 * 1024 * 1024  # 50 MiB safety bound for extractor reads


def _read_bounded_bytes(path: Path, *, max_bytes: int = MAX_INGEST_FILE_BYTES) -> bytes:
    file_size = path.stat().st_size
    if file_size > max_bytes:
        raise ValueError(f"File exceeds ingestion size cap ({file_size} > {max_bytes})")
    with path.open("rb") as handle:
        data = handle.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError(f"File exceeds ingestion size cap (> {max_bytes})")
    return data


def _read_zip_member_bounded(
    archive: zipfile.ZipFile,
    member_name: str,
    *,
    max_bytes: int = MAX_INGEST_FILE_BYTES,
) -> bytes:
    member_info = archive.getinfo(member_name)
    if member_info.file_size > max_bytes:
        raise ValueError(
            f"Archive member {member_name} exceeds size cap ({member_info.file_size} > {max_bytes})"
        )
    with archive.open(member_info, "r") as handle:
        data = handle.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError(f"Archive member {member_name} exceeds size cap (> {max_bytes})")
    return data

# ---------------------------------------------------------------------------
# Encoding constants
# ---------------------------------------------------------------------------

COMMON_TEXT_ENCODINGS = (
    "utf_8_sig",
    "utf_8",
    "cp1251",
    "windows_1251",
    "koi8_r",
    "cp866",
    "utf_16",
    "utf_16_le",
    "utf_16_be",
)
XML_ENCODING_PATTERN = re.compile(
    rb"^\s*<\?xml[^>]*encoding=[\"']\s*([A-Za-z0-9._-]+)\s*[\"']",
    flags=re.IGNORECASE,
)
HTML_META_CHARSET_PATTERN = re.compile(
    rb"<meta[^>]+charset=[\"']?\s*([A-Za-z0-9._-]+)",
    flags=re.IGNORECASE,
)
_XML_DECL_RE = re.compile(r"^\ufeff?\s*<\?xml[^>]+\?>\s*")
_YEAR_RE = re.compile(r"(19|20)\d{2}")
_KEYWORDS_SPLIT_RE = re.compile(r"[,;\n]+")
_NON_CONTENT_HTML_TAGS = ("script", "style", "noscript")
TEXT_ENCODING_ALIASES = {
    "utf8": ("utf_8", "utf_8_sig"),
    "utf_8": ("utf_8", "utf_8_sig"),
    "utf_8_sig": ("utf_8_sig", "utf_8"),
    "windows1251": ("windows_1251", "cp1251"),
    "windows_1251": ("windows_1251", "cp1251"),
    "cp1251": ("cp1251", "windows_1251"),
    "koi8r": ("koi8_r",),
    "koi8_r": ("koi8_r",),
    "cp866": ("cp866",),
    "utf16": ("utf_16", "utf_16_le", "utf_16_be"),
    "utf_16": ("utf_16", "utf_16_le", "utf_16_be"),
    "utf_16_le": ("utf_16_le", "utf_16"),
    "utf_16_be": ("utf_16_be", "utf_16"),
}

# ---------------------------------------------------------------------------
# Metadata size constants
# ---------------------------------------------------------------------------

METADATA_SUMMARY_MAX_CHARS = 4096
SEARCHABLE_METADATA_LABEL_MAX_CHARS = 512
SEARCHABLE_METADATA_TEXT_MAX_CHARS = 8192

# ---------------------------------------------------------------------------
# General utilities
# ---------------------------------------------------------------------------


def summarize_exception(exc: BaseException) -> str:
    message = str(exc).strip()
    if not message:
        return exc.__class__.__name__
    return f"{exc.__class__.__name__}: {message}"


def normalize_text(value: str) -> str:
    if not value:
        return ""
    if "&" in value:
        value = unescape(value)
    return " ".join(value.split())


def strip_markup(value: str) -> str:
    if not value or not value.strip():
        return ""

    if "<" not in value:
        return normalize_text(value)

    try:
        document = lxml_html.fromstring(value)
    except (etree.ParserError, etree.XMLSyntaxError, ValueError):
        return normalize_text(value)

    for tag in _NON_CONTENT_HTML_TAGS:
        for element in document.xpath(f".//{tag}"):
            element.drop_tree()

    return normalize_text(document.text_content())


def estimate_tokens(value: str) -> int:
    return max(1, len(value.split())) if value else 0


def clamp_metadata_text(value: str | None, *, max_chars: int) -> str | None:
    if not isinstance(value, str):
        return None

    normalized = normalize_text(value)
    if not normalized:
        return None
    if len(normalized) <= max_chars:
        return normalized

    truncated = normalized[: max_chars - 1].rstrip()
    return f"{truncated}…" if truncated else normalized[:max_chars]


def infer_content_type(storage_root: StorageRoot, file_path: DiscoveredFile) -> str:
    if storage_root.source_type == "documents" or file_path.suffix.lower() in {".pdf", ".txt"}:
        return "document"
    return "book"


def humanize_title(stem: str) -> str:
    normalized = stem.replace("_", " ").replace("-", " ").strip()
    return normalized.title() if normalized else stem


# ---------------------------------------------------------------------------
# Encoding utilities
# ---------------------------------------------------------------------------


def normalize_encoding_name(value: str | None) -> str | None:
    if not value:
        return None

    normalized = value.strip().strip("\"'").replace("-", "_").casefold()
    return normalized or None


def expand_encoding_aliases(value: str | None) -> list[str]:
    normalized = normalize_encoding_name(value)
    if normalized is None:
        return []

    aliases = TEXT_ENCODING_ALIASES.get(normalized, (normalized,))
    unique_aliases: list[str] = []
    for alias in aliases:
        if alias not in unique_aliases:
            unique_aliases.append(alias)
    return unique_aliases


def extract_declared_encoding(raw_bytes: bytes) -> str | None:
    sample = raw_bytes[:2048]

    xml_match = XML_ENCODING_PATTERN.search(sample)
    if xml_match is not None:
        return normalize_encoding_name(xml_match.group(1).decode("ascii", errors="ignore"))

    html_match = HTML_META_CHARSET_PATTERN.search(sample)
    if html_match is not None:
        return normalize_encoding_name(html_match.group(1).decode("ascii", errors="ignore"))

    return None


def try_decode_bytes(raw_bytes: bytes, encoding: str | None) -> str | None:
    if encoding is None:
        return None

    try:
        codecs.lookup(encoding)
    except LookupError:
        return None

    try:
        return raw_bytes.decode(encoding)
    except UnicodeDecodeError:
        return None


def detect_text_encoding(raw_bytes: bytes, declared_encoding: str | None) -> str | None:
    isolated_encodings = list(
        dict.fromkeys([
            *expand_encoding_aliases(declared_encoding),
            *COMMON_TEXT_ENCODINGS,
        ])
    )
    match = from_bytes(
        raw_bytes,
        cp_isolation=isolated_encodings,
        preemptive_behaviour=True,
    ).best()
    if match is None:
        return None

    return normalize_encoding_name(match.encoding)


def decode_text_bytes(raw_bytes: bytes) -> tuple[str, str | None]:
    declared_encoding = extract_declared_encoding(raw_bytes)
    preferred_encodings = list(
        dict.fromkeys([
            *expand_encoding_aliases(declared_encoding),
            "utf_8_sig",
            "utf_8",
        ])
    )

    for encoding in preferred_encodings:
        decoded = try_decode_bytes(raw_bytes, encoding)
        if decoded is not None:
            return decoded, encoding

    detected_encoding = detect_text_encoding(raw_bytes, declared_encoding)
    detected_aliases = expand_encoding_aliases(detected_encoding)
    for encoding in detected_aliases:
        decoded = try_decode_bytes(raw_bytes, encoding)
        if decoded is not None:
            return decoded, encoding

    fallback_encodings = list(
        dict.fromkeys([
            *COMMON_TEXT_ENCODINGS,
            *expand_encoding_aliases(declared_encoding),
            *detected_aliases,
        ])
    )
    for encoding in fallback_encodings:
        decoded = try_decode_bytes(raw_bytes, encoding)
        if decoded is not None:
            return decoded, encoding

    return raw_bytes.decode("utf-8", errors="replace"), None


# ---------------------------------------------------------------------------
# XML utilities
# ---------------------------------------------------------------------------


def strip_xml_declaration(value: str) -> str:
    return _XML_DECL_RE.sub("", value, count=1)


def _create_xml_parser(*, recover: bool) -> etree.XMLParser:
    return etree.XMLParser(
        resolve_entities=False,
        no_network=True,
        recover=recover,
    )


def parse_xml_bytes(raw_bytes: bytes) -> etree._ElementTree:
    strict_parser = _create_xml_parser(recover=False)
    try:
        root = etree.fromstring(raw_bytes, parser=strict_parser)
        return etree.ElementTree(root)
    except etree.XMLSyntaxError:
        decoded_text, _ = decode_text_bytes(raw_bytes)
        sanitized_text = strip_xml_declaration(decoded_text)
        try:
            root = etree.fromstring(sanitized_text.encode("utf-8"), parser=strict_parser)
            return etree.ElementTree(root)
        except etree.XMLSyntaxError:
            # Flibusta archives contain real-world FB2/OPF files with minor XML syntax defects.
            recovery_parser = _create_xml_parser(recover=True)
            root = etree.fromstring(sanitized_text.encode("utf-8"), parser=recovery_parser)
            if root is None:
                raise
            return etree.ElementTree(root)


def read_text_file_with_detected_encoding(file_path: Path) -> str:
    raw_bytes = file_path.read_bytes()
    decoded_text, _ = decode_text_bytes(raw_bytes)
    return decoded_text


def find_xml_text(
    document: Any,
    query: str,
) -> str | None:
    element = document.find(query)
    if element is None or element.text is None:
        return None
    text = element.text.strip()
    return text or None


# ---------------------------------------------------------------------------
# Numeric helpers
# ---------------------------------------------------------------------------


def extract_year(text: str | None) -> int | None:
    if not text:
        return None
    match = _YEAR_RE.search(text)
    return int(match.group(0)) if match else None


def extract_float(text: str | None) -> float | None:
    if not text:
        return None

    normalized = text.strip().replace(",", ".")
    if not normalized:
        return None

    try:
        return float(normalized)
    except ValueError:
        return None


# ---------------------------------------------------------------------------
# FB2 XML helpers
# ---------------------------------------------------------------------------


def parse_fb2_tree(file_path: DiscoveredFile) -> etree._ElementTree | None:
    try:
        if file_path.archive_member_bytes is not None:
            if len(file_path.archive_member_bytes) > MAX_INGEST_FILE_BYTES:
                raise ValueError("FB2 archive member bytes exceed ingestion size cap")
            return parse_xml_bytes(file_path.archive_member_bytes)
        if file_path.is_archive_member:
            with zipfile.ZipFile(file_path.source_path) as archive:
                content = _read_zip_member_bounded(archive, file_path.archive_member_path or "")
            return parse_xml_bytes(content)
        return parse_xml_bytes(_read_bounded_bytes(file_path.source_path))
    except (etree.XMLSyntaxError, OSError, KeyError, ValueError, zipfile.BadZipFile) as exc:
        logger.warning(
            (
                "Failed to parse FB2 relative_path=%s archive_member=%s "
                "source_path=%s error=%s"
            ),
            file_path.relative_path,
            file_path.archive_member_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return None


def extract_fb2_people(
    tree: Any,
    query: str,
    role: str,
) -> list[dict[str, str]]:
    people: list[dict[str, str]] = []
    for person_element in tree.findall(query):
        display_name = " ".join(
            part
            for part in [
                find_xml_text(person_element, "./{*}first-name"),
                find_xml_text(person_element, "./{*}middle-name"),
                find_xml_text(person_element, "./{*}last-name"),
            ]
            if part
        ).strip() or find_xml_text(person_element, "./{*}nickname")
        if display_name:
            people.append({"displayName": display_name, "role": role})
    return people


def dedupe_contributors(contributors: list[dict[str, str]]) -> list[dict[str, str]]:
    deduped: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for contributor in contributors:
        display_name = contributor.get("displayName", "").strip()
        role = contributor.get("role", "author").strip() or "author"
        key = (display_name.casefold(), role.casefold())
        if not display_name or key in seen:
            continue
        seen.add(key)
        deduped.append({"displayName": display_name, "role": role})
    return deduped


def extract_fb2_genres(
    tree: Any,
) -> list[dict[str, str | None]]:
    genres: list[dict[str, str | None]] = []
    seen: set[tuple[str | None, str]] = set()
    for genre_element in tree.findall(".//{*}title-info/{*}genre"):
        label = normalize_text(
            " ".join(text.strip() for text in genre_element.itertext() if text and text.strip())
        )
        code = genre_element.attrib.get("match") or None
        key = (code.casefold() if isinstance(code, str) else None, label.casefold())
        if not label or key in seen:
            continue
        seen.add(key)
        genres.append({"code": code, "label": label})
    return genres


def extract_fb2_keywords(tree: Any) -> list[str]:
    keywords_text = find_xml_text(tree, ".//{*}title-info/{*}keywords")
    if keywords_text is None:
        return []

    keywords: list[str] = []
    seen: set[str] = set()
    for raw_keyword in _KEYWORDS_SPLIT_RE.split(keywords_text):
        keyword = normalize_text(raw_keyword)
        folded = keyword.casefold()
        if not keyword or folded in seen:
            continue
        seen.add(folded)
        keywords.append(keyword)
    return keywords


def extract_fb2_identifiers(
    tree: Any,
) -> list[dict[str, str]]:
    identifiers: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    isbn = find_xml_text(tree, ".//{*}publish-info/{*}isbn")
    if isbn:
        identifiers.append({"scheme": "isbn", "value": isbn})
        seen.add(("isbn", isbn.casefold()))

    for custom_info in tree.findall(".//{*}custom-info"):
        scheme = (custom_info.attrib.get("info-type") or "custom").strip() or "custom"
        value = normalize_text(
            " ".join(text.strip() for text in custom_info.itertext() if text and text.strip())
        )
        key = (scheme.casefold(), value.casefold())
        if not value or key in seen:
            continue
        seen.add(key)
        identifiers.append({"scheme": scheme, "value": value})

    return identifiers


def extract_fb2_document_info(
    tree: Any,
) -> dict[str, Any]:
    document_info: dict[str, Any] = {}
    program_used = find_xml_text(tree, ".//{*}document-info/{*}program-used")
    if program_used:
        document_info["programUsed"] = program_used

    source_urls = [
        normalize_text(
            " ".join(text.strip() for text in element.itertext() if text and text.strip())
        )
        for element in tree.findall(".//{*}document-info/{*}src-url")
    ]
    source_urls = [value for value in source_urls if value]
    if source_urls:
        document_info["sourceUrls"] = source_urls

    document_id = find_xml_text(tree, ".//{*}document-info/{*}id")
    if document_id:
        document_info["documentId"] = document_id

    version = find_xml_text(tree, ".//{*}document-info/{*}version")
    if version:
        document_info["version"] = version

    return document_info


# ---------------------------------------------------------------------------
# Searchable-labels builders
# ---------------------------------------------------------------------------


def build_searchable_labels(
    *,
    title: str | None,
    summary: str | None,
    annotation: str | None,
    description: str | None,
    raw_metadata: dict[str, Any],
) -> list[str]:
    labels: list[str] = []
    seen: set[str] = set()

    def append_label(value: Any) -> None:
        if not isinstance(value, str):
            return
        normalized = clamp_metadata_text(
            value,
            max_chars=SEARCHABLE_METADATA_LABEL_MAX_CHARS,
        )
        if not normalized:
            return
        folded = normalized.casefold()
        if folded in seen:
            return
        seen.add(folded)
        labels.append(normalized)

    append_label(title)
    append_label(summary)
    append_label(annotation)
    append_label(description)

    bibliographic = raw_metadata.get("bibliographic") if isinstance(raw_metadata, dict) else None
    if isinstance(bibliographic, dict):
        titles = bibliographic.get("titles")
        if isinstance(titles, dict):
            append_label(titles.get("original"))

        contributors = bibliographic.get("contributors")
        if isinstance(contributors, list):
            for contributor in contributors:
                if isinstance(contributor, dict):
                    append_label(contributor.get("displayName"))

        series = bibliographic.get("series")
        if isinstance(series, dict):
            append_label(series.get("name"))

        genres = bibliographic.get("genres")
        if isinstance(genres, list):
            for genre in genres:
                if isinstance(genre, dict):
                    append_label(genre.get("label"))
                    append_label(genre.get("code"))
                else:
                    append_label(genre)

        keywords = bibliographic.get("keywords")
        if isinstance(keywords, list):
            for keyword in keywords:
                append_label(keyword)

        languages = bibliographic.get("languages")
        if isinstance(languages, dict):
            append_label(languages.get("source"))

        append_label(bibliographic.get("publisher"))

        identifiers = bibliographic.get("identifiers")
        if isinstance(identifiers, list):
            for identifier in identifiers:
                if isinstance(identifier, dict):
                    append_label(identifier.get("scheme"))
                    append_label(identifier.get("value"))

    return labels


def build_searchable_metadata_text(
    *,
    title: str | None,
    summary: str | None,
    annotation: str | None,
    description: str | None,
    raw_metadata: dict[str, Any],
) -> str | None:
    labels = build_searchable_labels(
        title=title,
        summary=summary,
        annotation=annotation,
        description=description,
        raw_metadata=raw_metadata,
    )
    if not labels:
        return None
    return clamp_metadata_text(
        "\n".join(labels),
        max_chars=SEARCHABLE_METADATA_TEXT_MAX_CHARS,
    )


# ---------------------------------------------------------------------------
# FB2 extraction
# ---------------------------------------------------------------------------


def extract_fb2_content(file_path: DiscoveredFile) -> tuple[ExtractedMetadata, ExtractedText]:
    tree = parse_fb2_tree(file_path)
    return build_fb2_metadata_from_tree(tree), build_fb2_text_from_tree(tree)


def extract_fb2_metadata(file_path: DiscoveredFile) -> ExtractedMetadata:
    return build_fb2_metadata_from_tree(parse_fb2_tree(file_path))


def build_fb2_metadata_from_tree(
    tree: Any,
) -> ExtractedMetadata:
    if tree is None:
        return ExtractedMetadata(content_type="book")

    root = tree.getroot()
    description = root.find("./{*}description") if root is not None else None
    meta_scope: Any = (
        description if description is not None else tree
    )

    book_title = find_xml_text(meta_scope, ".//{*}book-title")
    annotation_parts: list[str] = []
    for element in meta_scope.findall(".//{*}annotation/{*}p"):
        part = normalize_text(
            " ".join(
                text.strip()
                for text in element.itertext()
                if text and text.strip()
            )
        )
        if part:
            annotation_parts.append(part)
    language = find_xml_text(meta_scope, ".//{*}lang")
    source_language = find_xml_text(meta_scope, ".//{*}src-lang")
    date_text = find_xml_text(meta_scope, ".//{*}date")
    publication_year = extract_year(date_text)
    has_cover = bool(meta_scope.findall(".//{*}coverpage/{*}image"))
    authors = extract_fb2_people(meta_scope, ".//{*}title-info/{*}author", "author")
    translators = extract_fb2_people(meta_scope, ".//{*}title-info/{*}translator", "translator")
    contributors = dedupe_contributors([*authors, *translators])
    original_title = find_xml_text(meta_scope, ".//{*}src-title-info/{*}book-title")
    genres = extract_fb2_genres(meta_scope)
    keywords = extract_fb2_keywords(meta_scope)
    publisher = find_xml_text(meta_scope, ".//{*}publish-info/{*}publisher")
    identifiers = extract_fb2_identifiers(meta_scope)
    document_info = extract_fb2_document_info(meta_scope)

    sequence = meta_scope.find(".//{*}title-info/{*}sequence")
    series_name = sequence.attrib.get("name", "").strip() if sequence is not None else None
    series_position = extract_float(sequence.attrib.get("number")) if sequence is not None else None
    summary = clamp_metadata_text(
        " ".join(annotation_parts) or None,
        max_chars=METADATA_SUMMARY_MAX_CHARS,
    )
    bibliographic_metadata = {
        "titles": {"original": original_title},
        "contributors": contributors,
        "series": {"name": series_name, "position": series_position},
        "genres": genres,
        "keywords": keywords,
        "languages": {
            "current": language,
            "source": source_language,
        },
        "publication": {
            "year": publication_year,
            "rawDate": date_text,
        },
        "publisher": publisher,
        "identifiers": identifiers,
        "documentInfo": document_info,
    }
    bibliographic_metadata["searchableLabels"] = build_searchable_labels(
        title=book_title,
        summary=summary,
        annotation=summary,
        description=None,
        raw_metadata={"bibliographic": bibliographic_metadata},
    )

    return ExtractedMetadata(
        title=book_title,
        summary=summary,
        language=language,
        publication_year=publication_year,
        content_type="book",
        has_cover=has_cover,
        raw_metadata={
            "sourceFormat": "fb2",
            "authors": authors,
            "translators": translators,
            "seriesName": series_name,
            "seriesPosition": series_position,
            "originalTitle": original_title,
            "genres": [genre["label"] for genre in genres if genre.get("label")],
            "keywords": keywords,
            "sourceLanguage": source_language,
            "rawPublicationDate": date_text,
            "publisher": publisher,
            "identifiers": identifiers,
            "bibliographic": bibliographic_metadata,
        },
    )


def extract_fb2_text(file_path: DiscoveredFile) -> ExtractedText:
    return build_fb2_text_from_tree(parse_fb2_tree(file_path))


def build_fb2_text_from_tree(tree: Any) -> ExtractedText:
    if tree is None:
        return ExtractedText(extraction_method="fb2-body")

    root = tree.getroot()
    bodies = root.findall("./{*}body") if root is not None else []
    if not bodies:
        bodies = tree.findall(".//{*}body")

    body_parts = []
    for body in bodies:
        for element in body.findall(".//{*}p"):
            paragraph_text = "".join(element.itertext()).strip()
            if paragraph_text:
                body_parts.append(paragraph_text)
    full_text = normalize_text("\n\n".join(body_parts))
    return ExtractedText(
        full_text=full_text or None,
        extraction_method="fb2-body",
    )


# ---------------------------------------------------------------------------
# EPUB extraction
# ---------------------------------------------------------------------------


def _parse_epub_metadata_from_archive(
    archive: zipfile.ZipFile,
    file_path: DiscoveredFile,
) -> ExtractedMetadata:
    try:
        container_xml = _read_zip_member_bounded(archive, "META-INF/container.xml")
        container_root = parse_xml_bytes(container_xml).getroot()
        rootfile = container_root.find(".//{*}rootfile")
        rootfile_path = rootfile.attrib.get("full-path") if rootfile is not None else None
    except (KeyError, OSError, ValueError, zipfile.BadZipFile, etree.XMLSyntaxError) as exc:
        logger.warning(
            "Failed to read EPUB container relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedMetadata(content_type="book")

    if rootfile_path is None:
        return ExtractedMetadata(content_type="book")

    try:
        package_root = parse_xml_bytes(
            _read_zip_member_bounded(archive, rootfile_path)
        ).getroot()
    except (KeyError, OSError, ValueError, zipfile.BadZipFile, etree.XMLSyntaxError) as exc:
        logger.warning(
            "Failed to parse EPUB package relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedMetadata(content_type="book")

    title = find_xml_text(package_root, ".//{*}title")
    language = find_xml_text(package_root, ".//{*}language")
    summary = clamp_metadata_text(
        find_xml_text(package_root, ".//{*}description"),
        max_chars=METADATA_SUMMARY_MAX_CHARS,
    )
    publication_year = extract_year(find_xml_text(package_root, ".//{*}date"))
    has_cover = any(
        item.attrib.get("properties") == "cover-image" or item.attrib.get("id") == "cover"
        for item in package_root.findall(".//{*}manifest/{*}item")
    )
    return ExtractedMetadata(
        title=title,
        summary=summary,
        language=language,
        publication_year=publication_year,
        content_type="book",
        has_cover=has_cover,
        raw_metadata={"sourceFormat": "epub"},
    )


def _extract_epub_text_from_archive(
    archive: zipfile.ZipFile,
    file_path: DiscoveredFile,
) -> ExtractedText:
    try:
        html_entries = [
            name
            for name in archive.namelist()
            if name.lower().endswith((".xhtml", ".html", ".htm"))
        ]
        html_parts: list[str] = []
        remaining_bytes = MAX_INGEST_FILE_BYTES
        for name in html_entries:
            if remaining_bytes <= 0:
                raise ValueError("EPUB uncompressed HTML exceeds ingestion size cap")
            raw_part = _read_zip_member_bounded(archive, name, max_bytes=remaining_bytes)
            remaining_bytes -= len(raw_part)
            html_parts.append(strip_markup(decode_text_bytes(raw_part)[0]))
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        logger.warning(
            "Failed to extract EPUB text relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedText(extraction_method="epub-html")

    full_text = normalize_text("\n\n".join(part for part in html_parts if part))
    return ExtractedText(
        full_text=full_text or None,
        extraction_method="epub-html",
    )


def extract_epub_metadata(file_path: DiscoveredFile) -> ExtractedMetadata:
    try:
        with zipfile.ZipFile(file_path.source_path) as archive:
            return _parse_epub_metadata_from_archive(archive, file_path)
    except (OSError, zipfile.BadZipFile) as exc:
        logger.warning(
            "Failed to read EPUB container relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedMetadata(content_type="book")


def extract_epub_text(file_path: DiscoveredFile) -> ExtractedText:
    try:
        with zipfile.ZipFile(file_path.source_path) as archive:
            return _extract_epub_text_from_archive(archive, file_path)
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        logger.warning(
            "Failed to extract EPUB text relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedText(extraction_method="epub-html")


def extract_epub_content(file_path: DiscoveredFile) -> tuple[ExtractedMetadata, ExtractedText]:
    try:
        with zipfile.ZipFile(file_path.source_path) as archive:
            metadata = _parse_epub_metadata_from_archive(archive, file_path)
            text = _extract_epub_text_from_archive(archive, file_path)
            return metadata, text
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        logger.warning(
            "Failed to read EPUB relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedMetadata(content_type="book"), ExtractedText(extraction_method="epub-html")


# ---------------------------------------------------------------------------
# PDF extraction (pypdf)
# ---------------------------------------------------------------------------


def _extract_pdf_metadata_from_reader(
    reader: PdfReader,
    file_path: DiscoveredFile,
    storage_root: StorageRoot,
) -> ExtractedMetadata:
    metadata = reader.metadata
    title = normalize_text(str(metadata.title)) if metadata and metadata.title else None
    subject = str(metadata.subject) if metadata and metadata.subject else None
    creation_year: int | None = None
    if metadata is not None:
        creation_date = metadata.creation_date
        if creation_date is not None:
            creation_year = creation_date.year
        elif metadata.creation_date_raw:
            creation_year = extract_year(str(metadata.creation_date_raw))
    return ExtractedMetadata(
        title=title or None,
        summary=clamp_metadata_text(
            subject,
            max_chars=METADATA_SUMMARY_MAX_CHARS,
        ),
        publication_year=creation_year,
        content_type=infer_content_type(storage_root, file_path),
        raw_metadata={"sourceFormat": "pdf"},
    )


def _extract_pdf_text_from_reader(reader: PdfReader) -> ExtractedText:
    page_texts: list[str] = []
    for page in reader.pages:
        extracted = page.extract_text() or ""
        normalized_page = normalize_text(extracted)
        if normalized_page:
            page_texts.append(normalized_page)
    full_text = "\n\n".join(page_texts).strip()
    return ExtractedText(
        full_text=full_text or None,
        extraction_method="pypdf",
        language=None,
    )


def _open_pdf_reader(content: bytes) -> PdfReader:
    return PdfReader(io.BytesIO(content), strict=False)


def extract_pdf_metadata(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedMetadata:
    try:
        content = _read_bounded_bytes(file_path.source_path)
        reader = _open_pdf_reader(content)
        return _extract_pdf_metadata_from_reader(reader, file_path, storage_root)
    except (OSError, ValueError, PdfReadError) as exc:
        logger.warning(
            "Failed to read PDF metadata relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedMetadata(content_type=infer_content_type(storage_root, file_path))


def extract_pdf_text(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedText:
    try:
        content = _read_bounded_bytes(file_path.source_path)
        reader = _open_pdf_reader(content)
        return _extract_pdf_text_from_reader(reader)
    except (OSError, ValueError, PdfReadError) as exc:
        logger.warning(
            "Failed to read PDF text relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedText(extraction_method="pypdf")


def extract_pdf_content(
    file_path: DiscoveredFile,
    storage_root: StorageRoot,
) -> tuple[ExtractedMetadata, ExtractedText]:
    try:
        content = _read_bounded_bytes(file_path.source_path)
        reader = _open_pdf_reader(content)
        return (
            _extract_pdf_metadata_from_reader(reader, file_path, storage_root),
            _extract_pdf_text_from_reader(reader),
        )
    except (OSError, ValueError, PdfReadError) as exc:
        logger.warning(
            "Failed to read PDF relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return (
            ExtractedMetadata(content_type=infer_content_type(storage_root, file_path)),
            ExtractedText(extraction_method="pypdf"),
        )


# ---------------------------------------------------------------------------
# TXT extraction
# ---------------------------------------------------------------------------


def _first_non_empty_line(text: str) -> str | None:
    return next((line.strip() for line in text.splitlines() if line.strip()), None)


def extract_txt_metadata(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedMetadata:
    try:
        first_line = _first_non_empty_line(
            read_text_file_with_detected_encoding(file_path.source_path)
        )
    except OSError as exc:
        logger.warning(
            "Failed to read TXT metadata relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        first_line = None
    return ExtractedMetadata(
        title=first_line,
        content_type=infer_content_type(storage_root, file_path),
        raw_metadata={"sourceFormat": "txt"},
    )


def extract_txt_text(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedText:
    try:
        full_text = read_text_file_with_detected_encoding(file_path.source_path)
    except OSError as exc:
        logger.warning(
            "Failed to read TXT text relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedText(extraction_method="txt-plain")
    normalized = normalize_text(full_text)
    return ExtractedText(
        full_text=normalized or None,
        extraction_method="txt-plain",
        language=None,
    )


def extract_txt_content(
    file_path: DiscoveredFile,
    storage_root: StorageRoot,
) -> tuple[ExtractedMetadata, ExtractedText]:
    try:
        raw_text = read_text_file_with_detected_encoding(file_path.source_path)
    except OSError as exc:
        logger.warning(
            "Failed to read TXT relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return (
            ExtractedMetadata(
                content_type=infer_content_type(storage_root, file_path),
                raw_metadata={"sourceFormat": "txt"},
            ),
            ExtractedText(extraction_method="txt-plain"),
        )

    first_line = _first_non_empty_line(raw_text)
    normalized = normalize_text(raw_text)
    return (
        ExtractedMetadata(
            title=first_line,
            content_type=infer_content_type(storage_root, file_path),
            raw_metadata={"sourceFormat": "txt"},
        ),
        ExtractedText(
            full_text=normalized or None,
            extraction_method="txt-plain",
            language=None,
        ),
    )


# ---------------------------------------------------------------------------
# Dispatcher
# ---------------------------------------------------------------------------


def extract_metadata_and_text(
    file_path: DiscoveredFile,
    storage_root: StorageRoot,
) -> tuple[ExtractedMetadata, ExtractedText]:
    suffix = file_path.suffix.lower()
    if suffix == ".fb2":
        return extract_fb2_content(file_path)
    if suffix == ".epub":
        return extract_epub_content(file_path)
    if suffix == ".pdf" and not file_path.is_archive_member:
        return extract_pdf_content(file_path, storage_root)
    if suffix == ".txt" and not file_path.is_archive_member:
        return extract_txt_content(file_path, storage_root)
    return extract_metadata(file_path, storage_root), extract_text(file_path, storage_root)


def extract_text(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedText:
    suffix = file_path.suffix.lower()
    if suffix == ".fb2":
        return extract_fb2_text(file_path)
    if suffix == ".epub":
        return extract_epub_text(file_path)
    if suffix == ".pdf" and not file_path.is_archive_member:
        return extract_pdf_text(file_path, storage_root)
    if suffix == ".txt" and not file_path.is_archive_member:
        return extract_txt_text(file_path, storage_root)
    return ExtractedText()


def extract_metadata(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedMetadata:
    suffix = file_path.suffix.lower()
    if suffix == ".fb2":
        return extract_fb2_metadata(file_path)
    if suffix == ".epub":
        return extract_epub_metadata(file_path)
    if suffix == ".pdf" and not file_path.is_archive_member:
        return extract_pdf_metadata(file_path, storage_root)
    if suffix == ".txt" and not file_path.is_archive_member:
        return extract_txt_metadata(file_path, storage_root)
    return ExtractedMetadata(content_type=infer_content_type(storage_root, file_path))


# ---------------------------------------------------------------------------
# Ingest event builders
# ---------------------------------------------------------------------------


def build_ingest_summary_event_payload(content_file: ContentFile) -> dict[str, Any]:
    raw_metadata = (
        content_file.raw_metadata_json
        if isinstance(content_file.raw_metadata_json, dict)
        else {}
    )
    content_item = content_file.content_item
    return {
        "relative_path": content_file.relative_path,
        "media_format": content_file.media_format,
        "metadata": {
            "extracted": bool(raw_metadata.get("metadataExtracted")),
            "title": content_item.title,
            "language": content_item.language,
            "publication_year": content_item.publication_year,
        },
        "text": {
            "extracted": bool(raw_metadata.get("textExtracted")),
            "char_count": int(raw_metadata.get("charCount", 0) or 0),
        },
    }


def build_ingest_summary_event(content_file: ContentFile) -> IngestEvent:
    payload_json = build_ingest_summary_event_payload(content_file)
    status = (
        "completed"
        if payload_json["metadata"]["extracted"] and payload_json["text"]["extracted"]
        else "partial"
    )
    return IngestEvent(
        content_file_id=content_file.id,
        event_type="ingest_file",
        status=status,
        payload_json=payload_json,
    )
