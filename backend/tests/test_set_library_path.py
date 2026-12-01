from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.models.storage_root import StorageRoot


def _load_script_module():
    script_path = Path(__file__).resolve().parents[2] / "setup" / "scripts" / "set_library_path.py"
    spec = importlib.util.spec_from_file_location("set_library_path", script_path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _bind_script_session(monkeypatch, db_session: Session):
    module = _load_script_module()
    factory = sessionmaker(
        bind=db_session.get_bind(),
        autoflush=False,
        autocommit=False,
        future=True,
    )
    monkeypatch.setattr(module, "SessionLocal", factory)
    return module


def test_set_library_path_updates_single_root(monkeypatch, db_session: Session) -> None:
    root = StorageRoot(name="Main", source_type="local", root_path=r"D:\library")
    db_session.add(root)
    db_session.commit()

    module = _bind_script_session(monkeypatch, db_session)
    monkeypatch.setenv("SETUP_LIBRARY_PATH", "/library")
    monkeypatch.delenv("SETUP_STORAGE_ROOT_ID", raising=False)

    module.main()
    db_session.expire_all()
    assert db_session.get(StorageRoot, root.id).root_path == "/library"


def test_set_library_path_requires_id_when_multiple_roots_exist(
    monkeypatch,
    db_session: Session,
) -> None:
    db_session.add_all(
        [
            StorageRoot(name="Root 1", source_type="local", root_path=r"D:\books1"),
            StorageRoot(name="Root 2", source_type="local", root_path=r"D:\books2"),
        ]
    )
    db_session.commit()

    module = _bind_script_session(monkeypatch, db_session)
    monkeypatch.setenv("SETUP_LIBRARY_PATH", "/library")
    monkeypatch.delenv("SETUP_STORAGE_ROOT_ID", raising=False)

    with pytest.raises(SystemExit, match="ID=<storage_root_id>"):
        module.main()


def test_set_library_path_updates_selected_root_by_id(
    monkeypatch,
    db_session: Session,
) -> None:
    root1 = StorageRoot(name="Root 1", source_type="local", root_path=r"D:\books1")
    root2 = StorageRoot(name="Root 2", source_type="local", root_path=r"D:\books2")
    db_session.add_all([root1, root2])
    db_session.commit()

    module = _bind_script_session(monkeypatch, db_session)
    monkeypatch.setenv("SETUP_LIBRARY_PATH", "/library")
    monkeypatch.setenv("SETUP_STORAGE_ROOT_ID", str(root1.id))

    module.main()
    db_session.expire_all()
    assert db_session.get(StorageRoot, root1.id).root_path == "/library"
    assert db_session.get(StorageRoot, root2.id).root_path == r"D:\books2"


def test_set_library_path_rejects_duplicate_target_path(
    monkeypatch,
    db_session: Session,
) -> None:
    root1 = StorageRoot(name="Root 1", source_type="local", root_path="/library")
    root2 = StorageRoot(name="Root 2", source_type="local", root_path=r"D:\books2")
    db_session.add_all([root1, root2])
    db_session.commit()

    module = _bind_script_session(monkeypatch, db_session)
    monkeypatch.setenv("SETUP_LIBRARY_PATH", "/library")
    monkeypatch.setenv("SETUP_STORAGE_ROOT_ID", str(root2.id))

    with pytest.raises(SystemExit, match="already uses root_path"):
        module.main()


def test_set_library_path_rejects_missing_id_and_windows_paths(
    monkeypatch,
    db_session: Session,
) -> None:
    root = StorageRoot(name="Root 1", source_type="local", root_path=r"D:\books1")
    db_session.add(root)
    db_session.commit()

    module = _bind_script_session(monkeypatch, db_session)
    monkeypatch.setenv("SETUP_LIBRARY_PATH", r"D:\library")
    with pytest.raises(SystemExit, match="directory inside the container"):
        module.main()

    monkeypatch.setenv("SETUP_LIBRARY_PATH", "/library")
    monkeypatch.setenv("SETUP_STORAGE_ROOT_ID", "00000000-0000-0000-0000-000000000000")
    with pytest.raises(SystemExit, match="was not found"):
        module.main()
