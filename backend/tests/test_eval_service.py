"""Tests for the conversational eval runner and admin endpoint."""

from __future__ import annotations

import pytest

from app.services.conversational.eval_service import run_conversational_eval

pytestmark = pytest.mark.anyio


async def test_run_conversational_eval_returns_metrics() -> None:
    result = await run_conversational_eval()
    assert result["total"] > 0
    assert "citation_accuracy" in result
    assert "synthesis_accuracy" in result
    assert "metrics" in result
    assert len(result["metrics"]) == result["total"]

    for metric in result["metrics"]:
        assert "citation_score" in metric
        assert "citation_passed" in metric
        assert "expected_citation_pass" in metric


def test_admin_eval_endpoint_returns_result(client) -> None:
    login = client.post(
        "/api/v1/auth/register",
        json={"username": "admin-eval", "password": "password123"},
    )
    assert login.status_code == 201

    response = client.post("/api/v1/admin/eval/conversational")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["total"] > 0
    assert isinstance(data["citation_accuracy"], float)
    assert "metrics" in data
