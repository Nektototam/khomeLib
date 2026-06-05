from __future__ import annotations

from dataclasses import dataclass
from html import escape
from pathlib import Path

from app.models.content_file import ContentFile
from app.services import content_files as content_files_service
from app.services.ingestion._models import DiscoveredFile
from app.services.ingestion.archive import resolve_content_file_archive_reference
from app.services.ingestion.extractors import parse_fb2_tree


@dataclass(slots=True)
class RichReaderDocument:
    mime_type: str
    html: str


def render_rich_reader_document(content_file: ContentFile | None) -> RichReaderDocument | None:
    if content_file is None:
        return None

    source_format = (content_file.media_format or "").casefold()
    if source_format != "fb2":
        return None

    discovered = _to_discovered_file(content_file)
    if discovered is None:
        return None

    tree = parse_fb2_tree(discovered)
    if tree is None:
        return None

    root = tree.getroot()
    bodies = [
        body
        for body in root.findall("./{*}body")
        if (body.attrib.get("name") or "").casefold() not in {"notes", "comments"}
    ]
    if not bodies:
        bodies = root.findall(".//{*}body")

    section_counter = [0]
    rendered_bodies = [
        _render_body(body, section_counter)
        for body in bodies
    ]
    html = "".join(fragment for fragment in rendered_bodies if fragment).strip()
    if not html:
        return None

    return RichReaderDocument(mime_type="text/html", html=html)


def _to_discovered_file(content_file: ContentFile) -> DiscoveredFile | None:
    download_target = content_files_service.resolve_download_target(content_file)
    if download_target is None:
        return None

    source_path = download_target.path

    archive_relative_path, archive_member_path = resolve_content_file_archive_reference(
        content_file
    )
    if download_target.kind == "archive-member" and download_target.member_path:
        archive_member_path = download_target.member_path

    stem_source = (
        archive_member_path
        if isinstance(archive_member_path, str)
        else content_file.file_name
    )
    return DiscoveredFile(
        source_path=source_path,
        relative_path=content_file.relative_path,
        file_name=content_file.file_name,
        suffix=(content_file.extension or "").lower(),
        stem=Path(stem_source).stem,
        archive_relative_path=(
            archive_relative_path if isinstance(archive_relative_path, str) else None
        ),
        archive_member_path=(
            archive_member_path if isinstance(archive_member_path, str) else None
        ),
    )


def _render_body(body, section_counter: list[int]) -> str:
    content = "".join(
        _render_block(child, depth=1, section_counter=section_counter)
        for child in body
    )
    if not content.strip():
        return ""
    return f'<div class="fb2-body">{content}</div>'


def _render_block(node, *, depth: int, section_counter: list[int]) -> str:
    name = _local_name(node.tag)

    if name == "section":
        return _render_section(node, depth=depth, section_counter=section_counter)
    if name == "title":
        return _render_title(node, depth=depth)
    if name == "subtitle":
        text = _render_inline(node).strip()
        if not text:
            return ""
        level = min(depth + 2, 6)
        return f'<h{level} class="fb2-subtitle">{text}</h{level}>'
    if name == "p":
        text = _render_inline(node).strip()
        return f"<p>{text}</p>" if text else ""
    if name in {"epigraph", "cite"}:
        content = "".join(
            _render_block(
                child,
                depth=depth + 1,
                section_counter=section_counter,
            )
            for child in node
        )
        return f'<blockquote class="fb2-quote">{content}</blockquote>' if content.strip() else ""
    if name == "poem":
        content = "".join(
            _render_block(
                child,
                depth=depth + 1,
                section_counter=section_counter,
            )
            for child in node
        )
        return f'<div class="fb2-poem">{content}</div>' if content.strip() else ""
    if name == "stanza":
        content = "".join(
            _render_block(
                child,
                depth=depth + 1,
                section_counter=section_counter,
            )
            for child in node
        )
        return f'<div class="fb2-stanza">{content}</div>' if content.strip() else ""
    if name == "v":
        text = _render_inline(node).strip()
        return f'<p class="fb2-line">{text}</p>' if text else ""
    if name == "text-author":
        text = _render_inline(node).strip()
        return f'<p class="fb2-attribution">{text}</p>' if text else ""
    if name == "empty-line":
        return '<div class="fb2-spacer" aria-hidden="true"></div>'
    if name == "image":
        return ""

    content = "".join(
        _render_block(child, depth=depth, section_counter=section_counter)
        for child in node
    )
    return content


def _render_section(node, *, depth: int, section_counter: list[int]) -> str:
    title_node = next((child for child in node if _local_name(child.tag) == "title"), None)
    title_html = _render_title(title_node, depth=depth) if title_node is not None else ""

    body_parts = [
        _render_block(child, depth=depth + 1, section_counter=section_counter)
        for child in node
        if _local_name(child.tag) != "title"
    ]
    body_html = "".join(part for part in body_parts if part)

    if not title_html and not body_html.strip():
        return ""

    section_counter[0] += 1
    section_id = f"fb2-section-{section_counter[0]}"
    return (
        f'<section id="{section_id}" class="fb2-section fb2-depth-{depth}">'
        f"{title_html}{body_html}"
        "</section>"
    )


def _render_title(node, *, depth: int) -> str:
    if node is None:
        return ""

    parts = []
    for child in node:
        if _local_name(child.tag) == "p":
            text = _render_inline(child).strip()
            if text:
                parts.append(text)

    if not parts:
        text = _render_inline(node).strip()
        if text:
            parts.append(text)

    if not parts:
        return ""

    level = min(depth + 1, 6)
    title_text = "<br />".join(parts)
    return f'<h{level} class="fb2-title">{title_text}</h{level}>'


def _render_inline(node) -> str:
    parts: list[str] = []
    if node.text:
        parts.append(escape(node.text))

    for child in node:
        name = _local_name(child.tag)
        child_content = _render_inline(child)
        if name == "strong":
            parts.append(f"<strong>{child_content}</strong>")
        elif name == "emphasis":
            parts.append(f"<em>{child_content}</em>")
        elif name == "strikethrough":
            parts.append(f"<s>{child_content}</s>")
        elif name == "sub":
            parts.append(f"<sub>{child_content}</sub>")
        elif name == "sup":
            parts.append(f"<sup>{child_content}</sup>")
        elif name == "code":
            parts.append(f"<code>{child_content}</code>")
        elif name == "empty-line":
            parts.append("<br />")
        elif name == "image":
            parts.append("")
        else:
            parts.append(child_content)

        if child.tail:
            parts.append(escape(child.tail))

    return "".join(parts)


def _local_name(tag: str) -> str:
    return tag.rsplit("}", maxsplit=1)[-1]