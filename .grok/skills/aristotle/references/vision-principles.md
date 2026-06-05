# Key Vision Principles for Аристотель (AI-first)

From docs/vision.md and architecture:

- Chat as primary interface. Reader, catalog, search, admin as supporting tools that the AI can invoke or suggest.
- The library (600k+ books on NAS) is the private knowledge base for the conversational AI companion.
- Deep text access even for unread books is required because metadata often distorts meaning.
- Personal context (opened books + notes + highlights + reading progress + conversation history) has the highest priority.
- Hierarchical retrieval due to scale: Personal Context (L0) → Book-level coarse (L1, precomputable) → On-demand chunk-level (L2).
- Evolutionary UI: make chat the main surface without full rewrite. Existing interfaces are repositioned as tools.
- Cross-book synthesis is desired but must be cost-aware (retrieval-time first, targeted on-demand, precomputed ideas only when justified).
- Always ask: "How does this strengthen the experience of talking to a wise, precise, deeply-read companion who knows my entire library and my reading context better than I do?"
