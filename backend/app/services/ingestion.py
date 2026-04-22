from __future__ import annotations

import codecs
import logging
import mimetypes
import re
import zipfile
from collections.abc import Iterable
from datetime import UTC, datetime
from html import unescape
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

from charset_normalizer import from_bytes
from sqlalchemy import case, func, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db import SessionLocal, set_session_statement_timeout
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.ingest_event import IngestEvent
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.schemas.admin import ScanRequest
from app.services.ingestion._models import (
    DiscoveredFile,
    ExtractedMetadata,
    ExtractedText,
    IncrementalArchiveSkipResult,
)
from app.services.ingestion.extractors import (
    COMMON_TEXT_ENCODINGS,
    HTML_META_CHARSET_PATTERN,
    METADATA_SUMMARY_MAX_CHARS,
    SEARCHABLE_METADATA_LABEL_MAX_CHARS,
    SEARCHABLE_METADATA_TEXT_MAX_CHARS,
    TEXT_ENCODING_ALIASES,
    XML_ENCODING_PATTERN,
    build_fb2_metadata_from_tree,
    build_fb2_text_from_tree,
    build_ingest_summary_event,
    build_ingest_summary_event_payload,
    build_searchable_labels,
    build_searchable_metadata_text,
    clamp_metadata_text,
    decode_pdf_string,
    decode_text_bytes,
    dedupe_contributors,
    detect_text_encoding,
    estimate_tokens,
    expand_encoding_aliases,
    extract_declared_encoding,
    extract_epub_metadata,
    extract_epub_text,
    extract_fb2_content,
    extract_fb2_document_info,
    extract_fb2_genres,
    extract_fb2_identifiers,
    extract_fb2_keywords,
    extract_fb2_metadata,
    extract_fb2_people,
    extract_fb2_text,
    extract_float,
    extract_metadata,
    extract_metadata_and_text,
    extract_pdf_metadata,
    extract_pdf_text,
    extract_text,
    extract_txt_metadata,
    extract_txt_text,
    extract_year,
    find_xml_text,
    humanize_title,
    infer_content_type,
    normalize_encoding_name,
    normalize_text,
    parse_fb2_tree,
    parse_xml_bytes,
    read_text_file_with_detected_encoding,
    strip_markup,
    strip_xml_declaration,
    summarize_exception,
    try_decode_bytes,
)
from app.services.ingestion.progress import (
    initialize_progress_persist_state,
    initialize_scan_job_heartbeat_state,
    initialize_scan_stats,
    mark_progress_persisted,
    mark_scan_job_heartbeat_persisted,
    maybe_log_scan_progress,
    maybe_persist_scan_job_heartbeat,
    maybe_persist_scan_job_progress,
    normalize_utc_datetime,
    persist_scan_job_heartbeat,
    persist_scan_job_progress,
    should_persist_scan_job_heartbeat,
    should_persist_scan_job_progress,
    update_checkpoint_stats,
)
from app.services.ingestion.checkpoints import (
    build_scan_checkpoint,
    get_requested_scan_job_action,
    maybe_apply_scan_job_control,
    normalize_scan_checkpoint,
    select_files_after_checkpoint,
)
from app.services.ingestion.archive import (
    build_discovered_file_signature,
    discover_archive_members,
    extract_text_on_demand,
    parse_discovered_file_signature,
    resolve_content_file_archive_reference,
    try_fast_skip_unchanged_archive,
)
from app.services.ingestion.discovery import discover_supported_files
from app.services.ingestion.scan import run_basic_scan
from app.services.ingestion.upsert import (
    MEDIA_FORMATS,
    apply_extracted_metadata,
    apply_extracted_text_state,
    has_primary_file,
    infer_extract_status,
    is_existing_content_file_unchanged,
    process_discovered_file,
    reconcile_storage_root_missing_files,
    upsert_content_text_metadata,
    upsert_discovered_file,
    was_seen_after_cutoff,
)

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

