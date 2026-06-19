"""Tests for LLM-as-judge wrapper (ConversationalLlmJudge).

These tests use a fake/template LlmClient so they run offline and fast.
"""

from __future__ import annotations

import pytest

from app.services.conversational.llm_client import LlmClient
from app.services.conversational.llm_judge import ConversationalLlmJudge, LlmJudgeResult

pytestmark = pytest.mark.anyio


class FakeTemplateLlmClient:
    """Minimal fake LlmClient that pretends to be the template provider."""

    provider = "template"

    async def chat(self, **kwargs: object) -> str:
        return "template echo"


@pytest.fixture
def judge() -> ConversationalLlmJudge:
    return ConversationalLlmJudge(llm_client=FakeTemplateLlmClient())


async def test_judge_citation_passes_when_title_mentioned(judge: ConversationalLlmJudge) -> None:
    response = "As Aristotle writes in Nicomachean Ethics, virtue is the mean."
    sources = [{"title": "Nicomachean Ethics", "snippet": "virtue is the mean"}]
    result = await judge.judge_citation(response, sources)
    assert isinstance(result, LlmJudgeResult)
    assert result.passed is True
    assert result.score == 1.0


async def test_judge_citation_fails_on_hallucination_hint(judge: ConversationalLlmJudge) -> None:
    response = "As is well known, Plato always spoke about will."
    sources = [{"title": "The Republic", "snippet": "justice"}]
    result = await judge.judge_citation(response, sources)
    assert result.passed is False
    assert result.score == 0.0


async def test_judge_citation_no_sources_is_na(judge: ConversationalLlmJudge) -> None:
    result = await judge.judge_citation("hello", [])
    assert result.passed is True
    assert result.score == 1.0


async def test_judge_synthesis_passes_with_two_voices_and_divergence(
    judge: ConversationalLlmJudge,
) -> None:
    response = (
        "In 'Nicomachean Ethics' happiness is activity. "
        "In 'The Republic' it is knowledge of ideas. "
        "Где авторы расходятся: practice vs theory."
    )
    voices = [
        {"title": "Nicomachean Ethics", "snippets": ["happiness is activity"]},
        {"title": "The Republic", "snippets": ["knowledge of ideas"]},
    ]
    result = await judge.judge_synthesis(response, voices)
    assert result.passed is True
    assert result.score == 1.0


async def test_judge_synthesis_fails_without_divergence(judge: ConversationalLlmJudge) -> None:
    response = "'Nicomachean Ethics' says X. 'The Republic' says Y."
    voices = [
        {"title": "Nicomachean Ethics", "snippets": ["X"]},
        {"title": "The Republic", "snippets": ["Y"]},
    ]
    result = await judge.judge_synthesis(response, voices)
    assert result.passed is False


async def test_judge_synthesis_na_for_single_voice(judge: ConversationalLlmJudge) -> None:
    result = await judge.judge_synthesis("summary", [{"title": "Book A"}])
    assert result.passed is True
    assert result.score == 1.0


def test_from_settings_uses_template_by_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "template")
    client = LlmClient.from_settings()
    assert client.provider == "template"
