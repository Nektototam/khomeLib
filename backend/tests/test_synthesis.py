"""Tests for cost-aware staged cross-book synthesis strategy."""

from __future__ import annotations

import pytest

from app.services.conversational.synthesis import (
    SynthesisDepth,
    SynthesisStage,
    format_divergence_block,
    plan_synthesis,
)


@pytest.mark.parametrize(
    ("query", "expected_stage", "expected_depth"),
    [
        ("сравни взгляды Ницше и Канта на мораль", SynthesisStage.STAGE_2_ON_DEMAND, SynthesisDepth.DEEP),
        ("как соотносятся позиции авторов?", SynthesisStage.STAGE_2_ON_DEMAND, SynthesisDepth.DEEP),
        ("синтезируй идеи", SynthesisStage.STAGE_2_ON_DEMAND, SynthesisDepth.DEEP),
        ("в чём различия между книгами", SynthesisStage.STAGE_2_ON_DEMAND, SynthesisDepth.DEEP),
        ("дай общее резюме", SynthesisStage.STAGE_1_IN_PROMPT, SynthesisDepth.LIGHT),
        ("расскажи о сверхчеловеке", SynthesisStage.STAGE_1_IN_PROMPT, SynthesisDepth.LIGHT),
    ],
)
def test_deep_triggers_force_stage_2(query, expected_stage, expected_depth) -> None:
    """Explicit comparison/synthesis keywords select Stage 2 regardless of voice count."""

    plan = plan_synthesis(query, voice_count=0)
    assert plan.stage == expected_stage
    assert plan.depth == expected_depth


def test_explicit_depth_parameter_overrides_keywords() -> None:
    """Tool parameter depth=medium/deep forces Stage 2 even without keywords."""

    plan = plan_synthesis(
        "просто расскажи",
        voice_count=0,
        requested_depth=SynthesisDepth.MEDIUM,
    )
    assert plan.stage == SynthesisStage.STAGE_2_ON_DEMAND
    assert plan.depth == SynthesisDepth.MEDIUM
    assert plan.max_books == 8
    assert plan.max_chunks == 80


def test_explicit_deep_parameter_uses_larger_budget() -> None:
    """depth=deep gets the largest retrieval budget."""

    plan = plan_synthesis(
        "просто расскажи",
        voice_count=0,
        requested_depth=SynthesisDepth.DEEP,
    )
    assert plan.stage == SynthesisStage.STAGE_2_ON_DEMAND
    assert plan.depth == SynthesisDepth.DEEP
    assert plan.max_books == 10
    assert plan.max_chunks == 120


def test_cross_book_without_keywords_uses_stage_1() -> None:
    """When ≥2 voices exist but no deep keyword, default to cheap Stage 1."""

    plan = plan_synthesis("что такое добро?", voice_count=2)
    assert plan.stage == SynthesisStage.STAGE_1_IN_PROMPT
    assert plan.depth == SynthesisDepth.LIGHT
    assert plan.cross_book_requested is True


def test_single_voice_uses_stage_1_no_cross_book() -> None:
    """Single voice cannot be cross-book synthesised."""

    plan = plan_synthesis("что такое добро?", voice_count=1)
    assert plan.stage == SynthesisStage.STAGE_1_IN_PROMPT
    assert plan.depth == SynthesisDepth.LIGHT
    assert plan.cross_book_requested is False


def test_plan_trace_includes_decision_signals() -> None:
    """Planner exposes signals used for the decision."""

    plan = plan_synthesis("сравни", voice_count=0)
    assert plan.trace["voice_count"] == 0
    assert plan.trace["deep_trigger"] is True
    assert plan.trace["requested_depth"] is None


def test_format_divergence_block_empty() -> None:
    """Empty divergences render to empty string."""

    assert format_divergence_block([]) == ""


def test_format_divergence_block_renders_section() -> None:
    """Divergences are rendered as a attributed prompt section."""

    block = format_divergence_block(["Автор А видит X; Автор B видит Y"])
    assert "ГДЕ АВТОРЫ РАСХОДЯТСЯ" in block
    assert "Автор А видит X" in block
