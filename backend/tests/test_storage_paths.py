from pathlib import Path

from app.core.storage_paths import normalize_storage_root_path, storage_root_fs_path


def test_normalize_storage_root_path_undoes_json_escaped_unc() -> None:
    escaped = r"\\\\NAS61423C\\libs\\fb2.Flibusta.Net"
    assert normalize_storage_root_path(escaped) == r"\\NAS61423C\libs\fb2.Flibusta.Net"


def test_normalize_storage_root_path_keeps_real_unc() -> None:
    real = r"\\NAS61423C\libs\fb2.Flibusta.Net"
    assert normalize_storage_root_path(real) == real


def test_normalize_storage_root_path_undoes_escaped_drive() -> None:
    assert normalize_storage_root_path(r"D:\\Docs\\Research") == r"D:\Docs\Research"
    assert normalize_storage_root_path(r"D:\Docs\Research") == r"D:\Docs\Research"


def test_normalize_storage_root_path_keeps_posix() -> None:
    assert normalize_storage_root_path("/mnt/nas/books") == "/mnt/nas/books"


def test_storage_root_fs_path_uses_normalized_value() -> None:
    raw = r"\\\\NAS61423C\\libs\\fb2.Flibusta.Net"
    assert storage_root_fs_path(raw) == Path(normalize_storage_root_path(raw))
