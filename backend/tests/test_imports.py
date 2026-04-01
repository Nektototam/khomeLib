from app.db import Base, engine
from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot


def test_models_are_registered() -> None:
    tables = Base.metadata.tables
    assert "storage_roots" in tables
    assert "content_items" in tables
    assert StorageRoot.__tablename__ == "storage_roots"
    assert ContentItem.__tablename__ == "content_items"
    assert engine is not None
