from __future__ import annotations

import logging

SUPPORTED_FORMATS = {".fb2", ".epub", ".pdf", ".txt"}
ARCHIVE_FORMATS = {".zip"}
ARCHIVE_SUPPORTED_FORMATS = {".fb2"}
ARCHIVE_MEMBER_DELIMITER = "::"
MEDIA_FORMATS = {
    ".fb2": "fb2",
    ".epub": "epub",
    ".pdf": "pdf",
    ".txt": "txt",
}
LIFECYCLE_ACTIONS = {"pause", "cancel"}
logger = logging.getLogger(__name__)
SCAN_PROGRESS_LOG_EVERY_FILES = 250
SCAN_PROGRESS_LOG_MIN_SECONDS = 30
SCAN_PROGRESS_PERSIST_EVERY_FILES = 250
SCAN_PROGRESS_PERSIST_MIN_SECONDS = 90
SCAN_HEARTBEAT_MIN_SECONDS = 15

