"""Tool execution dispatch for ChatService agentic turns."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from contextlib import AbstractContextManager
from typing import Any
from uuid import UUID

from . import polyphony as polyphony_mod
from .memory_service import MemoryService
from .retrieval_service import ConversationalRetrievalService


def _parse_tool_call(tc: Any) -> tuple[str | None, dict[str, Any]]:
    if hasattr(tc, "function"):
        name = tc.function.name
        raw_args = tc.function.arguments
    else:
        fn = tc.get("function", {}) or {}
        name = fn.get("name")
        raw_args = fn.get("arguments", "{}")
    args = json.loads(raw_args) if isinstance(raw_args, str) else (raw_args or {})
    return name, args


async def execute_chat_tool(
    tc: Any,
    *,
    user_id: UUID,
    message: str,
    resolved_conversation_id: UUID | None,
    settings: Any,
    retrieval: Any | None,
    memory: Any | None,
    session_factory: Callable[[], AbstractContextManager[Any]] | None,
    offload_sync: bool,
    suggested_actions: list[dict[str, Any]],
    tool_sources: list[Any],
) -> str:
    try:
        name, args = _parse_tool_call(tc)

        if name == "suggest_action":
            action_type = args.get("action_type", "open_passage")
            cid = args.get("content_item_id")
            locator = args.get("locator") or None
            text_snippet = args.get("text_snippet")
            reason = args.get("reason", "")
            needs_ctx = action_type in ("open_passage", "open_book")
            conv_ctx = args.get("conversation_context") or (message if needs_ctx else None)

            suggested_actions.append(
                {
                    "type": action_type,
                    "content_item_id": cid,
                    "locator": locator,
                    "text_snippet": text_snippet,
                    "reason": reason,
                    "conversation_context": conv_ctx,
                }
            )
            return json.dumps(
                {
                    "status": "action_prepared",
                    "action": action_type,
                    "content_item_id": cid,
                    "reason": reason,
                    "note": (
                        "Proposal only — the user confirms with a click. "
                        "No state is mutated during this turn."
                    ),
                },
                ensure_ascii=False,
            )

        if name == "search_personal_context":
            q = args.get("query", message)
            lim = args.get("limit", 5)
            if session_factory is not None:
                with session_factory() as tool_db:
                    pc = await MemoryService(tool_db).get_personal_context(user_id)
            elif memory:
                pc = await memory.get_personal_context(user_id)
            else:
                pc = None

            if pc is not None:
                return json.dumps(
                    {
                        "status": "personal_context",
                        "query": q,
                        "summary": pc.summary,
                        "key_notes": pc.key_notes[:lim],
                        "note": (
                            "Highest priority personal signals. "
                            "Use these first in synthesis."
                        ),
                    },
                    ensure_ascii=False,
                )
            return json.dumps({"status": "no_personal_memory"})

        if name == "search_library":
            q = args.get("query", message)
            mood = args.get("mood")
            thematic = bool(args.get("thematic", False))
            seed_ids = args.get("seed_book_ids", [])
            max_results = args.get("max_results", 20)

            async def _run_search(ret_svc: Any) -> tuple[list[Any], str]:
                if thematic and seed_ids:
                    seed_uuids = [UUID(s) if isinstance(s, str) else s for s in seed_ids]
                    found = await ret_svc.retrieve_thematic_links(
                        user_id=user_id,
                        seed_book_ids=seed_uuids,
                        query=q,
                        limit=max_results,
                    )
                    return found, (
                        "Thematic links: books semantically close to the seed set. "
                        "Use retrieve_chunks for actual passages."
                    )
                effective_query = f"{q} {mood}".strip() if mood else q
                ctx = await ret_svc.retrieve_context(
                    user_id=user_id,
                    query=effective_query,
                    conversation_id=resolved_conversation_id,
                    user_mood=mood,
                )
                return (ctx.hits or [])[:max_results], (
                    "Coarse book candidates (no full text). Use retrieve_chunks "
                    "for actual passages when you need quotes or deep analysis."
                )

            if session_factory is not None:
                with session_factory() as tool_db:
                    hits, note = await _run_search(
                        ConversationalRetrievalService(tool_db, settings)
                    )
            elif retrieval:
                hits, note = await _run_search(retrieval)
            else:
                return json.dumps({"status": "no_retrieval"})

            tool_sources.extend(hits)
            books = [
                {
                    "content_item_id": str(h.content_item_id),
                    "title": h.title,
                    "snippet": h.snippet[:160],
                    "score": h.score,
                    "source": h.source,
                }
                for h in hits
            ]
            return json.dumps(
                {
                    "status": "library_results",
                    "query": q,
                    "mood": mood,
                    "thematic": thematic,
                    "books": books,
                    "note": note,
                },
                ensure_ascii=False,
            )

        if name == "retrieve_chunks":
            bids = args.get("book_ids", [])
            q = args.get("query", "")
            cross_book = bool(args.get("cross_book", False))
            depth = args.get("depth", "light")

            max_books = 5 if cross_book else 10
            bids = bids[:max_books]

            depth_chunk_budget = {"light": 8, "medium": 16, "deep": 30}
            default_limit = depth_chunk_budget.get(depth, 8)
            lim = min(args.get("limit", default_limit), default_limit)
            book_uuids = [UUID(b) if isinstance(b, str) else b for b in bids]

            if session_factory is not None:
                if offload_sync:
                    def _sync_retrieve() -> list[Any]:
                        with session_factory() as tool_db:
                            ret_svc = ConversationalRetrievalService(tool_db, settings)
                            return ret_svc.retrieve_fine_chunks_for_books(
                                user_id,
                                book_uuids,
                                q,
                                lim,
                                conversation_id=resolved_conversation_id,
                            )

                    ch = await asyncio.to_thread(_sync_retrieve)
                else:
                    with session_factory() as tool_db:
                        ret_svc = ConversationalRetrievalService(tool_db, settings)
                        ch = await ret_svc.retrieve_fine_chunks_for_books_async(
                            user_id,
                            book_uuids,
                            q,
                            lim,
                            conversation_id=resolved_conversation_id,
                        )
            elif retrieval:
                if hasattr(retrieval, "retrieve_fine_chunks_for_books_async"):
                    ch = await retrieval.retrieve_fine_chunks_for_books_async(
                        user_id,
                        book_uuids,
                        q,
                        lim,
                        conversation_id=resolved_conversation_id,
                    )
                else:
                    ch = retrieval._retrieve_fine_chunks_for_books(
                        user_id, book_uuids, q, lim
                    )
            else:
                return json.dumps({"status": "no_retrieval"})

            tool_sources.extend(ch)
            if cross_book:
                voices = polyphony_mod.build_voices(ch)
                if not polyphony_mod.is_cross_book(voices):
                    return json.dumps(
                        {
                            "status": "insufficient_attribution",
                            "voice_count": len(voices),
                            "note": (
                                "Cross-book synthesis requires at least two attributed "
                                "voices (distinct books). Retrieve more sources before "
                                "synthesizing."
                            ),
                        },
                        ensure_ascii=False,
                    )
                return json.dumps(
                    {
                        "status": "chunks_retrieved_cross_book",
                        "query": q,
                        "depth": depth,
                        "voices": [
                            {
                                "content_item_id": str(v.content_item_id),
                                "title": v.title,
                                "knowledge_level": v.knowledge_level,
                                "snippets": v.snippets[:3],
                                "locators": v.locators[:3],
                            }
                            for v in voices
                        ],
                        "note": (
                            "Attribute every claim to a specific book + locator. "
                            "Add a «Где авторы расходятся:» section. "
                            "No attribution-free compilation."
                        ),
                    },
                    ensure_ascii=False,
                )

            passages = [
                {
                    "title": h.title,
                    "snippet": h.snippet,
                    "locator": h.locator,
                    "score": h.score,
                }
                for h in ch
            ]
            return json.dumps(
                {
                    "status": "chunks_retrieved",
                    "book_ids": bids,
                    "query": q,
                    "depth": depth,
                    "passages": passages,
                    "note": (
                        "Grounded passages with exact locators. "
                        "Cite segmentIndex when using."
                    ),
                },
                ensure_ascii=False,
            )

        return json.dumps({"status": "unknown_tool", "name": name}, ensure_ascii=False)
    except Exception as ex:
        return json.dumps({"error": f"tool execution error: {ex}"}, ensure_ascii=False)
