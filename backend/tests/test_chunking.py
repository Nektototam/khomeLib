"""Tests for improved conversational chunking."""

from __future__ import annotations

from app.services.conversational.chunking import build_conversational_chunks


def test_empty_text_returns_empty() -> None:
    assert build_conversational_chunks("") == []
    assert build_conversational_chunks("   ") == []


def test_short_paragraph_single_chunk() -> None:
    text = "This is a short paragraph."
    chunks = build_conversational_chunks(text, max_chunk_chars=200)
    assert len(chunks) == 1
    assert chunks[0]["text"] == text
    assert chunks[0]["locator"]["segmentIndex"] == 0


def test_multiple_paragraphs_get_indices() -> None:
    text = "Para one.\n\nPara two.\n\nPara three."
    chunks = build_conversational_chunks(text, max_chunk_chars=200)
    assert len(chunks) == 3
    assert [c["locator"]["segmentIndex"] for c in chunks] == [0, 1, 2]


def test_long_paragraph_splits_with_overlap() -> None:
    """A long paragraph is split into sentence-aware chunks with overlap."""

    sentences = [f"Sentence number {i} has enough words to be distinct." for i in range(10)]
    text = " ".join(sentences)
    chunks = build_conversational_chunks(
        text,
        max_chunk_chars=120,
        overlap_chars=100,
    )
    assert len(chunks) > 1
    # Every chunk should contain at least one sentence end.
    for chunk in chunks:
        assert chunk["text"].strip().endswith(".")
    # Overlap: second chunk should contain at least one sentence from the first chunk.
    assert "Sentence number 1" in chunks[1]["text"]


def test_chunk_size_respects_max() -> None:
    text = " ".join([f"Sentence {i} word." for i in range(50)])
    chunks = build_conversational_chunks(text, max_chunk_chars=200)
    assert all(len(c["text"]) <= 250 for c in chunks)  # small overshoot is fine


def test_russian_abbreviations_and_initials_stay_together() -> None:
    text = (
        "А. С. Пушкин писал, т. е. творил в XIX веке. "
        "Это вторая фраза о классике."
    )
    chunks = build_conversational_chunks(text, max_chunk_chars=50, overlap_chars=0)
    assert chunks[0]["text"] == "А. С. Пушкин писал, т. е. творил в XIX веке."
    assert chunks[1]["text"] == "Это вторая фраза о классике."
