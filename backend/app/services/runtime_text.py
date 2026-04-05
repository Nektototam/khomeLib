from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from uuid import UUID

from app.core.config import get_settings
from app.models.content_file import ContentFile
from app.models.content_text import ContentText
from app.models.text_chunk import TextChunk
from app.services.ingestion import ExtractedText, extract_text_on_demand


@dataclass(slots=True)
class RuntimeTextArtifact:
    content_file_id: UUID | None
    extracted_text: ExtractedText
    materialized_path: Path | None = None

    @property
    def has_text(self) -> bool:
        return self.extracted_text.has_text

    @property
    def full_text(self) -> str:
        return self.extracted_text.full_text or ""

    @property
    def chunks(self) -> list[str]:
        return self.extracted_text.chunks or []


def materialize_runtime_text_artifact(
    content_file: ContentFile | None,
) -> RuntimeTextArtifact | None:
    if content_file is None:
        return None

    extracted = extract_text_on_demand(content_file)
    materialized_path = None
    if extracted.has_text:
        materialized_path = write_runtime_text_artifact(content_file, extracted.full_text or "")

    return RuntimeTextArtifact(
        content_file_id=content_file.id,
        extracted_text=extracted,
        materialized_path=materialized_path,
    )


def write_runtime_text_artifact(content_file: ContentFile, text: str) -> Path:
    settings = get_settings()
    runtime_dir = settings.resolved_runtime_data_dir / "text-artifacts"
    runtime_dir.mkdir(parents=True, exist_ok=True)

    file_name = f"{content_file.id}.txt" if content_file.id is not None else "anonymous.txt"
    artifact_path = runtime_dir / file_name
    artifact_path.write_text(text, encoding="utf-8")
    return artifact_path


def resolve_chunk_text(
    chunk: TextChunk,
    runtime_artifact: RuntimeTextArtifact | None,
) -> str:
    if runtime_artifact is not None and runtime_artifact.has_text:
        full_text = runtime_artifact.full_text
        if chunk.char_start is not None and chunk.char_end is not None:
            safe_start = max(0, chunk.char_start)
            safe_end = min(len(full_text), chunk.char_end)
            if safe_start < safe_end:
                return full_text[safe_start:safe_end]

        runtime_chunks = runtime_artifact.chunks
        if 0 <= chunk.chunk_index < len(runtime_chunks):
            return runtime_chunks[chunk.chunk_index]

    return chunk.chunk_text or ""


def resolve_content_text(
    preferred_text: ContentText | None,
    runtime_artifact: RuntimeTextArtifact | None,
) -> tuple[str, str | None, int, str | None]:
    if runtime_artifact is not None and runtime_artifact.has_text:
        return (
            runtime_artifact.full_text,
            preferred_text.language if preferred_text is not None else runtime_artifact.extracted_text.language,
            len(runtime_artifact.full_text),
            preferred_text.extraction_method if preferred_text is not None else runtime_artifact.extracted_text.extraction_method,
        )

    if preferred_text is not None and (preferred_text.full_text or "").strip():
        return (
            preferred_text.full_text or "",
            preferred_text.language,
            preferred_text.char_count,
            preferred_text.extraction_method,
        )

    return "", None, 0, None
