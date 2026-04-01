from uuid import uuid4

from sqlalchemy.orm import Session

from app.models.content_item import ContentItem


def test_library_chat_returns_filtered_catalog_sources(client, db_session: Session) -> None:
    db_session.add_all(
        [
            ContentItem(
                content_type="book",
                title="История античной философии",
                language="ru",
                summary="Введение в античную философию для начинающих",
                has_text=True,
            ),
            ContentItem(
                content_type="document",
                title="Research Notes",
                language="en",
                summary="Private notes",
            ),
        ]
    )
    db_session.commit()

    response = client.post(
        "/api/v1/ai/chat/library",
        json={
            "message": "античной философии",
            "filters": {"contentType": ["book"], "language": ["ru"]},
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert "История античной философии" in payload["content"]
    assert len(payload["sources"]) == 1
    assert payload["sources"][0]["title"] == "История античной философии"


def test_library_chat_reuses_session_id(client, db_session: Session) -> None:
    db_session.add(
        ContentItem(content_type="book", title="Стоицизм", summary="Книга о стоицизме")
    )
    db_session.commit()
    session_id = str(uuid4())

    response = client.post(
        "/api/v1/ai/chat/library",
        json={"message": "стоицизм", "session_id": session_id},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["session_id"] == session_id


def test_chat_content_item_returns_single_source(client, db_session: Session) -> None:
    item = ContentItem(
        content_type="document",
        title="Stoicism Notes",
        summary="Короткие заметки о добродетели и дисциплине",
    )
    db_session.add(item)
    db_session.commit()
    db_session.refresh(item)

    response = client.post(
        f"/api/v1/ai/chat/content-items/{item.id}",
        json={"message": "Сделай краткое summary"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert "Stoicism Notes" in payload["content"]
    assert len(payload["sources"]) == 1
    assert payload["sources"][0]["content_item_id"] == str(item.id)


def test_chat_content_item_returns_404_for_missing_item(client) -> None:
    response = client.post(
        "/api/v1/ai/chat/content-items/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        json={"message": "Что это за книга?"},
    )
    assert response.status_code == 404
