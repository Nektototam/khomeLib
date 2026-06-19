"""Cost and latency observability for the conversational core (Phase 3).

Collects structured metrics from retrieval traces emitted by each chat turn.
Designed for local aggregate analysis (no external service dependency); the
data can be queried via an admin endpoint or exported to logs/files.

Metrics are privacy-safe: counts, ids, timings — never user text.
"""

from __future__ import annotations

import logging
import time
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any

logger = logging.getLogger(__name__)


@dataclass
class TurnMetrics:
    """Structured metrics for a single conversational turn."""

    turn_id: str = ""
    user_id: str = ""
    provider: str = "unknown"
    model: str = "unknown"

    # Retrieval
    personal_hits: int = 0
    coarse_hits: int = 0
    fine_hits: int = 0
    ondemand_books: int = 0
    embedding_calls: int = 0

    # Tool loop
    tool_calls: int = 0
    tool_names: list[str] = field(default_factory=list)

    # Timing (seconds)
    retrieval_duration_s: float = 0.0
    llm_duration_s: float = 0.0
    total_duration_s: float = 0.0

    # Memory
    memory_turns_used: int = 0
    context_trimmed: bool = False

    # Cross-book synthesis
    cross_book: bool = False
    voice_count: int = 0

    def to_log_dict(self) -> dict[str, Any]:
        """Flat dict suitable for structured logging (no user text)."""
        return {
            "turn_id": self.turn_id,
            "provider": self.provider,
            "model": self.model,
            "personal_hits": self.personal_hits,
            "coarse_hits": self.coarse_hits,
            "fine_hits": self.fine_hits,
            "ondemand_books": self.ondemand_books,
            "embedding_calls": self.embedding_calls,
            "tool_calls": self.tool_calls,
            "tool_names": self.tool_names,
            "retrieval_duration_s": round(self.retrieval_duration_s, 3),
            "llm_duration_s": round(self.llm_duration_s, 3),
            "total_duration_s": round(self.total_duration_s, 3),
            "memory_turns_used": self.memory_turns_used,
            "context_trimmed": self.context_trimmed,
            "cross_book": self.cross_book,
            "voice_count": self.voice_count,
        }


@contextmanager
def timed_section(metrics: TurnMetrics, field_name: str):
    """Context manager to time a section and assign to a metrics field."""
    start = time.perf_counter()
    try:
        yield
    finally:
        elapsed = time.perf_counter() - start
        setattr(metrics, field_name, elapsed)


def extract_metrics_from_trace(trace: dict[str, Any] | None) -> TurnMetrics:
    """Build TurnMetrics from a retrieval_trace dict (post-hoc extraction).

    This is the non-invasive path: existing traces already carry the data,
    we just structure it for aggregation.
    """
    if not trace:
        return TurnMetrics()

    polyphony = trace.get("polyphony") or {}
    retrieval = trace.get("retrieval") or {}

    return TurnMetrics(
        provider=trace.get("provider", "unknown"),
        model=trace.get("model", "unknown"),
        personal_hits=retrieval.get("personal_hits", 0),
        coarse_hits=retrieval.get("coarse_hits", 0),
        fine_hits=retrieval.get("fine_hits", 0),
        ondemand_books=retrieval.get("ondemand_books", 0),
        memory_turns_used=trace.get("memory_turns", 0),
        context_trimmed=bool(
            trace.get("context_trimmed_hits") or trace.get("context_trimmed_history")
        ),
        cross_book=polyphony.get("cross_book", False),
        voice_count=polyphony.get("voice_count", 0),
    )


def log_turn_metrics(metrics: TurnMetrics) -> None:
    """Emit structured metrics to the application log (JSON-friendly)."""
    logger.info("conversational_turn_metrics %s", metrics.to_log_dict())
