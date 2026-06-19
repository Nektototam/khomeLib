"""Tests for context window trimming."""

from __future__ import annotations

from app.services.conversational.context_window import (
    estimate_tokens,
    trim_context_parts,
)


def test_estimate_tokens_is_positive() -> None:
    """Token estimate is proportional to length."""

    assert estimate_tokens("") == 1
    assert estimate_tokens("abcd") == 1
    assert estimate_tokens("abcdefghij") == 2


def test_trim_keeps_first_part_always() -> None:
    """Highest-priority part is never dropped."""

    parts = ["PERSONAL", "B" * 10000]
    result = trim_context_parts(parts, budget_chars=100)
    assert result.parts[0] == "PERSONAL"
    assert "B" * 10000 in result.dropped_parts


def test_trim_keeps_all_when_under_budget() -> None:
    """No parts dropped when total fits budget."""

    parts = ["a", "b", "c"]
    result = trim_context_parts(parts, budget_chars=100)
    assert result.parts == parts
    assert result.dropped_parts == []


def test_trim_respects_budget_order() -> None:
    """Parts are dropped greedily when budget is exceeded."""

    parts = ["first", "second", "third"]
    result = trim_context_parts(parts, budget_chars=10)
    # "first" kept (priority). "second" too big. "third" fits after "first".
    assert result.parts == ["first", "third"]
    assert "second" in result.dropped_parts
