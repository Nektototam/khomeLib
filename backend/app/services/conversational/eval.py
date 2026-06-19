"""Lightweight eval framework for the conversational core (Phase 3).

Provides deterministic, template-based judges that can later be replaced by
LLM-as-judge calls. The goal is to get reproducible regression signals without
adding latency/cost to the production chat path.

Judges:
- CitationFaithfulnessJudge: did the assistant ground claims in provided sources?
- SynthesisQualityJudge: does a cross-book response attribute voices and surface
  divergences?

These are intended for offline eval / golden sets / CI, not per-turn blocking.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any


@dataclass
class JudgeResult:
    """Result of an offline judge."""

    score: float  # 0.0 .. 1.0
    passed: bool
    explanation: str
    details: dict[str, Any]


class CitationFaithfulnessJudge:
    """Judge whether the assistant response is grounded in the provided sources.

    For MVP this is a deterministic heuristic:
    - penalise external knowledge claims ("вообще", "в целом", "как известно");
    - reward presence of source titles / locator tokens from the source list;
    - require at least one concrete citation when sources are non-empty.

    Future: replace heuristic with an LLM judge that compares response to sources.
    """

    # Phrases that often signal unsourced generalisation.
    _HALLUCINATION_HINTS = (
        "как известно",
        "общеизвестно",
        "вообще говоря",
        "в целом",
        "все знают",
        "в общем",
    )

    def __init__(self, min_citation_ratio: float = 0.5) -> None:
        self.min_citation_ratio = min_citation_ratio

    def judge(self, response: str, sources: list[dict[str, Any]]) -> JudgeResult:
        if not sources:
            return JudgeResult(
                score=1.0,
                passed=True,
                explanation="No sources provided; nothing to verify.",
                details={"source_count": 0},
            )

        if not response:
            return JudgeResult(
                score=0.0,
                passed=False,
                explanation="Empty response with non-empty sources.",
                details={"source_count": len(sources)},
            )

        lowered = response.lower()
        hallucination_hits = sum(
            1 for hint in self._HALLUCINATION_HINTS if hint in lowered
        )

        cited_count = 0
        citation_signals: list[str] = []
        for source in sources:
            title = (source.get("title") or "").strip()
            if title and title.lower() in lowered:
                cited_count += 1
                citation_signals.append(f"title:{title}")
                continue
            # Locator signals: segmentIndex / chapter / page
            locator = source.get("locator") or {}
            segment_index = locator.get("segmentIndex")
            if segment_index is not None and f"{segment_index}" in response:
                cited_count += 1
                citation_signals.append(f"segmentIndex:{segment_index}")
                continue
            # Snippet overlap: at least one significant word from snippet present
            snippet = (source.get("snippet") or "").lower()
            words = [w for w in re.findall(r"[\w']{5,}", snippet) if w]
            if words and any(word in lowered for word in words[:3]):
                cited_count += 1
                citation_signals.append("snippet_word")

        ratio = cited_count / len(sources)
        # Penalise hallucination hints
        hallucination_penalty = min(hallucination_hits * 0.15, 0.45)
        score = max(0.0, ratio - hallucination_penalty)
        passed = score >= self.min_citation_ratio

        return JudgeResult(
            score=round(score, 2),
            passed=passed,
            explanation=(
                f"Cited {cited_count}/{len(sources)} sources "
                f"(ratio={ratio:.2f}, hallucination_penalty={hallucination_penalty:.2f})."
            ),
            details={
                "source_count": len(sources),
                "cited_count": cited_count,
                "citation_signals": citation_signals,
                "hallucination_hits": hallucination_hits,
            },
        )


class SynthesisQualityJudge:
    """Judge cross-book synthesis quality (E.2).

    Checks:
    - response mentions at least two distinct book titles (attribution);
    - response contains a divergence section ("где авторы расходятся",
      "расхождения", "различия");
    - no obviously unsourced synthesis claims.

    Future: LLM judge for semantic faithfulness of the divergence summary.
    """

    _DIVERGENCE_MARKERS = (
        "где авторы расходятся",
        "расхождения",
        "различия",
        "противоположные",
        "positions differ",
    )

    def __init__(
        self,
        min_attributed_voices: int = 2,
        require_divergence_section: bool = True,
    ) -> None:
        self.min_attributed_voices = min_attributed_voices
        self.require_divergence_section = require_divergence_section

    def judge(
        self,
        response: str,
        voices: list[dict[str, Any]],
    ) -> JudgeResult:
        if len(voices) < self.min_attributed_voices:
            return JudgeResult(
                score=1.0,
                passed=True,
                explanation="Not enough voices for cross-book synthesis; N/A.",
                details={"voice_count": len(voices)},
            )

        if not response:
            return JudgeResult(
                score=0.0,
                passed=False,
                explanation="Empty cross-book response.",
                details={"voice_count": len(voices)},
            )

        lowered = response.lower()
        attributed_titles: list[str] = []
        for voice in voices:
            title = (voice.get("title") or "").strip()
            if title and title.lower() in lowered:
                attributed_titles.append(title)

        has_divergence = any(marker in lowered for marker in self._DIVERGENCE_MARKERS)

        details = {
            "voice_count": len(voices),
            "attributed_titles": attributed_titles,
            "attributed_count": len(attributed_titles),
            "has_divergence_section": has_divergence,
        }

        if len(attributed_titles) < self.min_attributed_voices:
            return JudgeResult(
                score=0.0,
                passed=False,
                explanation=(
                    f"Response attributes only {len(attributed_titles)} "
                    f"book(s); required {self.min_attributed_voices}."
                ),
                details=details,
            )

        if self.require_divergence_section and not has_divergence:
            return JudgeResult(
                score=0.5,
                passed=False,
                explanation=(
                    "Response attributes voices but lacks a divergence section."
                ),
                details=details,
            )

        return JudgeResult(
            score=1.0,
            passed=True,
            explanation=(
                "Response attributes multiple voices and includes a "
                "divergence section."
            ),
            details=details,
        )


def run_eval_turn(
    response: str,
    sources: list[dict[str, Any]],
    voices: list[dict[str, Any]],
) -> dict[str, Any]:
    """Run the full offline eval suite on one assistant response."""

    citation = CitationFaithfulnessJudge().judge(response, sources)
    synthesis = SynthesisQualityJudge().judge(response, voices)
    return {
        "citation_faithfulness": {
            "score": citation.score,
            "passed": citation.passed,
            "explanation": citation.explanation,
            "details": citation.details,
        },
        "synthesis_quality": {
            "score": synthesis.score,
            "passed": synthesis.passed,
            "explanation": synthesis.explanation,
            "details": synthesis.details,
        },
        "overall_passed": citation.passed and synthesis.passed,
    }
