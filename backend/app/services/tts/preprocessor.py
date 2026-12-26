from __future__ import annotations

import logging
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from lxml import etree
from lxml import html as lxml_html
from razdel import sentenize
from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.user_account import UserAccount
from app.services import content_files as content_files_service
from app.services import content_items as content_items_service
from app.services import personal_content
from app.services import reader as reader_service
from app.services.ingestion._models import DiscoveredFile
from app.services.ingestion.archive import resolve_content_file_archive_reference
from app.services.ingestion.extractors import (
    MAX_INGEST_FILE_BYTES,
    decode_text_bytes,
    parse_fb2_tree,
    parse_xml_bytes,
)

logger = logging.getLogger(__name__)

MAX_TTS_CHUNK_UTF8_BYTES = 4500
# Chirp 3 HD rejects single sentences that run too long even when total input is < 5000 bytes.
MAX_SINGLE_SENTENCE_UTF8_BYTES = 700
MAX_CHAPTER_CHARS = 30_000
VIRTUAL_CHAPTER_TARGET_CHARS = 25_000

_ZERO_WIDTH_RE = re.compile(r"[\u200b\u200c\u200d\u2060\ufeff\u00ad]")
_URL_RE = re.compile(r"\b(?:https?://|www\.)\S+", re.IGNORECASE)
_FOOTNOTE_MARKER_RE = re.compile(r"\[\s*(?:\d{1,4}|[*†‡§]+)\s*\]")
_DECORATIVE_DIVIDER_RE = re.compile(r"(?:\*{2,}|={2,}|-{3,}|_{3,}|~{3,}|•\s*•\s*•)")
_PAGE_MARKER_LINE_RE = re.compile(
    r"^\s*(?:[-–—]\s*\d{1,5}\s*[-–—]|(?:стр\.?|page|p\.?|с\.?)\s*\d{1,5}|\d{1,5})\s*$",
    re.IGNORECASE,
)
_CYRILLIC_RE = re.compile(r"[а-яА-ЯёЁ]")
_CLAUSE_SPLIT_RE = re.compile(r"(?<=[;:,.—–])\s+")
_HEADING_LINE_RE = re.compile(
    r"^(?:глава|часть|раздел|chapter|part|section|cap[ií]tulo|kapitel|пролог|эпилог|введение|заключение)\b",
    re.IGNORECASE,
)
_NON_CONTENT_HTML_TAGS = ("script", "style", "noscript", "sup")

_LANGUAGE_MAP: dict[str, str] = {
    "ru": "ru-RU",
    "rus": "ru-RU",
    "ru-ru": "ru-RU",
    "russian": "ru-RU",
    "en": "en-US",
    "eng": "en-US",
    "en-us": "en-US",
    "en-gb": "en-US",
    "english": "en-US",
    "es": "es-ES",
    "spa": "es-ES",
    "es-es": "es-ES",
    "spanish": "es-ES",
    "de": "de-DE",
    "deu": "de-DE",
    "ger": "de-DE",
    "de-de": "de-DE",
    "german": "de-DE",
}


@dataclass(frozen=True, slots=True)
class ParagraphBlock:
    paragraph_idx: int
    text: str
    is_heading: bool = False


@dataclass(frozen=True, slots=True)
class ChapterContent:
    chapter_idx: int
    title: str
    paragraphs: list[ParagraphBlock]

    @property
    def char_count(self) -> int:
        return sum(len(paragraph.text) for paragraph in self.paragraphs)


@dataclass(frozen=True, slots=True)
class PreparedParagraph:
    paragraph_idx: int
    is_heading: bool
    chunks: list[str]


@dataclass(frozen=True, slots=True)
class BookChaptersResult:
    language: str
    chapters: list[ChapterContent]


@dataclass(frozen=True, slots=True)
class LocatedTtsPosition:
    chapter_idx: int
    paragraph_idx: int
    chapter_fraction: float
    match_strategy: Literal["excerpt", "toc_label", "fraction", "default"]


def _normalize_match_text(value: str) -> str:
    return re.sub(r"[^\wа-яА-ЯёЁ]+", " ", value.casefold()).strip()


def _build_chapter_spans(chapters: list[ChapterContent]) -> tuple[int, list[tuple[int, int, int]]]:
    spans: list[tuple[int, int, int]] = []
    cursor = 0
    for chapter in chapters:
        length = max(1, chapter.char_count)
        spans.append((cursor, cursor + length, length))
        cursor += length
    return max(1, cursor), spans


def _estimate_paragraph_in_chapter(
    chapter: ChapterContent,
    chapter_fraction: float,
) -> int:
    if not chapter.paragraphs:
        return 0
    clamped = max(0.0, min(1.0, chapter_fraction))
    target_chars = clamped * max(1, chapter.char_count)
    acc = 0
    for paragraph in chapter.paragraphs:
        acc += len(paragraph.text)
        if acc >= target_chars:
            return paragraph.paragraph_idx
    return chapter.paragraphs[-1].paragraph_idx


def locate_in_chapters(
    chapters: list[ChapterContent],
    *,
    excerpt: str | None = None,
    toc_label: str | None = None,
    fraction: float | None = None,
) -> LocatedTtsPosition:
    """Resolve current reader excerpt / TOC label / fraction to (chapter_idx, paragraph_idx)."""
    if not chapters:
        return LocatedTtsPosition(0, 0, 0.0, "default")

    total_chars, spans = _build_chapter_spans(chapters)
    norm_toc = _normalize_match_text(toc_label) if toc_label else ""
    safe_frac = max(0.0, min(1.0, fraction)) if fraction is not None else None

    def _chapter_frac(ch_idx: int, p_idx: int) -> float:
        chapter = chapters[ch_idx]
        if chapter.char_count <= 0:
            return 0.0
        before = 0
        for p in chapter.paragraphs:
            if p.paragraph_idx == p_idx:
                return max(0.0, min(1.0, before / chapter.char_count))
            before += len(p.text)
        return 0.0

    # Strategy 1: match cleaned excerpt text against chapter paragraphs.
    if excerpt:
        cleaned_excerpt = clean_text_for_speech(excerpt)
        norm_excerpt = _normalize_match_text(cleaned_excerpt)
        needles: list[str] = []
        if norm_excerpt:
            if len(norm_excerpt) >= 12:
                needles.append(norm_excerpt[:120].strip())
            if len(norm_excerpt) > 60:
                needles.append(norm_excerpt[:60].strip())
            words = norm_excerpt.split()
            if len(words) >= 6:
                phrase = " ".join(words[:6])
                if len(phrase) >= 18:
                    needles.append(phrase)
        deduped_needles = list(dict.fromkeys(n for n in needles if n))

        for needle in deduped_needles:
            matches: list[tuple[int, int, float]] = []
            for ch_idx, chapter in enumerate(chapters):
                start, _, ch_len = spans[ch_idx]
                for paragraph in chapter.paragraphs:
                    norm_para = _normalize_match_text(paragraph.text)
                    if needle in norm_para:
                        local_f = _chapter_frac(ch_idx, paragraph.paragraph_idx)
                        approx_frac = (start + (ch_len * local_f)) / total_chars
                        matches.append((ch_idx, paragraph.paragraph_idx, approx_frac))
            if matches:
                if len(matches) == 1:
                    ch_idx, p_idx, _ = matches[0]
                    return LocatedTtsPosition(
                        ch_idx,
                        p_idx,
                        _chapter_frac(ch_idx, p_idx),
                        "excerpt",
                    )

                def _score_match(item: tuple[int, int, float]) -> tuple[int, float]:
                    ch_idx, _, approx_frac = item
                    toc_bonus = (
                        0
                        if norm_toc and norm_toc in _normalize_match_text(chapters[ch_idx].title)
                        else 1
                    )
                    dist = abs(approx_frac - safe_frac) if safe_frac is not None else 0.0
                    return (toc_bonus, dist)

                best_ch, best_p, _ = min(matches, key=_score_match)
                return LocatedTtsPosition(
                    best_ch,
                    best_p,
                    _chapter_frac(best_ch, best_p),
                    "excerpt",
                )

    # Strategy 2: match TOC label against chapter titles.
    if norm_toc:
        toc_matches: list[int] = []
        for ch_idx, chapter in enumerate(chapters):
            norm_title = _normalize_match_text(chapter.title)
            if not norm_title:
                continue
            if norm_toc == norm_title or norm_toc in norm_title or norm_title in norm_toc:
                toc_matches.append(ch_idx)
        if toc_matches:
            if len(toc_matches) == 1 or safe_frac is None:
                best_ch = toc_matches[0]
            else:
                def _toc_dist(ch_idx: int) -> float:
                    start, end, _ = spans[ch_idx]
                    mid = (start + end) / 2.0 / total_chars
                    return abs(mid - safe_frac)

                best_ch = min(toc_matches, key=_toc_dist)

            start, end, ch_len = spans[best_ch]
            if safe_frac is not None:
                ch_start_f = start / total_chars
                ch_end_f = end / total_chars
                local_f = (
                    (safe_frac - ch_start_f) / max(1e-6, ch_end_f - ch_start_f)
                    if ch_start_f <= safe_frac <= ch_end_f
                    else 0.0
                )
            else:
                local_f = 0.0
            p_idx = _estimate_paragraph_in_chapter(chapters[best_ch], local_f)
            return LocatedTtsPosition(best_ch, p_idx, max(0.0, min(1.0, local_f)), "toc_label")

    # Strategy 3: map book-level fraction onto cumulative chapter/paragraph char offsets.
    if safe_frac is not None and safe_frac > 0.0:
        target_offset = safe_frac * total_chars
        for ch_idx, (start, end, ch_len) in enumerate(spans):
            if target_offset <= end or ch_idx == len(spans) - 1:
                local_f = max(0.0, min(1.0, (target_offset - start) / max(1, ch_len)))
                p_idx = _estimate_paragraph_in_chapter(chapters[ch_idx], local_f)
                return LocatedTtsPosition(ch_idx, p_idx, local_f, "fraction")

    return LocatedTtsPosition(0, 0, 0.0, "default")


def normalize_tts_language(raw_language: str | None, sample_text: str = "") -> str:
    if raw_language:
        cleaned = raw_language.strip().replace("_", "-").casefold()
        if cleaned in _LANGUAGE_MAP:
            return _LANGUAGE_MAP[cleaned]
        prefix = cleaned.split("-", 1)[0]
        if prefix in _LANGUAGE_MAP:
            return _LANGUAGE_MAP[prefix]
    if sample_text and _CYRILLIC_RE.search(sample_text[:4000]):
        return "ru-RU"
    return "en-US"


def clean_text_for_speech(text: str) -> str:
    if not text:
        return ""
    value = _ZERO_WIDTH_RE.sub("", text)
    if _PAGE_MARKER_LINE_RE.fullmatch(value):
        return ""
    value = _URL_RE.sub("", value)
    value = _FOOTNOTE_MARKER_RE.sub("", value)
    value = _DECORATIVE_DIVIDER_RE.sub(" ", value)
    value = re.sub(r"[*_`#~|<>]+", " ", value)
    value = " ".join(value.split())
    if not value or _PAGE_MARKER_LINE_RE.fullmatch(value):
        return ""
    if not any(ch.isalnum() for ch in value):
        return ""
    return value


def _utf8_len(text: str) -> int:
    return len(text.encode("utf-8"))


def _split_hard_utf8(text: str, max_bytes: int) -> list[str]:
    chunks: list[str] = []
    current_chars: list[str] = []
    current_bytes = 0
    for ch in text:
        ch_bytes = _utf8_len(ch)
        if current_bytes + ch_bytes > max_bytes and current_chars:
            part = "".join(current_chars).strip()
            if part:
                chunks.append(part)
            current_chars = [ch]
            current_bytes = ch_bytes
        else:
            current_chars.append(ch)
            current_bytes += ch_bytes
    if current_chars:
        part = "".join(current_chars).strip()
        if part:
            chunks.append(part)
    return chunks


def _pack_units(units: list[str], max_bytes: int) -> list[str]:
    packed: list[str] = []
    current = ""
    for raw_unit in units:
        unit = raw_unit.strip()
        if not unit:
            continue
        if _utf8_len(unit) > max_bytes:
            if current:
                packed.append(current)
                current = ""
            packed.extend(_split_oversized_unit(unit, max_bytes))
            continue
        candidate = f"{current} {unit}" if current else unit
        if _utf8_len(candidate) <= max_bytes:
            current = candidate
        else:
            if current:
                packed.append(current)
            current = unit
    if current:
        packed.append(current)
    return packed


def _split_oversized_unit(text: str, max_bytes: int) -> list[str]:
    clauses = [part.strip() for part in _CLAUSE_SPLIT_RE.split(text) if part.strip()]
    if len(clauses) > 1:
        result: list[str] = []
        current = ""
        for clause in clauses:
            if _utf8_len(clause) > max_bytes:
                if current:
                    result.append(current)
                    current = ""
                result.extend(_split_by_words(clause, max_bytes))
                continue
            candidate = f"{current} {clause}" if current else clause
            if _utf8_len(candidate) <= max_bytes:
                current = candidate
            else:
                if current:
                    result.append(current)
                current = clause
        if current:
            result.append(current)
        return result
    return _split_by_words(text, max_bytes)


def _split_by_words(text: str, max_bytes: int) -> list[str]:
    words = text.split()
    if len(words) <= 1:
        return _split_hard_utf8(text, max_bytes)
    chunks: list[str] = []
    current = ""
    for word in words:
        if _utf8_len(word) > max_bytes:
            if current:
                chunks.append(current)
                current = ""
            chunks.extend(_split_hard_utf8(word, max_bytes))
            continue
        candidate = f"{current} {word}" if current else word
        if _utf8_len(candidate) <= max_bytes:
            current = candidate
        else:
            if current:
                chunks.append(current)
            current = word
    if current:
        chunks.append(current)
    return chunks


def split_text_into_chunks(text: str, max_bytes: int = MAX_TTS_CHUNK_UTF8_BYTES) -> list[str]:
    cleaned = clean_text_for_speech(text)
    if not cleaned:
        return []
    sentence_limit = min(max_bytes, MAX_SINGLE_SENTENCE_UTF8_BYTES)
    sentences = [item.text.strip() for item in sentenize(cleaned) if item.text.strip()]
    if not sentences:
        sentences = [cleaned]
    result: list[str] = []
    pending_sentences: list[str] = []
    for sentence in sentences:
        if _utf8_len(sentence) > sentence_limit:
            if pending_sentences:
                result.extend(_pack_units(pending_sentences, max_bytes))
                pending_sentences = []
            # Keep split pieces of an oversized sentence in separate chunks so Google
            # Chirp 3 HD does not receive them concatenated without sentence punctuation.
            result.extend(_split_oversized_unit(sentence, sentence_limit))
        else:
            pending_sentences.append(sentence)
    if pending_sentences:
        result.extend(_pack_units(pending_sentences, max_bytes))
    return result


def prepare_chapter_paragraphs(
    paragraphs: list[ParagraphBlock],
    max_bytes: int = MAX_TTS_CHUNK_UTF8_BYTES,
) -> list[PreparedParagraph]:
    prepared: list[PreparedParagraph] = []
    for paragraph in paragraphs:
        chunks = split_text_into_chunks(paragraph.text, max_bytes=max_bytes)
        if chunks:
            prepared.append(
                PreparedParagraph(
                    paragraph_idx=paragraph.paragraph_idx,
                    is_heading=paragraph.is_heading,
                    chunks=chunks,
                )
            )
    return prepared


def _xml_local_name(tag: Any) -> str:
    if not isinstance(tag, str):
        return ""
    if "}" in tag:
        return tag.rsplit("}", 1)[1].lower()
    return tag.lower()


def _element_text(element: Any) -> str:
    return " ".join(part.strip() for part in element.itertext() if part and part.strip())


def _split_oversized_chapters(
    raw_chapters: list[tuple[str, list[tuple[str, bool]]]],
    *,
    max_chars: int = MAX_CHAPTER_CHARS,
) -> list[ChapterContent]:
    chapters: list[ChapterContent] = []
    for title, raw_paragraphs in raw_chapters:
        cleaned_paragraphs: list[tuple[str, bool]] = []
        for text, is_heading in raw_paragraphs:
            cleaned = clean_text_for_speech(text)
            if cleaned:
                cleaned_paragraphs.append((cleaned, is_heading))
        if not cleaned_paragraphs:
            continue

        total_chars = sum(len(text) for text, _ in cleaned_paragraphs)
        if total_chars <= max_chars:
            chapters.append(
                ChapterContent(
                    chapter_idx=len(chapters),
                    title=title,
                    paragraphs=[
                        ParagraphBlock(paragraph_idx=idx, text=text, is_heading=is_heading)
                        for idx, (text, is_heading) in enumerate(cleaned_paragraphs)
                    ],
                )
            )
            continue

        part_idx = 1
        bucket: list[tuple[str, bool]] = []
        bucket_chars = 0
        for text, is_heading in cleaned_paragraphs:
            if bucket and bucket_chars + len(text) > max_chars:
                chapters.append(
                    ChapterContent(
                        chapter_idx=len(chapters),
                        title=f"{title} (ч. {part_idx})",
                        paragraphs=[
                            ParagraphBlock(paragraph_idx=idx, text=p_text, is_heading=p_heading)
                            for idx, (p_text, p_heading) in enumerate(bucket)
                        ],
                    )
                )
                part_idx += 1
                bucket = []
                bucket_chars = 0
            bucket.append((text, is_heading))
            bucket_chars += len(text)

        if bucket:
            chapters.append(
                ChapterContent(
                    chapter_idx=len(chapters),
                    title=f"{title} (ч. {part_idx})",
                    paragraphs=[
                        ParagraphBlock(paragraph_idx=idx, text=p_text, is_heading=p_heading)
                        for idx, (p_text, p_heading) in enumerate(bucket)
                    ],
                )
            )

    return chapters


def _build_discovered_file(content_file: ContentFile) -> DiscoveredFile | None:
    download_target = content_files_service.resolve_download_target(content_file)
    if download_target is None:
        return None
    extension = (content_file.extension or Path(content_file.file_name).suffix or "").lower()
    archive_relative_path, archive_member_path = resolve_content_file_archive_reference(
        content_file
    )
    if download_target.kind == "archive-member" and download_target.member_path:
        archive_member_path = download_target.member_path
    stem_source = archive_member_path if archive_member_path else content_file.file_name
    return DiscoveredFile(
        source_path=download_target.path,
        relative_path=content_file.relative_path,
        file_name=content_file.file_name,
        suffix=extension,
        stem=Path(stem_source).stem,
        archive_relative_path=archive_relative_path,
        archive_member_path=archive_member_path,
    )


def _extract_fb2_chapters(discovered: DiscoveredFile) -> tuple[str | None, list[ChapterContent]]:
    tree = parse_fb2_tree(discovered)
    if tree is None:
        return None, []
    root = tree.getroot()
    if root is None:
        return None, []

    lang_el = root.find(".//{*}description/{*}title-info/{*}lang")
    raw_language = lang_el.text.strip() if lang_el is not None and lang_el.text else None

    bodies = [
        body
        for body in root.findall("./{*}body")
        if (body.attrib.get("name") or "").strip().lower() != "notes"
    ]
    if not bodies:
        bodies = root.findall("./{*}body")

    raw_chapters: list[tuple[str, list[tuple[str, bool]]]] = []

    def _collect_section(section: Any, fallback_title: str) -> None:
        child_sections = [el for el in section if _xml_local_name(el.tag) == "section"]
        title_parts: list[str] = []
        paragraphs: list[tuple[str, bool]] = []
        for child in section:
            local = _xml_local_name(child.tag)
            if local == "title":
                title_text = _element_text(child)
                if title_text:
                    title_parts.append(title_text)
                    paragraphs.append((title_text, True))
            elif local in {"p", "subtitle"}:
                text = _element_text(child)
                if text:
                    paragraphs.append((text, local == "subtitle"))
            elif local == "poem":
                for verse in child.findall(".//{*}v"):
                    verse_text = _element_text(verse)
                    if verse_text:
                        paragraphs.append((verse_text, False))
            elif local == "epigraph":
                for ep_p in child.findall(".//{*}p"):
                    ep_text = _element_text(ep_p)
                    if ep_text:
                        paragraphs.append((ep_text, False))
            elif local == "cite":
                for cite_p in child.findall(".//{*}p"):
                    cite_text = _element_text(cite_p)
                    if cite_text:
                        paragraphs.append((cite_text, False))

        resolved_title = " — ".join(title_parts) if title_parts else fallback_title
        body_only = [item for item in paragraphs if not item[1]]
        if body_only or not child_sections:
            if paragraphs:
                raw_chapters.append((resolved_title, paragraphs))
        for sub_idx, child_section in enumerate(child_sections, start=1):
            _collect_section(child_section, f"{resolved_title} · {sub_idx}")

    for body_idx, body in enumerate(bodies, start=1):
        sections = [el for el in body if _xml_local_name(el.tag) == "section"]
        body_title_el = next((el for el in body if _xml_local_name(el.tag) == "title"), None)
        body_title = _element_text(body_title_el) if body_title_el is not None else ""
        if sections:
            for sec_idx, section in enumerate(sections, start=1):
                default_title = (
                    f"{body_title} · Глава {sec_idx}" if body_title else f"Глава {sec_idx}"
                )
                _collect_section(section, default_title)
        else:
            paragraphs = [
                (_element_text(el), _xml_local_name(el.tag) == "title")
                for el in body
                if _xml_local_name(el.tag) in {"title", "p", "subtitle"} and _element_text(el)
            ]
            if paragraphs:
                raw_chapters.append((body_title or f"Глава {body_idx}", paragraphs))

    return raw_language, _split_oversized_chapters(raw_chapters)


def _resolve_epub_spine_entries(archive: zipfile.ZipFile) -> tuple[str | None, list[str]]:
    all_names = archive.namelist()
    name_set = set(all_names)
    raw_language: str | None = None
    try:
        container_bytes = archive.read("META-INF/container.xml")
        container_root = parse_xml_bytes(container_bytes).getroot()
        rootfile = container_root.find(".//{*}rootfile")
        opf_path = rootfile.attrib.get("full-path") if rootfile is not None else None
        if opf_path and opf_path in name_set:
            opf_bytes = archive.read(opf_path)
            opf_root = parse_xml_bytes(opf_bytes).getroot()
            lang_el = opf_root.find(".//{*}language")
            raw_language = lang_el.text.strip() if lang_el is not None and lang_el.text else None
            opf_dir = Path(opf_path).parent
            manifest: dict[str, str] = {}
            for item in opf_root.findall(".//{*}manifest/{*}item"):
                item_id = item.attrib.get("id")
                href = item.attrib.get("href")
                if item_id and href:
                    resolved = (opf_dir / href).as_posix()
                    resolved = str(Path(resolved).as_posix()).lstrip("./")
                    # Normalize simple parent segments without touching filesystem
                    parts: list[str] = []
                    for segment in resolved.split("/"):
                        if segment == "..":
                            if parts:
                                parts.pop()
                        elif segment and segment != ".":
                            parts.append(segment)
                    manifest[item_id] = "/".join(parts)

            spine_entries: list[str] = []
            for itemref in opf_root.findall(".//{*}spine/{*}itemref"):
                idref = itemref.attrib.get("idref")
                entry = manifest.get(idref or "")
                if (
                    entry
                    and entry in name_set
                    and entry.lower().endswith((".xhtml", ".html", ".htm"))
                ):
                    spine_entries.append(entry)
            if spine_entries:
                return raw_language, spine_entries
    except (KeyError, OSError, ValueError, zipfile.BadZipFile, etree.XMLSyntaxError) as exc:
        logger.warning("Failed to resolve EPUB spine: %s", exc)

    fallback_entries = sorted(
        name for name in all_names if name.lower().endswith((".xhtml", ".html", ".htm"))
    )
    return raw_language, fallback_entries


def _extract_epub_chapters(discovered: DiscoveredFile) -> tuple[str | None, list[ChapterContent]]:
    raw_chapters: list[tuple[str, list[tuple[str, bool]]]] = []
    raw_language: str | None = None
    try:
        with zipfile.ZipFile(discovered.source_path) as archive:
            raw_language, entries = _resolve_epub_spine_entries(archive)
            remaining_bytes = MAX_INGEST_FILE_BYTES
            for entry_idx, entry_name in enumerate(entries, start=1):
                if remaining_bytes <= 0:
                    break
                info = archive.getinfo(entry_name)
                if info.file_size > remaining_bytes:
                    break
                raw_bytes = archive.read(entry_name)
                remaining_bytes -= len(raw_bytes)
                decoded, _ = decode_text_bytes(raw_bytes)
                try:
                    document = lxml_html.fromstring(decoded)
                except (etree.ParserError, etree.XMLSyntaxError, ValueError):
                    continue

                for tag in _NON_CONTENT_HTML_TAGS:
                    for element in document.xpath(f".//{tag}"):
                        element.drop_tree()

                body = document.find(".//body")
                scope = body if body is not None else document
                blocks: list[tuple[str, bool]] = []
                title: str | None = None
                for el in scope.iter():
                    local = _xml_local_name(el.tag)
                    if local in {"h1", "h2", "h3", "h4", "h5", "h6"}:
                        text = _element_text(el)
                        if text:
                            if title is None:
                                title = text
                            blocks.append((text, True))
                    elif local in {"p", "li", "blockquote"}:
                        # Avoid duplicating nested paragraphs inside blockquote/li.
                        if any(
                            _xml_local_name(desc.tag) in {"p", "blockquote"}
                            for desc in el.iterdescendants()
                        ):
                            continue
                        text = _element_text(el)
                        if text:
                            blocks.append((text, False))

                if blocks:
                    raw_chapters.append((title or f"Глава {entry_idx}", blocks))
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        logger.warning("Failed to extract EPUB chapters: %s", exc)
        return raw_language, []

    return raw_language, _split_oversized_chapters(raw_chapters)


def _extract_plain_text_chapters(full_text: str) -> list[ChapterContent]:
    raw_blocks = [part.strip() for part in re.split(r"\n{2,}", full_text) if part.strip()]
    if len(raw_blocks) <= 1 and "\n" in full_text:
        raw_blocks = [part.strip() for part in full_text.splitlines() if part.strip()]
    if len(raw_blocks) == 1 and len(raw_blocks[0]) > 1500:
        sentences = [item.text.strip() for item in sentenize(raw_blocks[0]) if item.text.strip()]
        grouped: list[str] = []
        current = ""
        for sentence in sentences:
            if current and len(current) + len(sentence) + 1 > 600:
                grouped.append(current)
                current = sentence
            else:
                current = f"{current} {sentence}" if current else sentence
        if current:
            grouped.append(current)
        if grouped:
            raw_blocks = grouped

    raw_chapters: list[tuple[str, list[tuple[str, bool]]]] = []
    current_title = "Глава 1"
    current_paragraphs: list[tuple[str, bool]] = []
    current_chars = 0

    for block in raw_blocks:
        cleaned = clean_text_for_speech(block)
        if not cleaned:
            continue
        is_heading = len(cleaned) <= 120 and bool(_HEADING_LINE_RE.match(cleaned))
        if is_heading and current_paragraphs:
            raw_chapters.append((current_title, current_paragraphs))
            current_title = cleaned
            current_paragraphs = [(cleaned, True)]
            current_chars = len(cleaned)
            continue
        if is_heading and not current_paragraphs:
            current_title = cleaned
            current_paragraphs.append((cleaned, True))
            current_chars = len(cleaned)
            continue
        if current_paragraphs and current_chars + len(cleaned) > VIRTUAL_CHAPTER_TARGET_CHARS:
            raw_chapters.append((current_title, current_paragraphs))
            current_title = f"Глава {len(raw_chapters) + 1}"
            current_paragraphs = []
            current_chars = 0
        current_paragraphs.append((cleaned, False))
        current_chars += len(cleaned)

    if current_paragraphs:
        raw_chapters.append((current_title, current_paragraphs))

    return _split_oversized_chapters(raw_chapters)


def extract_book_chapters(
    db: Session,
    *,
    user: UserAccount,
    content_item: ContentItem,
) -> BookChaptersResult:
    source_file = content_items_service.get_primary_file(content_item)
    preferred_text = reader_service.get_preferred_content_text(content_item, source_file)

    detected_language: str | None = (
        content_item.language
        or (preferred_text.language if preferred_text is not None else None)
    )
    chapters: list[ChapterContent] = []

    if source_file is not None:
        extension = (source_file.extension or Path(source_file.file_name).suffix or "").lower()
        discovered = _build_discovered_file(source_file)
        if discovered is not None and extension == ".fb2":
            fb2_lang, chapters = _extract_fb2_chapters(discovered)
            detected_language = fb2_lang or detected_language
        elif discovered is not None and extension == ".epub" and not discovered.is_archive_member:
            epub_lang, chapters = _extract_epub_chapters(discovered)
            detected_language = epub_lang or detected_language

    sample_text = ""
    if not chapters:
        personal_copy = personal_content.ensure_personal_copy(
            db,
            user=user,
            content_item=content_item,
            source_file=source_file,
            preferred_text=preferred_text,
        )
        full_text = personal_content.read_personal_copy_text(personal_copy)
        if personal_copy is not None and personal_copy.language:
            detected_language = personal_copy.language
        sample_text = full_text[:4000]
        if full_text.strip():
            chapters = _extract_plain_text_chapters(full_text)
    else:
        sample_text = " ".join(p.text for p in chapters[0].paragraphs[:10])

    resolved_language = normalize_tts_language(detected_language, sample_text)
    return BookChaptersResult(language=resolved_language, chapters=chapters)
