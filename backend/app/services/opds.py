from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal
from uuid import UUID
from xml.etree.ElementTree import Element, SubElement, tostring

from fastapi import Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.content_item import ContentItem
from app.services import content_items as content_items_service

ATOM_NS = "http://www.w3.org/2005/Atom"
OPDS_NS = "http://opds-spec.org/2010/catalog"
XML_NS = "http://www.w3.org/XML/1998/namespace"

FeedKind = Literal["navigation", "acquisition"]


def list_recent_items(db: Session, limit: int = 20) -> list[ContentItem]:
    stmt = (
        select(ContentItem)
        .where(ContentItem.is_deleted.is_(False))
        .options(selectinload(ContentItem.content_files))
        .order_by(
            ContentItem.updated_at.desc(),
            ContentItem.created_at.desc(),
            ContentItem.title.asc(),
        )
        .limit(limit)
    )
    return list(db.scalars(stmt))


def search_items(db: Session, query: str, limit: int = 20) -> list[ContentItem]:
    normalized_query = query.strip()
    if not normalized_query:
        return []

    search_pattern = f"%{normalized_query}%"
    stmt = (
        select(ContentItem)
        .where(
            ContentItem.is_deleted.is_(False),
            or_(
                ContentItem.title.ilike(search_pattern),
                ContentItem.summary.ilike(search_pattern),
                ContentItem.annotation.ilike(search_pattern),
                ContentItem.description.ilike(search_pattern),
            ),
        )
        .options(selectinload(ContentItem.content_files))
        .order_by(ContentItem.title.asc())
        .limit(limit)
    )
    return list(db.scalars(stmt))


def get_content_item_for_opds(db: Session, content_item_id: UUID) -> ContentItem | None:
    stmt = (
        select(ContentItem)
        .where(ContentItem.id == content_item_id, ContentItem.is_deleted.is_(False))
        .options(selectinload(ContentItem.content_files))
    )
    return db.scalar(stmt)


def render_root_feed(request: Request) -> str:
    feed = build_feed(
        title="khomeLib OPDS Catalog",
        feed_id=str(request.url_for("opds_root")),
        updated_at=datetime.now(UTC),
        self_href=str(request.url_for("opds_root")),
        kind="navigation",
    )
    add_link(feed, href=str(request.url_for("opds_recent")), rel="subsection", title="Recent")
    add_link(
        feed,
        href=str(request.url_for("opds_navigation_authors")),
        rel="subsection",
        title="Authors",
    )
    add_link(
        feed,
        href=str(request.url_for("opds_navigation_series")),
        rel="subsection",
        title="Series",
    )
    add_link(
        feed,
        href=f"{request.url_for('opds_search')}{{?q}}",
        rel="search",
        title="Search",
        mime_type="application/atom+xml;profile=opds-catalog;kind=acquisition",
        templated=True,
    )
    add_navigation_entry(
        feed,
        entry_id=f"{request.url_for('opds_root')}#recent",
        title="Recent books",
        updated_at=datetime.now(UTC),
        href=str(request.url_for("opds_recent")),
        summary="Последние индексированные материалы библиотеки.",
    )
    add_navigation_entry(
        feed,
        entry_id=f"{request.url_for('opds_root')}#search",
        title="Search",
        updated_at=datetime.now(UTC),
        href=str(request.url_for("opds_search")),
        summary="Поиск по названию и аннотациям через OPDS.",
    )
    add_navigation_entry(
        feed,
        entry_id=f"{request.url_for('opds_root')}#authors",
        title="Authors",
        updated_at=datetime.now(UTC),
        href=str(request.url_for("opds_navigation_authors")),
        summary="Навигационный placeholder для будущей авторской навигации.",
    )
    add_navigation_entry(
        feed,
        entry_id=f"{request.url_for('opds_root')}#series",
        title="Series",
        updated_at=datetime.now(UTC),
        href=str(request.url_for("opds_navigation_series")),
        summary="Навигационный placeholder для будущей серийной навигации.",
    )
    return render_xml(feed)


def render_recent_feed(request: Request, items: list[ContentItem]) -> str:
    updated_at = get_latest_updated_at(items)
    feed = build_feed(
        title="Recent acquisitions",
        feed_id=str(request.url_for("opds_recent")),
        updated_at=updated_at,
        self_href=str(request.url_for("opds_recent")),
        kind="acquisition",
    )
    add_link(feed, href=str(request.url_for("opds_root")), rel="start", title="Catalog root")
    for item in items:
        add_acquisition_entry(feed, request, item)
    return render_xml(feed)


def render_search_feed(request: Request, query: str, items: list[ContentItem]) -> str:
    updated_at = get_latest_updated_at(items)
    self_href = str(request.url)
    feed = build_feed(
        title=f"Search results for {query}",
        feed_id=f"{request.url_for('opds_search')}?q={query}",
        updated_at=updated_at,
        self_href=self_href,
        kind="acquisition",
    )
    add_link(feed, href=str(request.url_for("opds_root")), rel="start", title="Catalog root")
    add_link(feed, href=str(request.url_for("opds_recent")), rel="up", title="Recent")
    for item in items:
        add_acquisition_entry(feed, request, item)
    return render_xml(feed)


def render_navigation_placeholder_feed(
    request: Request,
    *,
    title: str,
    feed_id: str,
    message: str,
) -> str:
    feed = build_feed(
        title=title,
        feed_id=feed_id,
        updated_at=datetime.now(UTC),
        self_href=feed_id,
        kind="navigation",
    )
    add_link(feed, href=str(request.url_for("opds_root")), rel="start", title="Catalog root")
    entry = SubElement(feed, atom_tag("entry"))
    SubElement(entry, atom_tag("id")).text = f"{feed_id}#placeholder"
    SubElement(entry, atom_tag("title")).text = title
    SubElement(entry, atom_tag("updated")).text = format_timestamp(datetime.now(UTC))
    SubElement(entry, atom_tag("summary")).text = message
    return render_xml(feed)


def build_feed(
    *,
    title: str,
    feed_id: str,
    updated_at: datetime,
    self_href: str,
    kind: FeedKind,
) -> Element:
    feed = Element(atom_tag("feed"))
    feed.set("xmlns", ATOM_NS)
    feed.set("xmlns:opds", OPDS_NS)
    feed.set("xmlns:xml", XML_NS)
    SubElement(feed, atom_tag("id")).text = feed_id
    SubElement(feed, atom_tag("title")).text = title
    SubElement(feed, atom_tag("updated")).text = format_timestamp(updated_at)
    author = SubElement(feed, atom_tag("author"))
    SubElement(author, atom_tag("name")).text = "khomeLib"
    add_link(feed, href=self_href, rel="self", title=title, kind=kind)
    return feed


def add_navigation_entry(
    feed: Element,
    *,
    entry_id: str,
    title: str,
    updated_at: datetime,
    href: str,
    summary: str,
) -> None:
    entry = SubElement(feed, atom_tag("entry"))
    SubElement(entry, atom_tag("id")).text = entry_id
    SubElement(entry, atom_tag("title")).text = title
    SubElement(entry, atom_tag("updated")).text = format_timestamp(updated_at)
    SubElement(entry, atom_tag("summary")).text = summary
    add_link(entry, href=href, rel="subsection", title=title)


def add_acquisition_entry(feed: Element, request: Request, item: ContentItem) -> None:
    primary_file = content_items_service.get_primary_file(item)
    entry = SubElement(feed, atom_tag("entry"))
    SubElement(entry, atom_tag("id")).text = f"urn:uuid:{item.id}"
    SubElement(entry, atom_tag("title")).text = item.title
    SubElement(entry, atom_tag("updated")).text = format_timestamp(item.updated_at)
    summary = (
        item.summary
        or item.annotation
        or item.description
        or "Описание пока не подготовлено."
    )
    summary_node = SubElement(entry, atom_tag("summary"))
    summary_node.set("type", "text")
    summary_node.text = summary

    category = SubElement(entry, atom_tag("category"))
    category.set("term", item.content_type)
    category.set("label", item.content_type)

    if primary_file is not None:
        acquisition_href = str(request.url_for("opds_acquisition", content_item_id=item.id))
        add_link(
            entry,
            href=acquisition_href,
            rel="http://opds-spec.org/acquisition",
            title=primary_file.file_name,
            mime_type=primary_file.mime_type or "application/octet-stream",
        )

    add_link(
        entry,
        href=str(request.url_for("get_content_item_detail", content_item_id=item.id)),
        rel="alternate",
        title="JSON detail",
        mime_type="application/json",
    )


def add_link(
    parent: Element,
    *,
    href: str,
    rel: str,
    title: str,
    mime_type: str | None = None,
    kind: FeedKind | None = None,
    templated: bool = False,
) -> None:
    link = SubElement(parent, atom_tag("link"))
    link.set("href", href)
    link.set("rel", rel)
    link.set("title", title)
    if mime_type is not None:
        link.set("type", mime_type)
    elif kind is not None:
        link.set("type", opds_media_type(kind))
    if templated:
        link.set(opds_tag("templated"), "true")


def atom_tag(name: str) -> str:
    return f"{{{ATOM_NS}}}{name}"


def opds_tag(name: str) -> str:
    return f"{{{OPDS_NS}}}{name}"


def format_timestamp(value: datetime) -> str:
    return value.astimezone(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def get_latest_updated_at(items: list[ContentItem]) -> datetime:
    if not items:
        return datetime.now(UTC)
    return max(item.updated_at for item in items)


def opds_media_type(kind: FeedKind) -> str:
    return f"application/atom+xml;profile=opds-catalog;kind={kind}"


def render_xml(root: Element) -> str:
    xml_body = tostring(root, encoding="unicode", xml_declaration=False)
    return f'<?xml version="1.0" encoding="utf-8"?>{xml_body}'