"""Improved text chunking for conversational retrieval (Phase 3 scale).

Builds on ``personal_content.build_search_segments`` by adding:
- a maximum chunk size;
- sentence-level splitting for oversized paragraphs;
- small overlap between neighbouring chunks so boundary concepts are not lost.

The chunker is language-agnostic: it splits on paragraph breaks, then on
sentence terminators (. ! ?), and keeps fragments whole where possible.
"""

from __future__ import annotations

from typing import Any

from razdel import sentenize

DEFAULT_MAX_CHUNK_CHARS = 1200
DEFAULT_OVERLAP_CHARS = 120


def _split_into_sentences(text: str) -> list[str]:
    """Split text into sentences via razdel (handles Russian abbreviations/initials)."""

    stripped = text.strip()
    if not stripped:
        return []
    return [segment.text.strip() for segment in sentenize(stripped) if segment.text.strip()]


def build_conversational_chunks(
    full_text: str,
    *,
    max_chunk_chars: int = DEFAULT_MAX_CHUNK_CHARS,
    overlap_chars: int = DEFAULT_OVERLAP_CHARS,
) -> list[dict[str, Any]]:
    """Build retrieval-ready chunks from raw book text.

    Strategy:
    1. Split on paragraph breaks.
    2. Short paragraphs become single chunks.
    3. Long paragraphs are split into sentences and merged back into chunks of
       ``max_chunk_chars`` with ``overlap_chars`` overlap.
    4. Each chunk keeps a ``segmentIndex`` locator and the raw text.
    """

    if not full_text or not full_text.strip():
        return []

    paragraphs = [p.strip() for p in full_text.split("\n\n") if p.strip()]
    if not paragraphs:
        paragraphs = [p.strip() for p in full_text.splitlines() if p.strip()]
    if not paragraphs:
        paragraphs = [full_text.strip()]

    chunks: list[dict[str, Any]] = []
    segment_index = 0

    for paragraph in paragraphs:
        if len(paragraph) <= max_chunk_chars:
            chunks.append(
                {
                    "text": paragraph,
                    "locator": {"segmentIndex": segment_index},
                }
            )
            segment_index += 1
            continue

        sentences = _split_into_sentences(paragraph)
        if not sentences:
            continue

        current_sentences: list[str] = []
        current_len = 0

        def flush() -> None:
            nonlocal segment_index, current_sentences, current_len
            if not current_sentences:
                return
            text = " ".join(current_sentences)
            chunks.append(
                {
                    "text": text,
                    "locator": {"segmentIndex": segment_index},
                }
            )
            segment_index += 1
            # Overlap: keep the last sentences that fit within overlap budget
            overlap_sentences: list[str] = []
            overlap_len = 0
            for sent in reversed(current_sentences):
                new_len = overlap_len + len(sent) + (1 if overlap_sentences else 0)
                if new_len <= overlap_chars:
                    overlap_sentences.insert(0, sent)
                    overlap_len = new_len
                else:
                    break
            current_sentences = overlap_sentences
            current_len = overlap_len

        for sentence in sentences:
            sentence_len = len(sentence)
            if current_len + sentence_len + (1 if current_sentences else 0) > max_chunk_chars:
                flush()
            current_sentences.append(sentence)
            current_len += sentence_len + (1 if current_len > 0 else 0)

        flush()

    return chunks
