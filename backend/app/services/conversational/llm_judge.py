"""LLM-as-judge for conversational quality (Phase 3).

Provides judge prompts that score assistant responses on:
- citation_faithfulness: are claims grounded in the provided sources?
- synthesis_quality: for cross-book responses, is attribution present and are
  divergences surfaced?

The judge is implemented as a wrapper around LlmClient. In production it can use
a real model (Gemini or OpenAI-compatible). For CI/offline use the ``template``
provider returns a deterministic parseable response.

All prompts demand JSON output so results are machine-readable.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

from .llm_client import LlmClient

logger = logging.getLogger(__name__)


class _JudgeResponseSchema(BaseModel):
    """Structured JSON output schema for LLM judge evaluations."""

    score: float
    passed: bool
    explanation: str


@dataclass
class LlmJudgeResult:
    """Structured result from an LLM judge."""

    score: float  # 0.0 .. 1.0
    passed: bool
    explanation: str


_CITATION_PROMPT = """Ты — строгий рецензент. Оцени, насколько ответ опирается ТОЛЬКО на источники.

Источники:
{sources}

Ответ ассистента:
{response}

Выдай JSON:
{{
  "score": <float 0..1>,
  "passed": <bool>,
  "explanation": "<краткое обоснование>"
}}

passed=true если ответ не выдумывает факты вне источников
и содержит конкретные ссылки (названия, локаторы, цитаты)."""


_SYNTHESIS_PROMPT = """Ты — строгий рецензент. Оцени качество кросс-книжного синтеза.

Голоса (книги):
{voices}

Ответ ассистента:
{response}

Выдай JSON:
{{
  "score": <float 0..1>,
  "passed": <bool>,
  "explanation": "<краткое обоснование>"
}}

passed=true если:
1. Каждое утверждение атрибутировано конкретной книге;
2. Есть явная секция "Где авторы расходятся" или эквивалент;
3. Нет безатрибутной компиляции.

Если голосов меньше 2, считай оценку неприменимой
и выдай score=1.0, passed=true, explanation="N/A"."""


class ConversationalLlmJudge:
    """LLM-as-judge for citation faithfulness and synthesis quality."""

    def __init__(self, llm_client: LlmClient | None = None) -> None:
        self.llm = llm_client or LlmClient.from_settings()

    def _format_sources(self, sources: list[dict[str, Any]]) -> str:
        lines = []
        for i, src in enumerate(sources, 1):
            title = src.get("title") or "Untitled"
            snippet = (src.get("snippet") or "")[:200]
            lines.append(f"{i}. {title}\n{snippet}")
        return "\n\n".join(lines) if lines else "(нет источников)"

    def _format_voices(self, voices: list[dict[str, Any]]) -> str:
        lines = []
        for i, v in enumerate(voices, 1):
            title = v.get("title") or "Untitled"
            snippets = " ".join(v.get("snippets", []))[:200]
            lines.append(f"{i}. {title}\n{snippets}")
        return "\n\n".join(lines) if lines else "(меньше 2 голосов)"

    @staticmethod
    def _parse_titles(formatted_context: str) -> list[str]:
        """Parse numbered title lines from formatted source/voice blocks."""
        titles: list[str] = []
        for line in formatted_context.split("\n\n"):
            first = line.split("\n")[0].strip()
            if not first:
                continue
            # Strip leading "N. " prefix if present.
            if ". " in first[:4]:
                first = first.split(". ", 1)[1]
            titles.append(first)
        return titles

    def _template_judge(
        self,
        prompt_template: str,
        response: str,
        formatted_context: str,
    ) -> LlmJudgeResult:
        """Deterministic judge for the template provider (offline/CI)."""

        is_citation = prompt_template is _CITATION_PROMPT
        lowered = response.lower()
        titles = self._parse_titles(formatted_context)

        if is_citation:
            if not formatted_context or formatted_context == "(нет источников)":
                return LlmJudgeResult(
                    score=1.0,
                    passed=True,
                    explanation="No sources provided; N/A.",
                )
            def _title_mentioned(title: str) -> bool:
                lowered_title = title.lower()
                if lowered_title in lowered:
                    return True
                # Allow inflected forms: any significant word from the title.
                words = [w for w in lowered_title.split() if len(w) >= 5]
                return any(word in lowered for word in words)

            passed = bool(
                any(_title_mentioned(title) for title in titles)
                or any(ch.isdigit() for ch in response)
            )
            hints = ("как известно", "общеизвестно", "все знают")
            if any(h in lowered for h in hints):
                passed = False
            return LlmJudgeResult(
                score=1.0 if passed else 0.0,
                passed=passed,
                explanation="template citation heuristic",
            )

        if len(titles) < 2:
            return LlmJudgeResult(
                score=1.0,
                passed=True,
                explanation="Less than 2 voices; N/A.",
            )
        attributed = sum(1 for title in titles if title.lower() in lowered)
        has_divergence = "где авторы расходятся" in lowered or "расхождения" in lowered
        passed = attributed >= 2 and has_divergence
        return LlmJudgeResult(
            score=1.0 if passed else 0.0,
            passed=passed,
            explanation="template synthesis heuristic",
        )

    async def _judge(
        self,
        prompt_template: str,
        response: str,
        formatted_context: str,
    ) -> LlmJudgeResult:
        # Offline deterministic path for the template provider.
        if getattr(self.llm, "provider", None) == "template":
            return self._template_judge(prompt_template, response, formatted_context)

        prompt = prompt_template.format(
            response=response,
            sources=formatted_context,
            voices=formatted_context,
        )
        messages = [
            {"role": "system", "content": "Ты выдаёшь только JSON."},
            {"role": "user", "content": prompt},
        ]
        try:
            chat_kwargs: dict[str, Any] = {}
            if isinstance(self.llm, LlmClient):
                chat_kwargs["response_schema"] = _JudgeResponseSchema
            raw = await self.llm.chat(
                messages=messages,
                tools=None,
                stream=False,
                temperature=0.0,
                max_tokens=400,
                **chat_kwargs,
            )
            content = raw
            if hasattr(raw, "choices"):
                content = raw.choices[0].message.content
            elif isinstance(raw, dict):
                content = raw.get("message", {}).get("content", "")
            # Template adapter returns a string-like content already.
            content = str(content).strip()
            # Try to extract JSON from markdown code fence if present.
            if "```" in content:
                content = content.split("```")[1].strip("json").strip()
            data = json.loads(content)
            return LlmJudgeResult(
                score=float(data.get("score", 0.0)),
                passed=bool(data.get("passed", False)),
                explanation=str(data.get("explanation", "no explanation")),
            )
        except Exception as exc:
            logger.exception("llm judge parsing failed: %s", exc)
            return LlmJudgeResult(
                score=0.0,
                passed=False,
                explanation=f"judge failed: {exc}",
            )

    async def judge_citation(
        self,
        response: str,
        sources: list[dict[str, Any]],
    ) -> LlmJudgeResult:
        """Judge whether the response is grounded in the provided sources."""

        return await self._judge(
            _CITATION_PROMPT,
            response,
            self._format_sources(sources),
        )

    async def judge_synthesis(
        self,
        response: str,
        voices: list[dict[str, Any]],
    ) -> LlmJudgeResult:
        """Judge cross-book synthesis quality."""

        return await self._judge(
            _SYNTHESIS_PROMPT,
            response,
            self._format_voices(voices),
        )
