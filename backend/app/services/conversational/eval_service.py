"""Admin-facing evaluation runner for the conversational core.

The runner executes the golden dataset against the LLM-as-judge and returns
aggregate metrics. It is intentionally lightweight and runs synchronously in
the request thread; the dataset is small enough that this is acceptable.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from .eval_dataset import EvalExample, get_eval_dataset
from .llm_client import LlmClient
from .llm_judge import ConversationalLlmJudge, LlmJudgeResult


async def run_conversational_eval(
    judge: ConversationalLlmJudge | None = None,
) -> dict[str, Any]:
    """Run the golden dataset through the LLM judge and return metrics."""

    judge = judge or ConversationalLlmJudge(llm_client=LlmClient.from_settings())
    dataset = get_eval_dataset()
    metrics: list[dict[str, Any]] = []
    citation_passed = 0
    citation_failed = 0
    synthesis_passed = 0
    synthesis_failed = 0
    synthesis_total = 0

    for example in dataset:
        citation = await judge.judge_citation(example.response, example.sources)
        synthesis: LlmJudgeResult | None = None
        if example.expected_synthesis_pass is not None:
            synthesis = await judge.judge_synthesis(example.response, example.voices)

        if citation.passed:
            citation_passed += 1
        else:
            citation_failed += 1

        if synthesis is not None:
            synthesis_total += 1
            if synthesis.passed:
                synthesis_passed += 1
            else:
                synthesis_failed += 1

        metrics.append(
            {
                "name": example.name,
                "citation_score": citation.score,
                "citation_passed": citation.passed,
                "synthesis_score": synthesis.score if synthesis else None,
                "synthesis_passed": synthesis.passed if synthesis else None,
                "expected_citation_pass": example.expected_citation_pass,
                "expected_synthesis_pass": example.expected_synthesis_pass,
            }
        )

    total = len(dataset)
    citation_accuracy = citation_passed / total if total else 0.0
    synthesis_accuracy = (
        synthesis_passed / synthesis_total if synthesis_total else None
    )

    return {
        "run_at": datetime.now(timezone.utc),
        "total": total,
        "citation_passed": citation_passed,
        "citation_failed": citation_failed,
        "synthesis_passed": synthesis_passed,
        "synthesis_failed": synthesis_failed,
        "citation_accuracy": citation_accuracy,
        "synthesis_accuracy": synthesis_accuracy,
        "metrics": metrics,
    }


def to_eval_metric_dto(example: EvalExample, result: dict[str, Any]) -> dict[str, Any]:
    """Convert a raw metric record to an EvalMetricDto-compatible dict."""
    return {
        "name": example.name,
        "citation_score": result["citation_score"],
        "citation_passed": result["citation_passed"],
        "synthesis_score": result.get("synthesis_score"),
        "synthesis_passed": result.get("synthesis_passed"),
        "expected_citation_pass": example.expected_citation_pass,
        "expected_synthesis_pass": example.expected_synthesis_pass,
    }


async def run_conversational_eval_dtos() -> dict[str, Any]:
    """Run evaluation and return data ready for the admin API response."""
    raw = await run_conversational_eval()
    dataset = get_eval_dataset()
    example_by_name = {ex.name: ex for ex in dataset}
    raw["metrics"] = [
        to_eval_metric_dto(example_by_name[m["name"]], m) for m in raw["metrics"]
    ]
    return raw
