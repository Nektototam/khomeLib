"""Unit tests for the polyphony module (E.2 — distinct author voices).

Pure, DB-free tests for the cross-book attribution contract:
- distinct books stay distinct voices; same book merges,
- cross-book requires at least two voices,
- the prompt block attributes every voice (title + locator),
- the trace is privacy-safe (ids/counts only).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.services.conversational import polyphony


@dataclass
class FakeHit:
    content_item_id: str
    title: str
    snippet: str = ""
    locator: dict[str, Any] | None = None
    score: float = 0.0
    source: str = "fine"
    knowledge_level: str = "personal_read"


def test_build_voices_groups_same_book_and_keeps_distinct_books():
    hits = [
        FakeHit("book-a", "Заратустра", snippet="сверхчеловек", locator={"segmentIndex": 1}, score=0.9),
        FakeHit("book-a", "Заратустра", snippet="воля к власти", locator={"segmentIndex": 2}, score=0.7),
        FakeHit("book-b", "Братья Карамазовы", snippet="свобода и страдание", locator={"segmentIndex": 5}, score=0.8),
    ]

    voices = polyphony.build_voices(hits)

    assert len(voices) == 2
    # Highest best_score leads.
    assert voices[0].content_item_id == "book-a"
    assert voices[0].best_score == 0.9
    assert voices[0].snippets == ["сверхчеловек", "воля к власти"]
    assert voices[0].locators == [{"segmentIndex": 1}, {"segmentIndex": 2}]
    assert voices[1].content_item_id == "book-b"


def test_build_voices_skips_hits_without_id():
    hits = [FakeHit("", "Без id"), FakeHit("book-a", "Заратустра", score=0.5)]

    voices = polyphony.build_voices(hits)

    assert [v.content_item_id for v in voices] == ["book-a"]


def test_is_cross_book_requires_two_voices():
    one = [polyphony.Voice("book-a", "Заратустра")]
    two = [polyphony.Voice("book-a", "Заратустра"), polyphony.Voice("book-b", "Карамазовы")]

    assert polyphony.is_cross_book(one) is False
    assert polyphony.is_cross_book(two) is True


def test_format_voices_block_attributes_each_voice():
    voices = [
        polyphony.Voice(
            "book-a",
            "Заратустра",
            knowledge_level="personal_read",
            snippets=["сверхчеловек"],
            locators=[{"segmentIndex": 1}],
        ),
        polyphony.Voice(
            "book-b",
            "Братья Карамазовы",
            knowledge_level="ondemand",
            snippets=["свобода и страдание"],
            locators=[{"segmentIndex": 5}],
        ),
    ]

    block = polyphony.format_voices_block(voices)

    assert "ГОЛОСА АВТОРОВ" in block
    # Each voice is attributed with title + id + locator.
    assert "Заратустра" in block
    assert "id=book-a" in block
    assert "segmentIndex" in block
    assert "Братья Карамазовы" in block
    assert "id=book-b" in block


def test_polyphony_trace_is_privacy_safe():
    voices = [
        polyphony.Voice("book-a", "Заратустра", snippets=["личный текст"]),
        polyphony.Voice("book-b", "Карамазовы", snippets=["ещё личный текст"]),
    ]

    trace = polyphony.polyphony_trace(voices)

    assert trace == {
        "voice_count": 2,
        "cross_book": True,
        "content_item_ids": ["book-a", "book-b"],
    }
    # No raw snippets leak into the trace.
    assert "snippets" not in trace
    assert "личный текст" not in str(trace)


def test_polyphony_trace_single_voice_not_cross_book():
    voices = [polyphony.Voice("book-a", "Заратустра")]

    trace = polyphony.polyphony_trace(voices)

    assert trace["voice_count"] == 1
    assert trace["cross_book"] is False


def test_system_prompt_carries_polyphony_principle():
    from app.services.conversational.chat_service import WINNING_SYSTEM_PROMPT

    # E.2: the "moderator of a debate" principle must be present so the model
    # attributes claims and surfaces divergences instead of homogenizing voices.
    assert "ПОЛИФОНИЯ" in WINNING_SYSTEM_PROMPT
    assert "Где авторы расходятся" in WINNING_SYSTEM_PROMPT
