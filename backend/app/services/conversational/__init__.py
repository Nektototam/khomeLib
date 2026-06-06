"""Conversational core services for the AI Knowledge Companion (spec 022).

This package implements the primary chat interface where the library acts as
the private knowledge base for a wise companion.

Key principles (per docs/process.md + skills):
- Personal context (Level 0) has highest priority.
- Hierarchical retrieval: personal → coarse book-level → on-demand chunks for unread.
- Cost-aware, on-demand only (never precompute everything for 600k+).
- Reader/catalog are supporting tools, surfaced via suggested actions.
- Load relevant skills on work: /aristotle, /khome-review, /retrieval-design, etc.

See:
- specs/022-conversational-core/ (spec, plan, tasks, research)
- docs/architecture-ai-conversational.md
- docs/process.md (current lightweight solo+AI model)
"""

from .chat_service import ChatService  # noqa: F401
from .retrieval_service import ConversationalRetrievalService  # noqa: F401
from .memory_service import MemoryService  # noqa: F401

__all__ = [
    "ChatService",
    "ConversationalRetrievalService",
    "MemoryService",
]
