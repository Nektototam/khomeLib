from __future__ import annotations

from unittest.mock import patch

from app.core.config import get_settings
from app.services import semantic


def test_embedding_builder_uses_nekto_provider_when_configured(
    monkeypatch,
) -> None:
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER", "nekto")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_MODEL", "nomic-embed-text")
    monkeypatch.setattr(
        semantic,
        "_embed_with_nekto",
        lambda texts: [[0.2182178902359924] + [0.0] * 63 for _ in texts],
    )
    get_settings.cache_clear()

    try:
        artifacts = semantic.build_embeddings(["roadside picnic"])
        assert len(artifacts) == 1
        assert artifacts[0].model_name == "nekto:nomic-embed-text"
        assert len(artifacts[0].vector) == 64
    finally:
        get_settings.cache_clear()


def test_llm_client_supports_nekto_provider(monkeypatch) -> None:
    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "nekto")
    monkeypatch.setenv("KHOMELIB_NEKTO_AI_BASE_URL", "http://localhost:8100")
    monkeypatch.setenv("KHOMELIB_NEKTO_AI_API_KEY", "dev-key")
    get_settings.cache_clear()

    try:
        from app.services.conversational.llm_client import LlmClient, NektoAdapter

        client = LlmClient.from_settings()
        assert client.provider == "nekto"
        assert isinstance(client._adapter, NektoAdapter)
        assert client._adapter.base_url == "http://localhost:8100/v1"
    finally:
        get_settings.cache_clear()
