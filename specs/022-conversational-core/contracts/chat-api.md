# Contract: Conversational Chat API (`POST /ai/chat`)

**Spec**: [../spec.md](../spec.md) · **Plan**: [../plan.md](../plan.md) · **Status**: Design-approved (A.1), implementation pending

This document is the authoritative contract for the primary conversational endpoint.
It supersedes the skeleton contract currently encoded in code/tests where they differ.

---

## A.1 — Identity & Authorization (DECIDED)

**Decision date**: 2026-06-13

### Principles

1. **Identity comes only from the authenticated session.**
   - `user_id` is resolved server-side via `Depends(get_current_user)` — the same
     pattern already used in `content_items.py`, `me.py`, `auth.py`.
   - `user_id` is **removed** from the request body / `ConversationalChatRequest`.
   - Rationale: personal context, notes, highlights and conversation memory are
     user-scoped private artifacts. Accepting `user_id` from the client is an IDOR
     (OWASP A01) and violates the project rule "server-side auth + user-scoped
     runtime artifacts".

2. **Authentication is mandatory.**
   - Unauthenticated request → `401 Unauthorized`.
   - The endpoint must NOT fall back to stub/anonymous behaviour.

3. **Database is a required dependency.**
   - `db` is injected as a required `DbSession` (not `= None`).
   - Memory + retrieval are meaningless without persistence for a private companion;
     a missing DB is a server misconfiguration (`500`), not a silent degraded path.

### Target request schema

```python
class ConversationalChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: UUID | None = None        # see A.3 / history decision below
    # NOTE: user_id REMOVED — resolved from session.
    # NOTE: conversation_history (client-sent) is being phased out — see below.
```

### Target endpoint signature

```python
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]

@router.post("/chat", response_model=ConversationalChatResponse)
async def chat_conversational(
    payload: ConversationalChatRequest,
    current_user: CurrentUser,
    db: DbSession,                              # required, not Optional
) -> ConversationalChatResponse:
    ...
    turn = await chat_svc.chat(
        user_id=current_user.id,                # from session, never from body
        message=payload.message,
        conversation_id=payload.conversation_id,
    )
```

---

## Conversation history / memory transport (DECIDED: target = hybrid, server-authoritative)

**Decision date**: 2026-06-13

- **Target model (3 — Hybrid)**:
  - The client sends `conversation_id` (or nothing → server resolves/creates the
    user's active conversation).
  - The **server is the source of truth** for prior turns: it loads recent history
    from its own store (see [data-model.md](../data-model.md), block A.3) keyed by
    `(user_id, conversation_id)`.
  - The client MAY keep a local cache purely for instant rendering, but that cache
    is never trusted as prompt input.
- **Why not client-sent history (current state)**:
  - The client can forge/inject arbitrary "history" into the prompt
    (prompt-injection surface).
  - History does not survive device changes.
- **Migration path**:
  - Phase A: keep accepting `conversation_history` as a deprecated, best-effort
    fallback ONLY when no `conversation_id` and no server history exist, so the
    current frontend keeps working during transition.
  - Phase B: once server-side conversation memory (A.3) lands, drop
    `conversation_history` from the contract entirely.

---

## Response schema (unchanged, stable)

```python
class ConversationalChatResponse(BaseModel):
    user_message: str
    assistant_response: str
    sources: list[dict[str, Any]]            # personal-first; see retrieval contract
    suggested_actions: list[dict[str, Any]]  # see chat-tools.md (open_passage, etc.)
    retrieval_trace: dict[str, Any] | None   # internal observability/cost
```

`sources` and `suggested_actions` shapes are defined in
[chat-tools.md](chat-tools.md) (block A.2).

---

## Security checklist for this endpoint

- [ ] `user_id` never read from request body.
- [ ] `Depends(get_current_user)` enforced; 401 on missing/invalid session.
- [ ] `db` required; no anonymous/stub path.
- [ ] No request body, message text, excerpts, or personal artifacts written to logs
      (see project privacy rule). Traces use counts/ids, not user content.
- [ ] Client-sent history is treated as untrusted and phased out per above.

---

## Test contract updates required

The current tests in `backend/tests/test_ai_api.py` encode the **insecure** skeleton
contract (`user_id` in body, no auth). When A.1 is implemented they MUST be updated to:

- Authenticate (use the existing auth fixture used by `me`/`content_items` tests).
- Stop sending `user_id` in the body.
- Assert `401` for unauthenticated requests.
- Assert a user cannot influence whose context is loaded (no `user_id` override path).
