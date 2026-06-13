# Contract: Conversational Tool Schema (`chat-tools.md`)

**Spec**: [../spec.md](../spec.md) · **Plan**: [../plan.md](../plan.md) · **Architecture**: [../../../docs/architecture-ai-conversational.md](../../../docs/architecture-ai-conversational.md)
**Status**: Design-approved (A.2), implementation/migration pending

This is the authoritative tool contract for the conversational core. It supersedes the
ad-hoc 6-tool set currently in `backend/app/services/conversational/llm_client.py`.

---

## A.2 — Tool set (DECIDED)

**Decision date**: 2026-06-13

### Guiding principle: minimal tool surface

Local models (qwen3.5:4b baseline, gemma4 variants) choose the wrong tool when given
many overlapping tools — confirmed repeatedly in the model-validation worklog
("tool choice not robust enough"). Therefore we keep a **small, orthogonal** tool set
and express variations (synthesis depth, mood, thematic links) as **parameters/modes**,
not separate tools.

### The 4 tools

| Tool | Retrieval level | Purpose |
|------|-----------------|---------|
| `search_personal_context` | Level 0 | Search user's notes, highlights, reading history, prior conversations. Highest priority. |
| `search_library` | Level 1 | Coarse, library-wide discovery by theme / mood / author / era over 600k book-level vectors. |
| `retrieve_chunks` | Level 2 | Pull real text passages (with locators) from specific books; on-demand materializes unread books. |
| `suggest_action` | — | Propose a UI action surfaced to the user as a button (open_passage, open_book, create_note, highlight, add_to_selection). |

> **Collapsed from the current code** (to be migrated):
> - `synthesize_across_books` → **mode** of the final answer + `retrieve_chunks(..., cross_book=true)`; depth becomes a parameter, not a tool. Retrieval-time synthesis stays the default (see [research/cost-cross-book-synthesis.md](../research/cost-cross-book-synthesis.md)).
> - `mood_recs` → `search_library(mood=...)`.
> - `find_thematic_links` → `search_library(query=idea)` / multiple `retrieve_chunks`.
> - `open_passage` → `suggest_action(action_type="open_passage", ...)`.

---

## Tool definitions (target schemas)

### 1. `search_personal_context` — Level 0

```json
{
  "name": "search_personal_context",
  "description": "Поиск в личных заметках, выделениях, истории чтения и прошлых разговорах пользователя. Самый приоритетный слой — используй первым.",
  "parameters": {
    "type": "object",
    "properties": {
      "query": { "type": "string" },
      "limit": { "type": "integer", "default": 5 }
    },
    "required": ["query"]
  }
}
```
**Returns**: list of personal hits `{ content_item_id, title, snippet, locator, source: "personal" }`.

### 2. `search_library` — Level 1 (coarse, library-wide)

```json
{
  "name": "search_library",
  "description": "Поиск книг по смыслу, теме, настроению, автору или эпохе по всей библиотеке (600k+). Возвращает книги с оценками. НЕ возвращает полный текст — для текста используй retrieve_chunks.",
  "parameters": {
    "type": "object",
    "properties": {
      "query": { "type": "string" },
      "mood": { "type": "string", "description": "Опц. настроение: лёгкое, мрачное, вдохновляющее и т.д." },
      "filters": { "type": "object", "description": "Опц. author, language, genre, year_range" },
      "max_results": { "type": "integer", "default": 20 }
    },
    "required": ["query"]
  }
}
```
**Returns**: list of book hits `{ content_item_id, title, author, snippet, score, source: "coarse" }`.

> **Hybrid note (resolved)**: `search_library` is an explicit tool the model may call,
> AND the server performs one automatic coarse pass before the first LLM turn to seed
> context. The tool lets the model refine/re-query; the auto-pass guarantees baseline
> grounding even if the model skips tools. (Decision: explicit tool — auto-pass is a
> server-side safety net, not a replacement.)

### 3. `retrieve_chunks` — Level 2 (deep, on-demand)

```json
{
  "name": "retrieve_chunks",
  "description": "Извлечь реальные текстовые фрагменты (чанки) из конкретных книг по под-запросу. Используй после поиска книг, когда нужны цитаты или глубокий анализ. Работает и по непрочитанным книгам (on-demand).",
  "parameters": {
    "type": "object",
    "properties": {
      "book_ids": { "type": "array", "items": { "type": "string" } },
      "query": { "type": "string", "description": "Что именно ищем внутри этих книг" },
      "limit": { "type": "integer", "default": 8 },
      "cross_book": { "type": "boolean", "default": false, "description": "Если true — оптимизировать выдачу для кросс-книжного синтеза (группировка по книге)." },
      "depth": { "type": "string", "enum": ["light", "medium", "deep"], "default": "light", "description": "Бюджет on-demand материализации и числа чанков." }
    },
    "required": ["book_ids", "query"]
  }
}
```
**Returns**: list of chunk hits `{ content_item_id, title, snippet, locator: { segmentIndex, chapter?, page? }, score, source: "fine" | "ondemand-fine" }`.

> `cross_book` + `depth` replace the former `synthesize_across_books` tool. The actual
> synthesis happens at retrieval-time in the final answer (cheap default); `depth=deep`
> triggers targeted clustering only when explicitly requested.

### 4. `suggest_action` — UI action proposal

```json
{
  "name": "suggest_action",
  "description": "Предложить пользователю действие в виде кнопки. Не выполняет действие напрямую — пользователь подтверждает кликом.",
  "parameters": {
    "type": "object",
    "properties": {
      "action_type": {
        "type": "string",
        "enum": ["open_passage", "open_book", "create_note", "highlight", "add_to_selection"]
      },
      "content_item_id": { "type": "string" },
      "locator": { "type": "object", "description": "Для open_passage/highlight: точный локатор (segmentIndex и т.п.)" },
      "text_snippet": { "type": "string", "description": "Для create_note/highlight: текст." },
      "reason": { "type": "string", "description": "Почему это действие полезно сейчас." },
      "conversation_context": { "type": "string", "description": "ОБЯЗАТЕЛЬНО для open_passage/open_book: контекст для бесшовного возврата в чат." }
    },
    "required": ["action_type", "content_item_id", "reason"]
  }
}
```

---

## Suggested action shapes (in `ConversationalChatResponse.suggested_actions`)

Each accepted `suggest_action` call is surfaced to the frontend as:

```python
class SuggestedAction(TypedDict):
    type: Literal["open_passage", "open_book", "create_note", "highlight", "add_to_selection"]
    content_item_id: str
    locator: dict | None
    text_snippet: str | None
    reason: str
    conversation_context: str | None   # required for open_passage / open_book
```

**First-version action semantics**:
- `open_passage` — deep-link into reader at `locator`, carry `conversation_context` back. (Already wired.)
- `open_book` — open the book card / reader at start.
- `create_note` — create a personal note from `text_snippet` (writes a user-scoped artifact).
- `highlight` / `add_to_selection` — mark passage / add to a user collection.

> `create_note`, `highlight`, `add_to_selection` require write endpoints that are
> **user-scoped and authenticated** (same identity rule as A.1). They are proposals
> only; execution happens on explicit user click via existing personalization APIs.

---

## Execution model

- **Knowledge tools** (`search_personal_context`, `search_library`, `retrieve_chunks`)
  run server-side inside the tool loop and feed results back to the model.
- **`suggest_action`** does NOT mutate state during the chat turn; it only records a
  proposed action into `suggested_actions`. State changes happen later, on user click,
  through existing authenticated endpoints.
- All tool executions and their costs are recorded in `retrieval_trace`
  (counts/ids only — never user text, per privacy rule).

---

## Migration from current code

`llm_client.py` `DEFAULT_TOOLS` currently exposes 6 tools. Target migration:

1. Add `search_library` (currently missing; coarse search is only automatic today).
2. Generalize `open_passage` → `suggest_action` (enum covers the 4 action types).
3. Fold `synthesize_across_books` into `retrieve_chunks(cross_book, depth)` + retrieval-time synthesis.
4. Remove `mood_recs`, `find_thematic_links` (→ `search_library` params).
5. Update `chat_service.py` `_execute_tool` dispatch + tests accordingly.

Until migration lands, the existing tools keep working; this contract is the target.
