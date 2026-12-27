# Аристотель Project Skills

These skills are designed to keep all development aligned with the AI-first vision of Аристотель as a conversational knowledge companion over a large personal library (600k+ books).

## Available Skills (use via /<name> or in TUI)

- **aristotle**: Guardian of the overall AI-first vision, principles, and key references. Always start here for big decisions.
- **spec-evolution**: For auditing and evolving existing specs (006, 012, reader 018-021 etc.) to the new Conversational Core (022).
- **retrieval-design**: Expert guidance on hierarchical, scale-aware conversational retrieval (personal context, book-level coarse, on-demand chunks for unread books, caching, tool schemas).
- **ai-companion-ux**: Designing the conversational "feel", tool calling, reader integration via suggested actions, memory, and UX patterns.
- **knowledge-prep**: Preparing the knowledge base (ingestion, chunking strategy, personal vs global, on-demand materialization for unread books, metadata quality for coarse retrieval).
- **synthesis-strategy** (or cost-synthesis): Cost-aware decisions for cross-book thematic/conceptual synthesis (retrieval-time first, targeted, precomputed only when justified).
- **frontend-evolution**: Evolutionary transition to chat as primary interface (no full rewrite). How to reposition catalog/reader/admin as tools summoned from chat.
- **conversational-memory**: Designing session, cross-session, and reader-state memory without leaking private artifacts or bloating context.
- **evaluation-and-testing**: Evaluation harnesses, fixtures, and regression tests for retrieval, tool-calling, and conversational responses.
- **khome-review**: Project-specific review checklist for backend, frontend, privacy, and versioning changes.
- **on-demand-materialization**: Lazy chunking, caching, and runtime extraction for unread books at scale.
- **tool-calling-reliability**: Schema hygiene, retry/fallback discipline, and deterministic error handling for LLM tool calls.

## How to Use

- `/aristotle` for vision alignment.
- `/spec-evolution` when touching old specs.
- etc.

Skills are project-scoped and committed for sync across machines.

## Structure

Each skill has:
- SKILL.md with focused, actionable instructions (prompt for the agent).
- references/ (where useful) with key excerpts from vision, architecture, etc. for self-contained reasoning.

See individual SKILL.md for details.
