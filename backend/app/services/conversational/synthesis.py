"""Cost-aware staged cross-book synthesis strategy (spec 022, E.2 / Phase 3).

Decides how deeply to synthesise voices from multiple books based on the user
query, the number of distinct voices already retrieved, and cost constraints.

The strategy is intentionally simple and deterministic so it can be unit-tested,
observed, and tuned without an LLM call.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class SynthesisDepth(str, Enum):
    """Depth of cross-book materialization / chunk retrieval."""

    LIGHT = "light"  # Stage 1: retrieval-time default, in-prompt synthesis.
    MEDIUM = "medium"  # Stage 2: moderate extra chunks, targeted books.
    DEEP = "deep"  # Stage 2: deep on-demand clustering, many chunks.


class SynthesisStage(int, Enum):
    """Which cost-aware stage is selected."""

    STAGE_1_IN_PROMPT = 1
    STAGE_2_ON_DEMAND = 2
    STAGE_3_PRECOMPUTE = 3  # Reserved for future background worker.


# Russian keywords that signal the user wants a deep comparison / synthesis.
# Kept in one place for easy tuning.
_DEEP_SYNTHESIS_TRIGGERS = {
    "сравни",
    "сравнение",
    "в чём различия",
    "различия",
    "противоположные",
    "синтез",
    "синтезируй",
    "как соотносятся",
    "соотносятся",
    "общее и различное",
    "дискуссия",
    "спор",
    "точки зрения",
    "позиции",
    "углубись",
    "подробнее",
    "детальнее",
}


@dataclass
class SynthesisPlan:
    """Result of the planner: what stage/depth to use and why."""

    stage: SynthesisStage
    depth: SynthesisDepth
    max_books: int
    max_chunks: int
    reason: str
    cross_book_requested: bool = False
    trace: dict[str, Any] = field(default_factory=dict)


@dataclass
class SynthesisResult:
    """Structured synthesis output for the final response.

    This is a target shape: the LLM still produces free text, but the chat
    service can use these fields to render UI affordances (divergences,
    suggested actions, source attribution).
    """

    summary: str
    voices: list[dict[str, Any]] = field(default_factory=list)
    divergences: list[str] = field(default_factory=list)
    synthesis_stage: int = 1
    depth: str = "light"


def _has_deep_trigger(query: str) -> bool:
    """True when the query contains explicit comparison/synthesis keywords."""

    lowered = query.lower()
    return any(trigger in lowered for trigger in _DEEP_SYNTHESIS_TRIGGERS)


def plan_synthesis(
    query: str,
    voice_count: int,
    *,
    requested_depth: SynthesisDepth | None = None,
) -> SynthesisPlan:
    """Pick the cheapest stage that can honour the request.

    Rules (in priority order):
    1. If the user explicitly requests deep synthesis via keywords or a tool
       parameter, use Stage 2 with the requested depth.
    2. If there are fewer than 2 distinct voices, there is nothing to synthesise
       cross-book — fall back to Stage 1 (default retrieval).
    3. Otherwise use Stage 1 in-prompt synthesis; the LLM can still ask for
       deeper retrieval via the retrieve_chunks tool if it needs more material.
    """

    trace: dict[str, Any] = {
        "voice_count": voice_count,
        "deep_trigger": _has_deep_trigger(query),
        "requested_depth": requested_depth.value if requested_depth else None,
    }

    # Explicit request from tool parameter takes precedence.
    if requested_depth in (SynthesisDepth.MEDIUM, SynthesisDepth.DEEP):
        plan = SynthesisPlan(
            stage=SynthesisStage.STAGE_2_ON_DEMAND,
            depth=requested_depth,
            max_books=8 if requested_depth == SynthesisDepth.MEDIUM else 10,
            max_chunks=80 if requested_depth == SynthesisDepth.MEDIUM else 120,
            reason=f"explicit tool depth={requested_depth.value}",
            cross_book_requested=True,
            trace=trace,
        )
        return plan

    # Keyword-driven deep comparison. We request cross-book retrieval even when
    # we have not yet fetched voices; the larger budget lets retrieval find them.
    if _has_deep_trigger(query):
        plan = SynthesisPlan(
            stage=SynthesisStage.STAGE_2_ON_DEMAND,
            depth=SynthesisDepth.DEEP,
            max_books=10,
            max_chunks=120,
            reason="deep synthesis keywords detected",
            cross_book_requested=True,
            trace=trace,
        )
        return plan

    # Default: Stage 1 in-prompt synthesis when cross-book, otherwise plain retrieval.
    if voice_count >= 2:
        plan = SynthesisPlan(
            stage=SynthesisStage.STAGE_1_IN_PROMPT,
            depth=SynthesisDepth.LIGHT,
            max_books=15,
            max_chunks=40,
            reason="cross-book voices present, default in-prompt synthesis",
            cross_book_requested=True,
            trace=trace,
        )
        return plan

    return SynthesisPlan(
        stage=SynthesisStage.STAGE_1_IN_PROMPT,
        depth=SynthesisDepth.LIGHT,
        max_books=15,
        max_chunks=40,
        reason="single voice or no voices, no cross-book synthesis needed",
        cross_book_requested=False,
        trace=trace,
    )


def format_divergence_block(divergences: list[str]) -> str:
    """Render a divergence section for the prompt when voices disagree."""

    if not divergences:
        return ""
    lines = ["ГДЕ АВТОРЫ РАСХОДЯТСЯ:"] + [f"- {d}" for d in divergences]
    return "\n".join(lines)
