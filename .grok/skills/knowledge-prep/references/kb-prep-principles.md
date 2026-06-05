# KB Preparation Principles for AI Companion (from vision and architecture)

- Never precompute chunks/embeddings for the entire 600k+ corpus.
- Level 1 (book-level vectors + good metadata/summaries) can be precomputed for whole library for coarse search.
- Level 2 (chunks) only for personal context (opened books) + on-demand for relevant unread books during conversation.
- Reuse and improve existing chunking logic from personal_content.py (build_search_segments).
- For unread: on-demand fetch original via storage roots/Library Connector, chunk, embed, temp cache in conversation-caches, offer user to promote to permanent personal copy.
- Focus ingestion on high-quality summaries, annotations, themes for Level 1.
- Personal artifacts are not only for reading but primary source of high-signal chunks + user context (notes attached to segments).
- When to precompute: book-level always; chunks for personal + frequently discussed books; on-demand otherwise.
- Cost: on-demand embedding is compute; cache aggressively per conversation/session.
