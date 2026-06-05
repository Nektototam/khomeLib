# Hierarchical Retrieval Principles (from architecture-ai-conversational.md)

Level 0: Personal Context Layer (highest priority, cheapest, most relevant)
- Sources: UserContentArtifact + user notes/highlights + conversation history.
- Chunks: Pre-materialized in personal copies with search segments.
- Always search here first with high weight.

Level 1: Coarse Book-Level (global, lightweight)
- Embeddings on ContentItem (title, author, summary, annotation, description, searchable_metadata_text, etc.).
- ~600k vectors — feasible.
- For first-pass filtering by theme, mood, author, etc.
- Hybrid search (semantic + lexical + metadata).

Level 2: Fine Chunk-Level (on-demand, targeted)
- Only on narrow subset of promising books (5-30) from higher levels.
- For already opened books: use personal chunks.
- For unread books:
  - On-demand: fetch original from storage root via Library Connector.
  - Chunk (improve on build_search_segments).
  - Embed on-the-fly or queue.
  - Cache in temporary "conversation cache" (e.g. data/conversation-caches/<user>/<session>/<content_item>/ ).
  - Offer user to promote to permanent personal copy.

Tools for AI (agentic):
- search_books_coarse(query, mood?, filters?)
- retrieve_chunks_from_books(book_ids, subquery, max_chunks)
- search_personal_context(query)
- find_thematic_links(idea, limit)
- get_book_metadata(book_id)

Caching strategy:
- Conversation-scoped hot cache (fast, short TTL)
- User warm cache (persistent for frequently discussed)
- Personal permanent (user-opened books)
- Global cold (book-level vectors only)

Cross-book synthesis cost control:
1. Retrieval-time synthesis (default, cheap): model synthesizes in final prompt.
2. Targeted on-demand clustering (medium).
3. Precomputed conceptual layer (expensive, only for key books or on-demand).

Always start with 1 + strong personal context.
