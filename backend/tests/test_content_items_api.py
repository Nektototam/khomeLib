import zipfile
from pathlib import Path
from types import SimpleNamespace

from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session

from app.api.routes import content_items as content_items_route
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.storage_root import StorageRoot
from app.services import content_items as content_items_service

PASSWORD = "password123"


def _register_reader_user(client) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "reader", "password": PASSWORD},
    )
    assert response.status_code == 201


def _add_catalog_book(
    db_session: Session,
    storage_root: StorageRoot,
    *,
    title: str,
    authors: list[str],
    relative_path: str,
    series_name: str | None = None,
    series_position: float | None = None,
) -> ContentItem:
    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title=title,
        language="ru",
        has_text=True,
        metadata_quality="normalized",
        searchable_metadata_text=" ".join([title, *authors, series_name or ""]),
    )
    db_session.add(item)
    db_session.flush()
    raw_metadata: dict = {
        "sourceFormat": "fb2",
        "authors": [{"displayName": name, "role": "author"} for name in authors],
    }
    if series_name is not None:
        raw_metadata["seriesName"] = series_name
        raw_metadata["seriesPosition"] = series_position
    db_session.add(
        ContentFile(
            content_item_id=item.id,
            storage_root_id=storage_root.id,
            relative_path=relative_path,
            file_name=relative_path.rsplit("/", 1)[-1],
            media_format="fb2",
            mime_type="application/x-fictionbook+xml",
            is_primary=True,
            is_available=True,
            extract_status="indexed",
            raw_metadata_json=raw_metadata,
        )
    )
    return item


def test_list_content_items_from_db(client, db_session: Session) -> None:
    storage_root = StorageRoot(
        name="Main NAS Library",
        source_type="nas",
        root_path=r"\\nas\books",
        priority=100,
    )
    db_session.add(storage_root)
    db_session.flush()
    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Пикник на обочине",
        language="ru",
        publication_year=1972,
        summary="Философская НФ",
        has_text=True,
        metadata_quality="normalized",
    )
    db_session.add(item)
    db_session.flush()
    db_session.add(
        ContentFile(
            content_item_id=item.id,
            storage_root_id=storage_root.id,
            relative_path="books/roadside-picnic.fb2",
            file_name="roadside-picnic.fb2",
            media_format="fb2",
            mime_type="application/x-fictionbook+xml",
            file_size_bytes=524288,
            is_primary=True,
            is_available=True,
            extract_status="indexed",
            raw_metadata_json={"sourceFormat": "fb2", "pageCount": 321},
        )
    )
    db_session.commit()

    response = client.get("/api/v1/content-items")
    assert response.status_code == 200
    assert response.headers["server-timing"].startswith("catalog.total;dur=")
    assert "catalog.fetch;dur=" in response.headers["server-timing"]
    assert "catalog.filter;dur=" in response.headers["server-timing"]
    assert "catalog.facets;dur=" in response.headers["server-timing"]
    assert float(response.headers["x-catalog-query-ms"]) >= 0
    payload = response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["title"] == "Пикник на обочине"
    assert payload["items"][0]["has_text"] is True
    assert payload["items"][0]["file_size_bytes"] == 524288
    assert payload["items"][0]["page_count"] == 321
    assert payload["facets"] == {
        "authors": [],
        "series": [],
        "genres": [],
        "years": [],
        "languages": [],
        "formats": [],
    }


def test_list_content_items_supports_simple_search_and_pagination(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Search Root",
        source_type="documents",
        root_path=r"D:\Search",
    )
    db_session.add(storage_root)
    db_session.flush()
    db_session.add_all(
        [
            ContentItem(
                storage_root_id=storage_root.id,
                content_type="document",
                title="Stoicism Notes",
                summary="Практики стоицизма",
                has_text=True,
            ),
            ContentItem(
                storage_root_id=storage_root.id,
                content_type="document",
                title="Epicurean Notes",
                summary="Практики эпикуреизма",
                has_text=False,
            ),
            ContentItem(
                storage_root_id=storage_root.id,
                content_type="book",
                title="Stoic Fiction",
                summary="Роман с философским оттенком",
                has_text=True,
            ),
        ]
    )
    db_session.commit()

    response = client.get("/api/v1/content-items", params={"q": "Stoic", "limit": 1, "offset": 0})
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 2
    assert payload["limit"] == 1
    assert payload["offset"] == 0
    assert len(payload["items"]) == 1
    assert payload["items"][0]["title"] == "Stoic Fiction"
    assert payload["facets"]["authors"] == []
    assert payload["facets"]["series"] == []
    assert payload["facets"]["genres"] == []

    second_page = client.get(
        "/api/v1/content-items",
        params={"q": "Stoic", "limit": 1, "offset": 1},
    )
    assert second_page.status_code == 200
    second_payload = second_page.json()
    assert second_payload["total"] == 2
    assert len(second_payload["items"]) == 1
    assert second_payload["items"][0]["title"] == "Stoicism Notes"
    assert second_payload["facets"]["authors"] == []


def test_list_content_items_rejects_limit_above_bound(client) -> None:
    response = client.get("/api/v1/content-items", params={"limit": 101})

    assert response.status_code == 422
    payload = response.json()
    assert payload["detail"][0]["loc"][-1] == "limit"


def test_postgres_text_search_clause_matches_searchable_metadata_fts_index_expression() -> None:
    fake_session = SimpleNamespace(
        get_bind=lambda: SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))
    )

    clause = content_items_service._build_text_search_clause(fake_session, "Ницш")
    compiled = str(clause.compile(dialect=postgresql.dialect()))

    assert "to_tsvector(" in compiled
    assert "coalesce(content_items.searchable_metadata_text" in compiled
    assert "concat_ws" not in compiled


def test_postgres_metadata_prefilter_clause_uses_prefix_fts_without_raw_metadata_fallback() -> None:
    fake_session = SimpleNamespace(
        get_bind=lambda: SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))
    )

    clause = content_items_service._build_metadata_prefilter_clause(fake_session, "Ниц Стр")
    compiled_clause = clause.compile(dialect=postgresql.dialect())
    compiled = str(compiled_clause)

    assert "to_tsvector(" in compiled
    assert "to_tsquery" in compiled
    assert "Ниц:* & Стр:*" in compiled_clause.params.values()
    assert "raw_metadata_json" not in compiled


def test_list_content_items_supports_server_side_filters(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Filtered Root",
        source_type="nas",
        root_path=r"D:\Filtered",
    )
    db_session.add(storage_root)
    db_session.flush()

    matching_item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Picnic",
        language="ru",
        summary="Зона и артефакты",
        has_text=True,
        metadata_quality="normalized",
    )
    excluded_by_type = ContentItem(
        storage_root_id=storage_root.id,
        content_type="document",
        title="Roadside Notes",
        language="ru",
        summary="Документ про зону",
        has_text=True,
        metadata_quality="normalized",
    )
    excluded_by_format = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Manual",
        language="ru",
        summary="Технический PDF",
        has_text=True,
        metadata_quality="normalized",
    )
    excluded_by_has_text = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Archive",
        language="ru",
        summary="Без текстового слоя",
        has_text=False,
        metadata_quality="normalized",
    )
    excluded_by_quality = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Draft",
        language="ru",
        summary="Сырые метаданные",
        has_text=True,
        metadata_quality="raw",
    )
    excluded_by_language = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Essay",
        language="en",
        summary="English edition",
        has_text=True,
        metadata_quality="normalized",
    )

    db_session.add_all(
        [
            matching_item,
            excluded_by_type,
            excluded_by_format,
            excluded_by_has_text,
            excluded_by_quality,
            excluded_by_language,
        ]
    )
    db_session.flush()

    db_session.add_all(
        [
            ContentFile(
                content_item_id=matching_item.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-picnic.fb2",
                file_name="roadside-picnic.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [
                        {"displayName": "Аркадий Стругацкий", "role": "author"},
                        {"displayName": "Борис Стругацкий", "role": "author"},
                    ],
                    "seriesName": "Мир Полудня",
                    "seriesPosition": 1,
                },
            ),
            ContentFile(
                content_item_id=excluded_by_type.id,
                storage_root_id=storage_root.id,
                relative_path="docs/roadside-notes.fb2",
                file_name="roadside-notes.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_format.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-manual.pdf",
                file_name="roadside-manual.pdf",
                media_format="pdf",
                mime_type="application/pdf",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "pdf",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_has_text.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-archive.fb2",
                file_name="roadside-archive.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="partial",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_quality.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-draft.fb2",
                file_name="roadside-draft.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_language.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-essay.fb2",
                file_name="roadside-essay.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                },
            ),
        ]
    )
    db_session.commit()

    response = client.get(
        "/api/v1/content-items",
        params={
            "q": "Roadside",
            "content_type": "book",
            "author": "Стругацкий",
            "language": "RU",
            "media_format": "FB2",
            "has_text": "true",
            "metadata_quality": "normalized",
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert [item["title"] for item in payload["items"]] == ["Roadside Picnic"]
    assert [contributor["display_name"] for contributor in payload["items"][0]["contributors"]] == [
        "Аркадий Стругацкий",
        "Борис Стругацкий",
    ]
    assert payload["items"][0]["series_name"] == "Мир Полудня"
    assert payload["items"][0]["series_position"] == 1.0
    assert payload["facets"]["authors"] == [
        {"value": "аркадий стругацкий", "label": "Аркадий Стругацкий", "count": 1},
        {"value": "борис стругацкий", "label": "Борис Стругацкий", "count": 1},
    ]
    assert payload["facets"]["series"] == [
        {"value": "мир полудня", "label": "Мир Полудня", "count": 1},
    ]
    assert payload["facets"]["languages"] == [
        {"value": "en", "label": "en", "count": 1},
        {"value": "ru", "label": "ru", "count": 1},
    ]
    assert payload["facets"]["formats"] == [
        {"value": "fb2", "label": "fb2", "count": 1},
        {"value": "pdf", "label": "pdf", "count": 1},
    ]


def test_list_content_items_supports_series_genre_and_publication_year_filters(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Facet Root",
        source_type="nas",
        root_path=r"D:\FacetRoot",
    )
    db_session.add(storage_root)
    db_session.flush()

    matching_item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Picnic",
        language="ru",
        publication_year=1972,
        summary="Зона и артефакты",
        has_text=True,
        metadata_quality="normalized",
    )
    excluded_by_series = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Hard To Be a God",
        language="ru",
        publication_year=1972,
        summary="Другая серия",
        has_text=True,
        metadata_quality="normalized",
    )
    excluded_by_genre = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="City Stories",
        language="ru",
        publication_year=1972,
        summary="Не та жанровая группа",
        has_text=True,
        metadata_quality="normalized",
    )
    excluded_by_year = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Roadside Later",
        language="ru",
        publication_year=1980,
        summary="Тот же мир, другой год",
        has_text=True,
        metadata_quality="normalized",
    )
    db_session.add_all([matching_item, excluded_by_series, excluded_by_genre, excluded_by_year])
    db_session.flush()

    db_session.add_all(
        [
            ContentFile(
                content_item_id=matching_item.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-picnic.fb2",
                file_name="roadside-picnic.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                    "seriesName": "Мир Полудня",
                    "genres": ["science fiction", "social fiction"],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_series.id,
                storage_root_id=storage_root.id,
                relative_path="books/hard-to-be-a-god.fb2",
                file_name="hard-to-be-a-god.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                    "seriesName": "Другая серия",
                    "genres": ["science fiction"],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_genre.id,
                storage_root_id=storage_root.id,
                relative_path="books/city-stories.fb2",
                file_name="city-stories.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                    "seriesName": "Мир Полудня",
                    "genres": ["urban prose"],
                },
            ),
            ContentFile(
                content_item_id=excluded_by_year.id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-later.fb2",
                file_name="roadside-later.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                    "seriesName": "Мир Полудня",
                    "genres": ["science fiction"],
                },
            ),
        ]
    )
    db_session.commit()

    response = client.get(
        "/api/v1/content-items",
        params={
            "series": "полудня",
            "genre": "science",
            "publication_year": "1972",
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert [item["title"] for item in payload["items"]] == ["Roadside Picnic"]
    assert payload["facets"]["series"] == [
        {"value": "мир полудня", "label": "Мир Полудня", "count": 1},
    ]
    assert payload["facets"]["genres"] == [
        {"value": "science fiction", "label": "science fiction", "count": 1},
        {"value": "social fiction", "label": "social fiction", "count": 1},
        {"value": "urban prose", "label": "urban prose", "count": 1},
    ]
    assert payload["facets"]["years"] == [
        {"value": "1980", "label": "1980", "count": 1},
        {"value": "1972", "label": "1972", "count": 1},
    ]


def test_list_content_items_hides_refinement_facets_until_main_filters_are_present(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="Suggestions Root",
        source_type="nas",
        root_path=r"D:\Suggestions",
    )
    db_session.add(storage_root)
    db_session.flush()

    db_session.add_all(
        [
            ContentItem(
                storage_root_id=storage_root.id,
                content_type="book",
                title="Roadside Picnic",
                language="ru",
                has_text=True,
                metadata_quality="normalized",
            ),
            ContentItem(
                storage_root_id=storage_root.id,
                content_type="book",
                title="Hard To Be a God",
                language="ru",
                has_text=True,
                metadata_quality="normalized",
            ),
        ]
    )
    db_session.flush()

    content_items = db_session.query(ContentItem).all()
    db_session.add_all(
        [
            ContentFile(
                content_item_id=content_items[0].id,
                storage_root_id=storage_root.id,
                relative_path="books/roadside-picnic.fb2",
                file_name="roadside-picnic.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Аркадий Стругацкий", "role": "author"}],
                    "seriesName": "Мир Полудня",
                },
            ),
            ContentFile(
                content_item_id=content_items[1].id,
                storage_root_id=storage_root.id,
                relative_path="books/hard-to-be-a-god.fb2",
                file_name="hard-to-be-a-god.fb2",
                media_format="fb2",
                mime_type="application/x-fictionbook+xml",
                is_primary=True,
                is_available=True,
                extract_status="indexed",
                raw_metadata_json={
                    "sourceFormat": "fb2",
                    "authors": [{"displayName": "Борис Стругацкий", "role": "author"}],
                    "seriesName": "Мир Полудня",
                },
            ),
        ]
    )
    db_session.commit()

    response = client.get("/api/v1/content-items")
    assert response.status_code == 200
    payload = response.json()
    assert payload["facets"]["authors"] == []
    assert payload["facets"]["series"] == []
    assert payload["facets"]["genres"] == []
    assert payload["facets"]["years"] == []
    assert payload["facets"]["languages"] == []
    assert payload["facets"]["formats"] == []

    query_response = client.get("/api/v1/content-items", params={"q": "Roadside"})
    assert query_response.status_code == 200
    query_payload = query_response.json()
    assert query_payload["facets"]["authors"] == [
        {"value": "аркадий стругацкий", "label": "Аркадий Стругацкий", "count": 1},
    ]
    assert query_payload["facets"]["series"] == [
        {"value": "мир полудня", "label": "Мир Полудня", "count": 1},
    ]

    author_response = client.get("/api/v1/content-items", params={"author": "Стругац"})
    assert author_response.status_code == 200
    author_payload = author_response.json()
    assert author_payload["facets"]["authors"] == [
        {"value": "аркадий стругацкий", "label": "Аркадий Стругацкий", "count": 1},
        {"value": "борис стругацкий", "label": "Борис Стругацкий", "count": 1},
    ]
    assert author_payload["facets"]["series"] == [
        {"value": "мир полудня", "label": "Мир Полудня", "count": 2},
    ]

    series_response = client.get("/api/v1/content-items", params={"series": "полуд"})
    assert series_response.status_code == 200
    series_payload = series_response.json()
    assert series_payload["facets"]["authors"] == [
        {"value": "аркадий стругацкий", "label": "Аркадий Стругацкий", "count": 1},
        {"value": "борис стругацкий", "label": "Борис Стругацкий", "count": 1},
    ]
    assert series_payload["facets"]["series"] == [
        {"value": "мир полудня", "label": "Мир Полудня", "count": 2},
    ]


def test_author_filter_matches_middle_name_but_not_split_tokens(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="NAS",
        source_type="nas",
        root_path=r"\\nas\books",
    )
    db_session.add(storage_root)
    db_session.flush()
    _add_catalog_book(
        db_session,
        storage_root,
        title="Портал Теней",
        authors=["Глен Чарльз Кук"],
        relative_path="books/port-of-shadows.fb2",
    )
    _add_catalog_book(
        db_session,
        storage_root,
        title="Белая роза",
        authors=["Глен Кук"],
        relative_path="books/white-rose.fb2",
    )
    _add_catalog_book(
        db_session,
        storage_root,
        title="Чужой том",
        authors=["Глен Смит", "Джон Кук"],
        relative_path="books/false-positive.fb2",
    )
    db_session.commit()

    response = client.get("/api/v1/content-items", params={"author": "Глен Кук", "limit": 50})
    assert response.status_code == 200
    payload = response.json()
    titles = {item["title"] for item in payload["items"]}
    assert payload["total"] == 2
    assert titles == {"Портал Теней", "Белая роза"}
    author_values = {bucket["value"] for bucket in payload["facets"]["authors"]}
    assert "глен кук" in author_values
    assert "глен чарльз кук" in author_values
    assert "глен смит" not in author_values
    assert "джон кук" not in author_values


def test_series_filter_matches_annotated_labels_and_sorts_by_volume(
    client,
    db_session: Session,
) -> None:
    storage_root = StorageRoot(
        name="NAS",
        source_type="nas",
        root_path=r"\\nas\books",
    )
    db_session.add(storage_root)
    db_session.flush()
    _add_catalog_book(
        db_session,
        storage_root,
        title="Тени сгущаются",
        authors=["Глен Кук"],
        relative_path="books/shadows.fb2",
        series_name="Черный отряд [Кук]",
        series_position=2,
    )
    _add_catalog_book(
        db_session,
        storage_root,
        title="Десять поверженных",
        authors=["Глен Кук"],
        relative_path="books/ten.fb2",
        series_name="Черный отряд",
        series_position=1,
    )
    db_session.commit()

    response = client.get(
        "/api/v1/content-items",
        params={"author": "Глен Кук", "series": "Черный отряд", "limit": 50},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 2
    assert [item["title"] for item in payload["items"]] == [
        "Десять поверженных",
        "Тени сгущаются",
    ]
    series_values = {bucket["value"] for bucket in payload["facets"]["series"]}
    assert "черный отряд" in series_values
    assert "черный отряд [кук]" in series_values


def test_get_content_item_detail_and_text_status(client, db_session: Session) -> None:
    storage_root = StorageRoot(
        name="Notes Root",
        source_type="documents",
        root_path=r"D:\Notes",
    )
    db_session.add(storage_root)
    db_session.flush()
    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="document",
        title="Stoicism Notes",
        summary="Личные заметки по стоицизму",
        annotation="Короткий документ",
        description="Черновые заметки",
        has_text=False,
        metadata_quality="raw",
    )
    db_session.add(item)
    db_session.flush()
    db_session.add(
        ContentFile(
            content_item_id=item.id,
            storage_root_id=storage_root.id,
            relative_path="stoicism/notes.pdf",
            file_name="notes.pdf",
            media_format="pdf",
            mime_type="application/pdf",
            is_primary=True,
            is_available=True,
            extract_status="partial",
        )
    )
    db_session.commit()
    db_session.refresh(item)

    detail_response = client.get(f"/api/v1/content-items/{item.id}")
    assert detail_response.status_code == 200
    detail = detail_response.json()
    assert detail["title"] == "Stoicism Notes"
    assert len(detail["files"]) == 1
    assert detail["files"][0]["file_name"] == "notes.pdf"

    text_status_response = client.get(f"/api/v1/content-items/{item.id}/text-status")
    assert text_status_response.status_code == 200
    text_status = text_status_response.json()
    assert text_status["has_text"] is False
    assert text_status["reader_status"] == "pending"
    assert text_status["char_count"] == 0
    assert text_status["extraction_method"] is None
    assert text_status["text_storage_strategy"] == "metadata-plus-runtime"

    files_response = client.get(f"/api/v1/content-items/{item.id}/files")
    assert files_response.status_code == 200
    files_payload = files_response.json()
    assert len(files_payload) == 1
    assert files_payload[0]["media_format"] == "pdf"


def test_content_item_read_descriptor(client, db_session: Session) -> None:
    _register_reader_user(client)
    storage_root = StorageRoot(
        name="Books Root",
        source_type="nas",
        root_path=r"\\nas\fiction",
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
    db_session.add(
        ContentFile(
            content_item_id=item.id,
            storage_root_id=storage_root.id,
            relative_path="strugatsky/roadside-picnic.fb2",
            file_name="roadside-picnic.fb2",
            media_format="fb2",
            mime_type="application/x-fictionbook+xml",
            is_primary=True,
            is_available=True,
            extract_status="indexed",
        )
    )
    db_session.flush()
    content_text = ContentText(
        content_item_id=item.id,
        source_file_id=item.content_files[0].id,
        extraction_method="fb2-body",
        language="en",
        full_text="The road to the zone was quiet.",
        char_count=31,
        token_estimate=7,
    )
    db_session.add(content_text)
    db_session.commit()
    db_session.refresh(item)

    list_response = client.get("/api/v1/content-items")
    assert list_response.status_code == 200
    list_payload = list_response.json()
    assert list_payload["items"][0]["primary_file"]["media_format"] == "fb2"

    response = client.get(f"/api/v1/content-items/{item.id}/read")
    assert response.status_code == 200
    payload = response.json()
    assert payload["reader_type"] == "fb2-html"
    assert payload["reader_status"] == "ready"
    assert payload["source_file_id"] is not None
    assert payload["content"]["mime_type"] == "text/plain"
    assert payload["content"]["text"] == "The road to the zone was quiet."
    assert payload["personal_copy"]["storage_scope"] == "user-library"
    assert payload["chapters"] == []


def test_download_content_file(auth_client, db_session: Session, tmp_path: Path) -> None:
    root_dir = tmp_path / "downloads"
    root_dir.mkdir()
    file_path = root_dir / "roadside-picnic.fb2"
    file_path.write_text("Roadside Picnic", encoding="utf-8")

    storage_root = StorageRoot(
        name="Downloads Root",
        source_type="local",
        root_path=str(root_dir),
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
        relative_path="roadside-picnic.fb2",
        file_name="roadside-picnic.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_primary=True,
        is_available=True,
        extract_status="indexed",
    )
    db_session.add(content_file)
    db_session.commit()

    response = auth_client.get(f"/api/v1/content-files/{content_file.id}/download")
    assert response.status_code == 200
    assert response.content == b"Roadside Picnic"
    assert 'attachment; filename="roadside-picnic.fb2"' in response.headers["content-disposition"]


def test_download_archive_backed_content_file_streams_member(
    auth_client,
    db_session: Session,
    tmp_path: Path,
) -> None:
    root_dir = tmp_path / "archive-downloads"
    root_dir.mkdir()
    archive_path = root_dir / "sample.zip"
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.writestr("books/roadside-picnic.fb2", "Roadside Picnic From Archive")

    storage_root = StorageRoot(
        name="Archive Downloads Root",
        source_type="local",
        root_path=str(root_dir),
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
        relative_path="sample.zip::books/roadside-picnic.fb2",
        absolute_path_cache=str(archive_path),
        file_name="roadside-picnic.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_primary=True,
        is_available=False,
        extract_status="indexed",
        raw_metadata_json={
            "archiveBacked": True,
            "archivePath": "sample.zip",
            "archiveMemberPath": "books/roadside-picnic.fb2",
        },
    )
    db_session.add(content_file)
    db_session.commit()

    files_response = auth_client.get(f"/api/v1/content-items/{item.id}/files")
    assert files_response.status_code == 200
    files_payload = files_response.json()
    assert files_payload[0]["file_name"] == "roadside-picnic.fb2"
    assert files_payload[0]["is_available"] is True

    response = auth_client.get(f"/api/v1/content-files/{content_file.id}/download")
    assert response.status_code == 200
    assert response.content == b"Roadside Picnic From Archive"
    assert response.headers["content-length"] == str(len(b"Roadside Picnic From Archive"))
    assert 'attachment; filename="roadside-picnic.fb2"' in response.headers["content-disposition"]


def test_missing_content_item_returns_404(client) -> None:
    missing_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    response = client.get(f"/api/v1/content-items/{missing_id}")
    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "content_item_not_found",
            "message": "Content item not found.",
            "details": {"content_item_id": missing_id},
        }
    }


def test_list_content_items_returns_503_when_catalog_query_times_out(client, monkeypatch) -> None:
    def raise_timeout(*args, **kwargs):
        raise content_items_service.CatalogQueryTimeoutError()

    monkeypatch.setattr(
        content_items_route.content_items_service,
        "list_content_items",
        raise_timeout,
    )

    response = client.get("/api/v1/content-items", params={"author": "Ниц"})

    assert response.status_code == 503
    assert response.json() == {
        "error": {
            "code": "catalog_query_timeout",
            "message": "Каталог не успел обработать запрос. Сузьте выборку и повторите попытку.",
            "details": {"scope": "content-items"},
        },
    }
