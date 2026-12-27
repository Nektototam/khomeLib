from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Literal

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

# USD per 1M tokens: (input_per_1m, output_per_1m), most-specific substring first.
_MODEL_PRICING_PER_1M: tuple[tuple[str, tuple[float, float]], ...] = (
    ("gemini-3.5-flash-lite", (0.10, 0.40)),
    ("gemini-2.5-flash-lite", (0.10, 0.40)),
    ("gemini-2.0-flash-lite", (0.075, 0.30)),
    ("flash-lite", (0.10, 0.40)),
    ("gemini-3.5-flash", (0.30, 2.50)),
    ("gemini-3.8-flash", (0.30, 2.50)),
    ("gemini-2.5-flash", (0.30, 2.50)),
    ("gemini-2.0-flash", (0.10, 0.40)),
    ("gemini-2.5-pro", (1.25, 10.00)),
    ("claude-haiku-4-5", (1.00, 5.00)),
    ("claude-3-5-haiku", (0.80, 4.00)),
    ("haiku", (0.80, 4.00)),
    ("claude-sonnet-4", (3.00, 15.00)),
    ("claude-3-5-sonnet", (3.00, 15.00)),
    ("sonnet", (3.00, 15.00)),
    ("gpt-4.1-nano", (0.10, 0.40)),
    ("gpt-4.1-mini", (0.40, 1.60)),
    ("gpt-4.1", (2.00, 8.00)),
    ("gpt-4o-mini", (0.15, 0.60)),
    ("gpt-4o", (2.50, 10.00)),
)


def calculate_cost_usd(input_tokens: int, output_tokens: int, model: str | None) -> float:
    normalized = (model or "").strip().lower()
    if ":" in normalized:
        normalized = normalized.rsplit(":", 1)[-1]
    if "/" in normalized:
        normalized = normalized.rsplit("/", 1)[-1]
    for key, (in_per_1m, out_per_1m) in _MODEL_PRICING_PER_1M:
        if key in normalized:
            return round(
                (input_tokens / 1_000_000.0) * in_per_1m
                + (output_tokens / 1_000_000.0) * out_per_1m,
                8,
            )
    return round(
        (input_tokens / 1_000_000.0) * 0.25 + (output_tokens / 1_000_000.0) * 1.25,
        8,
    )


@dataclass(slots=True)
class LLMUsageEvent:
    provider: str
    model: str
    feature: str
    input_tokens: int
    output_tokens: int
    cost_usd: float
    latency_ms: int
    status: Literal["ok", "error"] = "ok"
    app_name: str = "aristotle"
    cost_is_authoritative: bool = False


def _build_request_params(event: LLMUsageEvent) -> tuple[str, dict[str, str], dict] | None:
    settings = get_settings()
    base_url = (settings.pasparto_base_url or "").strip()
    api_key = (settings.pasparto_api_key or "").strip()
    if not base_url or not api_key:
        return None
    url = f"{base_url.rstrip('/')}/api/v1/ai-usage/ingest"
    headers = {"X-API-Key": api_key}
    payload = {
        "app_name": event.app_name,
        "provider": event.provider,
        "model": event.model,
        "feature": event.feature,
        "input_tokens": max(0, event.input_tokens),
        "output_tokens": max(0, event.output_tokens),
        "cost_usd": max(0.0, event.cost_usd),
        "latency_ms": max(0, event.latency_ms),
        "status": event.status,
    }
    if event.cost_is_authoritative:
        payload["cost_is_authoritative"] = True
    return url, headers, payload


async def report_llm_usage(event: LLMUsageEvent) -> bool:
    """Fail-soft async report of a single LLM call to Pasparto's centralized usage ingest."""
    params = _build_request_params(event)
    if params is None:
        return False
    url, headers, payload = params
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            logger.warning(
                "LLM usage report to Pasparto returned %s for %s/%s",
                resp.status_code,
                event.provider,
                event.model,
            )
            return False
        return True
    except httpx.HTTPError as exc:
        logger.warning("LLM usage report to Pasparto failed: %s", exc)
        return False


def report_llm_usage_sync(event: LLMUsageEvent) -> bool:
    """Fail-soft sync report of a single LLM call to Pasparto's centralized usage ingest."""
    params = _build_request_params(event)
    if params is None:
        return False
    url, headers, payload = params
    try:
        with httpx.Client(timeout=3.0) as client:
            resp = client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            logger.warning(
                "LLM usage report to Pasparto returned %s for %s/%s",
                resp.status_code,
                event.provider,
                event.model,
            )
            return False
        return True
    except httpx.HTTPError as exc:
        logger.warning("LLM usage report to Pasparto failed: %s", exc)
        return False
