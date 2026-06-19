"""Golden eval tests for LLM-as-judge judges (deterministic MVP).

These tests encode the expected behaviour of CitationFaithfulnessJudge and
SynthesisQualityJudge. They act as regression guards for spec 022 E.1/E.2.
"""

from __future__ import annotations

from app.services.conversational.eval import (
    CitationFaithfulnessJudge,
    SynthesisQualityJudge,
    run_eval_turn,
)

# --- Citation faithfulness ---


def test_faithful_response_citing_sources_passes() -> None:
    """Response that cites source titles passes."""

    response = "Как отмечается в 'Слове о полку Игореве', дождь символизирует печаль."
    sources = [{"title": "Слово о полку Игореве", "snippet": "дождь и печаль"}]
    result = CitationFaithfulnessJudge().judge(response, sources)
    assert result.passed is True
    assert result.score > 0.5


def test_unfaithful_generalisation_fails() -> None:
    """Response with unsourced generalisation phrases fails."""

    response = "Как известно всем, Ницше всегда говорил о силе воли."
    sources = [{"title": "Так говорил Заратустра", "snippet": "Übermensch"}]
    result = CitationFaithfulnessJudge().judge(response, sources)
    assert result.passed is False


def test_empty_response_with_sources_fails() -> None:
    """Empty response is unfaithful when sources exist."""

    result = CitationFaithfulnessJudge().judge("", [{"title": "X"}])
    assert result.passed is False
    assert result.score == 0.0


def test_no_sources_is_not_applicable() -> None:
    """No sources means nothing to verify."""

    result = CitationFaithfulnessJudge().judge("hello", [])
    assert result.passed is True
    assert result.score == 1.0


# --- Synthesis quality ---


def test_cross_book_with_attribution_and_divergence_passes() -> None:
    """Properly attributed response with divergence section passes."""

    response = (
        "'Книга А' утверждает X. 'Книга Б' утверждает Y. "
        "Где авторы расходятся: А делает акцент на X, тогда как Б отстаивает Y."
    )
    voices = [
        {"title": "Книга А"},
        {"title": "Книга Б"},
    ]
    result = SynthesisQualityJudge().judge(response, voices)
    assert result.passed is True
    assert result.score == 1.0


def test_cross_book_without_divergence_fails() -> None:
    """Attribution present but no divergence section fails."""

    response = "'Книга А' говорит X. 'Книга Б' говорит Y."
    voices = [{"title": "Книга А"}, {"title": "Книга Б"}]
    result = SynthesisQualityJudge().judge(response, voices)
    assert result.passed is False
    assert result.score == 0.5


def test_cross_book_without_attribution_fails() -> None:
    """No attribution fails."""

    response = "Авторы думают по-разному. Где авторы расходятся: они не согласны."
    voices = [{"title": "Книга А"}, {"title": "Книга Б"}]
    result = SynthesisQualityJudge().judge(response, voices)
    assert result.passed is False
    assert result.score == 0.0


def test_single_voice_is_not_applicable() -> None:
    """Single voice cannot be cross-book synthesised."""

    result = SynthesisQualityJudge().judge("just a summary", [{"title": "Книга А"}])
    assert result.passed is True
    assert result.score == 1.0


# --- Full eval suite ---


def test_run_eval_turn_overall_pass() -> None:
    """run_eval_turn aggregates judges correctly."""

    response = (
        "'Книга А' утверждает X. 'Книга Б' утверждает Y. "
        "Где авторы расходятся: разные акценты."
    )
    sources = [{"title": "Книга А"}, {"title": "Книга Б"}]
    voices = [{"title": "Книга А"}, {"title": "Книга Б"}]
    result = run_eval_turn(response, sources, voices)
    assert result["citation_faithfulness"]["passed"] is True
    assert result["synthesis_quality"]["passed"] is True
    assert result["overall_passed"] is True


def test_run_eval_turn_overall_fail() -> None:
    """run_eval_turn fails when synthesis lacks attribution."""

    response = "Авторы думают по-разному."
    sources = [{"title": "Книга А"}]
    voices = [{"title": "Книга А"}, {"title": "Книга Б"}]
    result = run_eval_turn(response, sources, voices)
    assert result["overall_passed"] is False
