"""Polyphony — keep distinct author voices distinct in cross-book synthesis (E.2).

Product principle P2 / NFR E.2: «Аристотель» is a *moderator of a debate between
authors*, not an averaging narrator. When a synthesis spans several books, every
synthesized claim must be attributable to a concrete book (with a locator), and an
unattributed compilation is forbidden. This module is pure (no DB / no I/O) so it is
cheap to unit-test and reuse from the chat orchestration.

A "voice" here is a single book (content item). The catalog does not yet carry a
structured author entity, so the book/title is the honest unit of distinguishable
voice — we never invent an author name we do not have.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

# A synthesis is only presented as a shared conclusion when at least this many
# distinct voices back it. Below the threshold there is no "debate" to moderate.
MIN_ATTRIBUTED_SOURCES = 2


@dataclass
class Voice:
    """One distinct author voice (a single book) within a synthesis."""

    content_item_id: str
    title: str
    knowledge_level: str = ""
    source: str = ""
    best_score: float = 0.0
    snippets: list[str] = field(default_factory=list)
    locators: list[dict[str, Any]] = field(default_factory=list)


def build_voices(hits: list[Any]) -> list[Voice]:
    """Group retrieval hits into distinct voices, preserving distinctness.

    Hits for the same book are merged into one ``Voice`` (collecting their snippets
    and locators); different books stay separate. Voices are ordered by their best
    score so the most relevant author leads. ``hits`` are ``RetrievalHit``-like
    objects exposing ``content_item_id``, ``title``, ``snippet``, ``locator``,
    ``score``, ``source`` and ``knowledge_level``.
    """

    voices: dict[str, Voice] = {}
    order: list[str] = []

    for hit in hits:
        cid = str(getattr(hit, "content_item_id", "") or "")
        if not cid:
            continue

        voice = voices.get(cid)
        if voice is None:
            voice = Voice(
                content_item_id=cid,
                title=getattr(hit, "title", None) or "Untitled",
                knowledge_level=getattr(hit, "knowledge_level", "") or "",
                source=getattr(hit, "source", "") or "",
            )
            voices[cid] = voice
            order.append(cid)

        score = float(getattr(hit, "score", 0.0) or 0.0)
        if score > voice.best_score:
            voice.best_score = score

        snippet = getattr(hit, "snippet", None)
        if snippet:
            voice.snippets.append(str(snippet))

        locator = getattr(hit, "locator", None)
        if locator:
            voice.locators.append(locator)

    ordered = [voices[cid] for cid in order]
    ordered.sort(key=lambda v: v.best_score, reverse=True)
    return ordered


def is_cross_book(voices: list[Voice]) -> bool:
    """True when the synthesis spans enough distinct voices to moderate a debate."""

    return len(voices) >= MIN_ATTRIBUTED_SOURCES


def format_voices_block(voices: list[Voice]) -> str:
    """Render an attributed prompt block listing each voice distinctly.

    The model is given each voice as its own entry (title + id + a representative
    snippet + a locator), so it can attribute every claim it synthesizes and never
    blend the authors into a single anonymous narrator.
    """

    lines: list[str] = []
    for index, voice in enumerate(voices, start=1):
        snippet = voice.snippets[0] if voice.snippets else ""
        locator = voice.locators[0] if voice.locators else {}
        lines.append(
            f"ГОЛОС {index}: {voice.title} (id={voice.content_item_id}, "
            f"уровень={voice.knowledge_level or 'unknown'})\n"
            f"  фрагмент: {snippet}\n"
            f"  локатор: {locator}"
        )
    return "ГОЛОСА АВТОРОВ (полифония — атрибутируй каждое утверждение):\n" + "\n".join(lines)


def polyphony_trace(voices: list[Voice]) -> dict[str, Any]:
    """Privacy-safe observability for the polyphony pass (ids/counts only)."""

    return {
        "voice_count": len(voices),
        "cross_book": is_cross_book(voices),
        "content_item_ids": [v.content_item_id for v in voices],
    }
