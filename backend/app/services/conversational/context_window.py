"""Context window budgeting for the conversational core (Phase 3 scale).

Small local models (qwen3.5:4b baseline) have tight context windows. This module
provides deterministic trimming so the prompt stays within a token budget while
preserving the highest-priority signals in order:

1. System prompt
2. Personal context + notes + long-term profile
3. Retrieved hits (truncated by score)
4. Polyphony / cross-book voices
5. Conversation history

The tokenizer estimate is intentionally cheap (characters / 4) so it does not add
latency or dependencies. Future work can swap in a real tokenizer.
"""

from __future__ import annotations

from dataclasses import dataclass, field

# Conservative character budget assuming ~4 chars/token. This leaves headroom for
# the system prompt, tool schemas, and LLM response generation.
DEFAULT_CHAR_BUDGET = 6000


@dataclass
class TrimResult:
    """Result of trimming a context block to a budget."""

    parts: list[str]
    estimated_tokens: int
    budget: int
    dropped_parts: list[str] = field(default_factory=list)


def estimate_tokens(text: str) -> int:
    """Cheap token estimate: ~4 characters per token for CJK/latin mixed text."""

    return max(1, len(text) // 4)


def trim_context_parts(
    parts: list[str],
    *,
    budget_chars: int = DEFAULT_CHAR_BUDGET,
    reserve_chars: int = 500,
) -> TrimResult:
    """Trim context parts from the end until the total fits the budget.

    ``parts`` are assumed to be ordered by priority (most important first).
    The function never drops the first part (personal context) so the companion
    always retains the user's signals.
    """

    effective_budget = budget_chars - reserve_chars
    if effective_budget <= 0:
        effective_budget = budget_chars

    kept: list[str] = []
    dropped: list[str] = []
    current_len = 0

    for index, part in enumerate(parts):
        part_len = len(part)
        if index == 0:
            # Always keep the highest-priority part (personal context).
            kept.append(part)
            current_len += part_len
            continue
        if current_len + part_len <= effective_budget:
            kept.append(part)
            current_len += part_len
        else:
            dropped.append(part)

    total_text = "\n\n".join(kept)
    return TrimResult(
        parts=kept,
        estimated_tokens=estimate_tokens(total_text),
        budget=budget_chars,
        dropped_parts=dropped,
    )
