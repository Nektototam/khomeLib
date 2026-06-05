# Cost Evaluation: Cross-Book Thematic & Conceptual Synthesis

**For**: specs/022-conversational-core (Conversational Core / AI Knowledge Companion)  
**Date**: 2026-06  
**Status**: Completed analysis (item 4 of the ordered list after vision pivot, architecture, guiding spec 022, skills, spec audits)  
**Inputs** (enforced):
- `/synthesis-strategy` skill (primary)
- `/retrieval-design`, `/aristotle`, `/khome-review` (cross-enforcement)
- `docs/architecture-ai-conversational.md` (section "Подход к кросс-книжному синтезу")
- `docs/vision.md` (user stories: mood recs, "я уже где-то встречал похожую мысль — сделай подборку", deep intertextual like Nietzsche сверхчеловек)
- `specs/022-conversational-core/spec.md` (US4 P1 + non-functional "Глубина vs Стоимость", "targeted и с явным контролем стоимости")
- Current implementation grounding: `backend/app/services/ai.py` (light grounded answers, _maybe_generate_grounded_answer, _format_sources_for_prompt using mostly metadata), `backend/app/services/personal_content.py` (`build_search_segments` — paragraph-based), `backend/app/services/semantic.py` (embeddings), `backend/app/core/config.py` (defaults)

**Parent tracking**: khl-cost-synthesis-eval (in .beads/issues.jsonl)

## Executive Summary & Recommendation

Cross-book synthesis (thematic, conceptual, intertextual connections, mood-based selections, "I saw something similar") **is valuable and aligned with the vision** ("хочется, конечно, кросс возможностей").

**Cost can be controlled to acceptable levels on 600k+ scale** by strict staged approach:

- **Default (vast majority of cases)**: **Retrieval-time synthesis** inside the final LLM prompt. This is "almost free" beyond the cost of good hierarchical retrieval + on-demand chunks for the few relevant books. Delivers real synthesis because the model sees actual passages (not just metadata, per user preference #1: "метаданные перевирают смысл").

- **Escalate only on explicit signal**: Targeted on-demand (extra LLM passes over small candidate subset).

- **Precomputed conceptual layer**: Selective / lazy / consent-based only. Never global. Scope: user's personal engaged books + small curated "core canon".

This matches user answer 3 + the three proposals in architecture + all skills.

Never do naive full-corpus precompute or GraphRAG over 600k — anti-pattern called out by skills.

## The Three Tiers (verbatim alignment from sources)

From architecture + /synthesis-strategy:

1. **Retrieval-time synthesis (дефолт, уровень 1, самый дешёвый)**
   - После hierarchical retrieval (personal Level 0 priority → coarse Level 1 book hits → on-demand Level 2 chunks for the relevant 5-20 books) the model receives the actual passages + personal context + history in the prompt.
   - Model itself performs the connections/synthesis ("этот аргумент у Ницше развивает идею из книги X, которую ты читал...").
   - Cost: mainly larger prompt tokens + one generation call.
   - Quality: high when retrieval is precise + citations preserved.
   - Use for: mood recs, "similar thought" selections, most deep discussions, intertextual hints.

2. **Targeted on-demand synthesis / clustering (уровень 2)**
   - Triggered when model (or explicit user) wants deeper comparison: "как разные авторы развивают эту мысль?", "сравни концепцию сверхчеловека".
   - Take top-N from coarse, do extra targeted passes (per-book relevant summary or light clustering of passages, then synthesize over those).
   - Cost: +1..few extra LLM calls (but contexts smaller/targeted).
   - Still cheap because N << 600k (typically <10-15 books).

3. **Selective precomputed conceptual/idea layer (уровень 3, дорогой)**
   - LLM-assisted extraction of key ideas, themes, arguments, motifs (with locators/quotes) ahead of time.
   - Store searchable (embed the idea texts or link to source chunks).
   - Build light connections.
   - **Only for**:
     - Books the user has actually engaged with (on promotion via on-demand materialization + consent).
     - Small set of "important/canonical" works (user-curated or global core, e.g. 100-500 philosophy classics).
     - Frequent themes that surface in conversations (backfill worker).
   - Never precompute across the whole 600k (or even 10k) without per-book value assessment.

**Hard rule** (from arch + skills): "никогда не делаем тяжёлые кросс-операции без явного сигнала от модели или пользователя."

## Grounding in Current Code (baseline cost is very low today)

- `ai.py:355` `_maybe_generate_grounded_answer` + `_format_sources_for_prompt`: currently injects very few sources (semantic_search limit=3 in library chat, or similar). Snippets = `summary | annotation | description | title` (metadata-heavy) or short from results. Prompt stays tiny.
- Synthesis today is "light" (list top titles + short reason + one "fragment").
- No deep chunk injection yet (this is pre-022 conversational retrieval_service).
- Chunking today: `personal_content.py:213` `build_search_segments` — simple, effective paragraph split on `\n\n` (fallback lines). Locators are `{"segmentIndex": i}`. Good starting point; on-demand will reuse/adapt (per on-demand-materialization skill).
- Embeddings: cheap (local-hash 64-dim default in config/tests; optional `ollama nomic-embed-text`). Fast even CPU.
- LLM: `config.py:127` default `qwen3.5:4b` (small, fast local via Ollama), `ai_chat_max_output_tokens=900`, temp=0.2, timeout=120s. Provider can be ollama/openrouter/template. Good for companion (low latency, low resource).

Current "cross" is cheap because limited scope + metadata. Future deep (chunks even for unread) increases prompt size but stays manageable.

## Rough Quantitative Estimates (for a typical cross-book turn)

Assumptions (conservative, local NAS + Ollama, Russian prose/philosophy):
- Avg paragraph chunk: 60-150 tokens (many short; some longer dialogues/arguments 200-300).
- Retrieval window for synthesis: 8-20 books, 2-5 best passages each after rerank/personal boost → 20-60 passages.
- Trimmed for prompt: 15-40 high-quality passages (model or reranker picks; full text not dumped).
- Personal context (notes/highlights/history): 1-3k tokens (highest priority, small volume).
- Conv history: last 4-8 turns ~1-2k.
- System + instructions for "cite locators, synthesize connections when natural": ~400 tokens.

**Retrieval-time (default)**:
- Input context est: 5-10k tokens total (fits easily in 8k-32k+ for Qwen-family; even conservative 8k models with good trimming).
- One LLM call (the main companion answer).
- Local time (qwen3.5:4b): on CPU 10-40s typical for full turn; on decent GPU/Apple Silicon much faster (few seconds). KV cache for 8-10k is acceptable for small model.
- On-demand materialization (if unread books touched): per book — NAS read/extract + chunk (fast) + N embeds (very fast) + write to conversation cache (e.g. `data/conversation-caches/...`). First touch for a thick book: seconds to a couple minutes. Reused in hot cache for the conversation/session. Promote to permanent personal only on explicit "save to my library".
- Total "extra" for cross vs single-book: mainly more tokens in one prompt (linear in #passages). No extra calls.
- For mood/"подборка": often mostly Level 1 coarse + personal + light passages → even cheaper.

**Targeted escalation**:
- +1-3 smaller LLM calls (e.g. "summarize the relevant passages from this specific book w.r.t. idea X" for 5-8 candidates, or light clustering).
- Each call on smaller context.
- Latency multiplier ~2-4x for that turn, still targeted (user perceives as "thinking deeper").
- Trigger via: explicit tool call from agent loop, or heuristic in prompt ("if the question asks to compare across authors..."), or user follow-up.

**Precomputed layer (selective)**:
- Per book (extraction): 1 LLM call, input = key chunks or full relevant text (after first deep touch). Output: structured 5-15 ideas + short quotes + locators. ~ few hundred output tokens.
- Cost per book: one-time (or on update). On local small model: 10-60s per book depending on length.
- User's personal engaged books: realistic 50-300 over years → total hours of background work, spread out, user-consent gated. Fine.
- Core canon (curated 200-500): same, scheduled backfill.
- 600k global: prohibitive (thousands of GPU-hours minimum; storage for idea index; quality control nightmare). **Do not do this.** Use coarse Level 1 vectors + on-demand for discovery + depth.
- Storage: ideas as additional artifacts (text + optional vector + back-refs to content_item + locator). Searchable via personal/global idea index or boost in retrieval.
- Value: huge for frequent themes and "I remember seeing something like this". Enables very fast "idea-level" recall without re-chunking every time.

**Other costs**:
- On-demand I/O + compute is the main "new" cost for deep access to unread (but lazy: only books the companion actually "reads" during dialogue).
- Caching tiers (conversation hot ephemeral, user warm, personal permanent) keep repeated synthesis cheap.
- No full-text kept hot for whole library (global cold = only book-level vectors + originals on storage roots).

## When to Use Which (Decision Framework per Skills)

- Default retrieval-time for US1 (natural chat), US5 (personal first), most of US4.
- Escalate to targeted when query contains comparison language or model confidence low on connections / user says "глубже", "сравни", "как у других авторов".
- Precompute ideas when: book is promoted to personal (after on-demand materialization), or user marks "core", or theme appears repeatedly in conv memory. Use knowledge-prep skill for good extraction prompts.
- Always expose cost/trace in internal observability (for later /evaluation-and-testing): per-turn "synthesis_depth", "num_chunks_in_prompt", "num_on_demand_books", "llm_calls", "est_prompt_tokens", "latency".

**Tooling suggestion** (from /synthesis-strategy):
Add to conversational tools (see contracts later):
```json
{
  "name": "synthesize_across_books",
  "description": "Perform cross-book synthesis on a central idea/theme. Use 'light' (retrieval-time only) by default. Escalate to 'medium' (targeted extra passes) or 'deep' (include/use precomputed ideas) only when needed. Returns synthesized text + sources with locators.",
  "parameters": {
    "central_idea": {"type": "string"},
    "candidate_book_ids": {"type": "array", "items": {"type": "string"}, "nullable": true},
    "depth": {"type": "string", "enum": ["light", "medium", "deep"], "default": "light"}
  }
}
```
The agent loop / chat_service decides or lets the model call it.

## Alignment with Vision & User Answers

- Satisfies "хочется кросс" while answering "какова стоимость?" transparently.
- Respects "второй вариант предпочтительней" (deep text over metadata) because retrieval-time and targeted use real chunks from on-demand.
- Evolutionary: starts with cheap that already works on top of existing semantic + personal; precompute is future optimization for power users / frequent themes.
- Personal context priority reduces need for broad synthesis (user's own notes/history often provide the "similar" links).
- 600k constraint satisfied: everything targeted or precomputed only where value proven.

## Risks & Mitigations

- Prompt bloat / latency from too many chunks: strict top-k + rerank + summarization of long passages before injection. Personal first prunes a lot.
- Quality of synthesis (hallucinated connections): faithfulness evals (LLM-as-judge + human), always surface raw sources + locators, "use only provided context" in system.
- Cost creep: metrics + alerts in chat_service; user-visible "this took a bit longer because deep cross" (optional).
- Precompute maintenance: version chunks/ideas on book update; invalidate on re-ingest.
- Small model limits (qwen3.5:4b): good for speed/cost; for very deep synthesis may want user option to use stronger local model if available. Fallbacks per ai.py.

## Next Steps (tie to plan.md / tasks)

- Implement conversational retrieval_service + memory injection (Phase 1) with retrieval-time synthesis as the base case in prompt construction.
- Add tool schema + agent behavior for escalation (tool-calling-reliability skill).
- In Phase 3 (advanced): precompute pipeline for personal + core (on-demand-materialization + knowledge-prep).
- Add cost/latency to golden evals and human UX tests (evaluation-and-testing).
- Update prompts in ai.py / new chat_service to explicitly encourage light cross connections + citations.
- Observability: retrieval traces must include synthesis_depth and sources used.

This evaluation is now the reference for any synthesis-related implementation or review. All future work must pass `/khome-review` + `/synthesis-strategy` lens.

**Conclusion**: The feature is worth it. With the staged default-retrieval-time approach, we get most of the "magic" of a deeply read companion at marginal extra cost. Deeper cross is available on demand without ever precomputing the impossible (whole library).

---

References (always re-read before changing synthesis logic):
- .grok/skills/synthesis-strategy/SKILL.md
- .grok/skills/retrieval-design/SKILL.md
- .grok/skills/aristotle/SKILL.md
- docs/architecture-ai-conversational.md (retrieval levels + on-demand + synthesis section)
- specs/022-conversational-core/spec.md (US4 + scale rules)
- Current ai.py, personal_content.py, semantic.py, config.py (for grounding estimates)
