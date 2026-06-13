"""Contract tests for the A.2 tool migration (spec 022).

Locks the orthogonal 4-tool surface: search_personal_context, search_library,
retrieve_chunks, suggest_action. The old 6-tool surface (synthesize_across_books,
open_passage, mood_recs, find_thematic_links) must be gone.
"""

from __future__ import annotations

from app.services.conversational.llm_client import DEFAULT_TOOLS


def _tool_names() -> list[str]:
    return [t["function"]["name"] for t in DEFAULT_TOOLS]


def _tool(name: str) -> dict:
    for t in DEFAULT_TOOLS:
        if t["function"]["name"] == name:
            return t
    raise AssertionError(f"tool {name!r} not found")


def test_default_tools_are_the_four_orthogonal_tools() -> None:
    assert _tool_names() == [
        "search_personal_context",
        "search_library",
        "retrieve_chunks",
        "suggest_action",
    ]


def test_old_tools_are_removed() -> None:
    names = set(_tool_names())
    for removed in (
        "synthesize_across_books",
        "open_passage",
        "mood_recs",
        "find_thematic_links",
    ):
        assert removed not in names


def test_search_library_has_mood_and_max_results() -> None:
    props = _tool("search_library")["function"]["parameters"]["properties"]
    assert "query" in props
    assert "mood" in props
    assert "filters" in props
    assert "max_results" in props


def test_retrieve_chunks_supports_cross_book_and_depth() -> None:
    params = _tool("retrieve_chunks")["function"]["parameters"]
    props = params["properties"]
    assert "cross_book" in props
    assert props["cross_book"]["type"] == "boolean"
    assert props["cross_book"].get("default") is False
    assert props["depth"]["enum"] == ["light", "medium", "deep"]
    assert set(params["required"]) == {"book_ids", "query"}


def test_suggest_action_enumerates_five_action_types() -> None:
    params = _tool("suggest_action")["function"]["parameters"]
    props = params["properties"]
    assert props["action_type"]["enum"] == [
        "open_passage",
        "open_book",
        "create_note",
        "highlight",
        "add_to_selection",
    ]
    assert set(params["required"]) == {"action_type", "content_item_id", "reason"}
