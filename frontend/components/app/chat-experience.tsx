'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { chatConversational, deleteConversation, getConversation, listConversations } from '@/lib/api/ai';
import { getCurrentUser } from '@/lib/api/auth';
import { buildLoginHref, buildRegisterHref } from '@/lib/api/client';
import { createNote } from '@/lib/api/notes';
import { addToSelection } from '@/lib/api/selections';
import { buildChatSourceHref } from '@/lib/chat-sources';
import type { NoteKind } from '@/lib/types/notes';
import type {
  ConversationalChatResponse,
  ConversationalSourceDto,
  ConversationSummaryDto,
  KnowledgeLevel,
} from '@/lib/types/ai';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Textarea } from '@/components/ui/textarea';
import { ChatMarkdown } from '@/components/app/chat-markdown';
import { ChatOnboarding } from '@/components/app/chat-onboarding';
import { ChatRail } from '@/components/app/chat-rail';

// D.3: localStorage key for the dismissable first-screen explainer. localStorage
// is a UI-only cache here (history stays server-authoritative per D.4).
const ONBOARDING_DISMISSED_KEY = 'aristotle_chat_onboarding_dismissed';

type SuggestedAction = {
  type?: string;
  content_item_id?: string;
  locator?: unknown;
  text_snippet?: string;
  reason?: string;
  conversation_context?: string;
};

type Message = {
  role: 'user' | 'assistant';
  content: string;
  sources?: ConversationalSourceDto[];
  suggested_actions?: SuggestedAction[];
  retrieval_trace?: Record<string, unknown> | null;
  ephemeral?: boolean;
};

// Shared opening line for a fresh thread (D.4 history is server-authoritative,
// so this greeting is presentation-only and never persisted).
const GREETING_MESSAGE: Message = {
  role: 'assistant',
  ephemeral: true,
  content:
    'Привет! Я Аристотель — проводник по твоей библиотеке. Спрашивай о прочитанном, ищи связи, проси открыть отрывки. Личный контекст всегда в приоритете.',
};

function dropLastAssistant(messages: Message[]): Message[] {
  const last = messages[messages.length - 1];
  if (last?.role === 'assistant' && !last.ephemeral) {
    return messages.slice(0, -1);
  }
  return messages;
}

function dropLastExchange(messages: Message[]): Message[] {
  let next = dropLastAssistant(messages);
  const last = next[next.length - 1];
  if (last?.role === 'user') {
    next = next.slice(0, -1);
  }
  return next;
}

// E.1: honest, human-readable label for how deeply the system knows a source.
const KNOWLEDGE_LEVEL_LABEL: Record<KnowledgeLevel, string> = {
  personal_read: 'Читали вместе',
  personal_owned: 'В вашей библиотеке',
  ondemand: 'Нашёл для вас',
  metadata_only: 'По описанию',
};

// A.2 suggest_action types → localized label + execution mode. Navigable actions
// route the user immediately; note/highlight persist into the user-scoped notes
// store; add_to_selection saves the book into the user's selection. Unknown types
// stay pending and are surfaced honestly rather than firing a misleading no-op.
type ActionMode = 'open_passage' | 'open_book' | 'note' | 'selection' | 'pending';
const ACTION_META: Record<string, { label: string; mode: ActionMode; noteKind?: NoteKind }> = {
  open_passage: { label: 'Открыть отрывок', mode: 'open_passage' },
  open_book: { label: 'Открыть книгу', mode: 'open_book' },
  create_note: { label: 'Сохранить заметку', mode: 'note', noteKind: 'note' },
  highlight: { label: 'Выделить', mode: 'note', noteKind: 'highlight' },
  add_to_selection: { label: 'В подборку', mode: 'selection' },
};
const PENDING_ACTION_HINT = 'Скоро — это действие пока недоступно';

// E.2 polyphony trace shape (privacy-safe: counts + ids only, never raw text).
type PolyphonyTrace = {
  voice_count?: number;
  cross_book?: boolean;
  content_item_ids?: string[];
};

// One attributed author voice (a distinct book) shown in the polyphony block.
type VoiceBlock = {
  content_item_id: string;
  title: string;
  knowledge_level?: KnowledgeLevel;
  locator?: Record<string, unknown>;
};

// E.2: turn the polyphony trace into attributed voice cards by joining each
// distinct voice (in trace order) to its best source for title/level/locator.
// Keeps the authors visibly distinct instead of collapsing them into one narrator.
function buildVoiceBlocks(
  polyphony: PolyphonyTrace | undefined,
  sources: ConversationalSourceDto[] | undefined,
): VoiceBlock[] {
  if (!polyphony?.cross_book || !polyphony.content_item_ids?.length) {
    return [];
  }
  const byId = new Map<string, ConversationalSourceDto>();
  for (const s of sources ?? []) {
    const cid = s.content_item_id;
    if (cid && !byId.has(cid)) {
      byId.set(cid, s);
    }
  }
  return polyphony.content_item_ids.map((cid) => {
    const src = byId.get(cid);
    return {
      content_item_id: cid,
      title: src?.title || cid,
      knowledge_level: src?.knowledge_level,
      locator: src?.locator,
    };
  });
}

export function ChatExperience() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<Message[]>([GREETING_MESSAGE]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  // A.2/Level 0: tracks the persistence state of note/highlight actions keyed by
  // `${messageIndex}:${actionIndex}` so the UI can disable + label them honestly.
  const [actionStatus, setActionStatus] = useState<Record<string, 'saving' | 'done' | 'error'>>({});
  // D.4: conversation_id ties the browser thread to the server-authoritative
  // history. Seeded from the URL so a thread is shareable/reloadable.
  const [conversationId, setConversationId] = useState<string | null>(
    () => searchParams.get('conversation_id'),
  );
  // Tracks which thread has already been hydrated (or created locally) so the
  // load effect never refetches or cancels itself on re-render.
  const loadedConversationRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // Sidebar of past threads (server-authoritative list).
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  // D.3: first-run onboarding explainer. Dismissal is remembered in localStorage
  // (UI-only) so returning users see a compact starter strip instead.
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [editingLastExchange, setEditingLastExchange] = useState(false);

  useEffect(() => {
    try {
      setOnboardingDismissed(
        globalThis.localStorage?.getItem(ONBOARDING_DISMISSED_KEY) === '1',
      );
    } catch {
      // Private mode / storage disabled: keep the explainer visible.
    }
  }, []);

  function dismissOnboarding() {
    setOnboardingDismissed(true);
    try {
      globalThis.localStorage?.setItem(ONBOARDING_DISMISSED_KEY, '1');
    } catch {
      // Non-critical: dismissal just won't persist across reloads.
    }
  }

  // Identity comes from the authenticated session (A.1); we only check that the
  // user is logged in. History is server-authoritative (D.4) — no localStorage.
  useEffect(() => {
    if (isAuthenticated === null && !userError) {
      getCurrentUser()
        .then((u) => {
          if (u?.id) {
            setIsAuthenticated(true);
          } else {
            setIsAuthenticated(false);
            setUserError('Нужно войти, чтобы использовать чат.');
          }
        })
        .catch(() => {
          setIsAuthenticated(false);
          setUserError('Не удалось получить текущего пользователя.');
        });
    }
  }, [isAuthenticated, userError]);

  // D.4: history is server-authoritative. When a thread is selected (via URL or
  // sidebar) hydrate it from the backend exactly once per conversation id.
  useEffect(() => {
    if (!isAuthenticated || !conversationId) return;
    if (loadedConversationRef.current === conversationId) return;

    let cancelled = false;
    loadedConversationRef.current = conversationId;
    getConversation(conversationId)
      .then((detail) => {
        if (cancelled || detail.turns.length === 0) return;
        setEditingLastExchange(false);
        setMessages(
          detail.turns.map((turn) => ({
            role: turn.role,
            content: turn.content,
            sources: turn.sources ?? undefined,
          })),
        );
      })
      .catch(() => {
        // A missing/foreign thread should not break the chat surface; fall back
        // to a fresh conversation rather than surfacing a hard error.
        if (!cancelled) {
          loadedConversationRef.current = null;
          setConversationId(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, conversationId]);

  // Load the thread sidebar once authenticated. Kept separate from hydration so
  // a failure here never blocks the active conversation.
  useEffect(() => {
    if (!isAuthenticated) return;

    let cancelled = false;
    listConversations({ limit: 50 })
      .then((response) => {
        if (!cancelled) setConversations(response.items);
      })
      .catch(() => {
        // Sidebar is a convenience surface; ignore load failures silently.
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  async function refreshConversations() {
    try {
      const response = await listConversations({ limit: 50 });
      setConversations(response.items);
    } catch {
      // Non-critical refresh; leave the existing list in place.
    }
  }

  function startNewThread() {
    loadedConversationRef.current = null;
    setConversationId(null);
    setMessages([GREETING_MESSAGE]);
    setInput('');
    setEditingLastExchange(false);
    router.replace('/');
  }

  function switchThread(id: string) {
    if (id === conversationId) return;
    loadedConversationRef.current = null;
    setConversationId(id);
    setMessages([GREETING_MESSAGE]);
    setInput('');
    setEditingLastExchange(false);
    const params = new URLSearchParams(searchParams.toString());
    params.set('conversation_id', id);
    router.replace(`/?${params.toString()}`);
  }

  async function handleDeleteThread(id: string) {
    try {
      await deleteConversation(id);
    } catch {
      return;
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (id === conversationId) {
      startNewThread();
    }
  }

  // Reader handoff prefill: if came from reader, prefill starter or auto-send context
  useEffect(() => {
    const fromReader = searchParams.get('from_reader');
    const contentItemId = searchParams.get('content_item_id');
    if (fromReader && contentItemId && isAuthenticated && messages.length === 1) {
      const title = searchParams.get('title');
      const subject = title ? `«${title}»` : `эту книгу (id=${contentItemId})`;
      const starter = `Обсуди ${subject} в контексте текущего чтения. Что важного здесь для меня?`;
      setInput(starter);
      // Optionally auto-send for seamless:
      // handleSendWithMessage(starter);
      return;
    }
    // E.3 command-palette handoff: «Спросить Аристотеля: …» prefills the composer
    // (never auto-sends — the user stays in control of when to ask).
    const ask = searchParams.get('ask');
    if (ask && messages.length === 1) {
      setInput(ask);
    }
  }, [searchParams, isAuthenticated, messages.length]);

  async function handleSend() {
    const replace = editingLastExchange ? 'exchange' : undefined;
    setEditingLastExchange(false);
    await handleSendWithMessage(input.trim(), { replace });
  }

  async function handleRegenerate() {
    if (!conversationId || isLoading) return;
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser?.content.trim()) return;
    setEditingLastExchange(false);
    await handleSendWithMessage(lastUser.content, { replace: 'assistant' });
  }

  function startEditLast() {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    setInput(lastUser.content);
    setEditingLastExchange(true);
  }

  function cancelEdit() {
    setEditingLastExchange(false);
    setInput('');
  }

  async function handleSendWithMessage(
    message: string,
    options: { replace?: 'assistant' | 'exchange' } = {},
  ) {
    const trimmed = message.trim();
    if (!trimmed || !isAuthenticated || isLoading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const replace = options.replace ?? 'none';
    let base = messages;
    if (replace === 'assistant') {
      base = dropLastAssistant(base);
    } else if (replace === 'exchange') {
      base = dropLastExchange(base);
    }

    const userMessage: Message = { role: 'user', content: trimmed };
    const streamingAssistant: Message = { role: 'assistant', content: '' };
    const nextMessages =
      replace === 'assistant'
        ? [...base, streamingAssistant]
        : [...base, userMessage, streamingAssistant];
    setMessages(nextMessages);
    setInput('');
    setIsLoading(true);

    try {
      const result: ConversationalChatResponse = await chatConversational(
        {
          message: trimmed,
          conversation_id: conversationId,
          ...(replace !== 'none' ? { replace } : {}),
        },
        {
          signal: controller.signal,
          onToken: (text) => {
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = { ...last, content: last.content + text };
              }
              return copy;
            });
          },
        },
      );

      // Persist the server-assigned thread id so subsequent turns and reloads
      // stay attached to the same conversation (D.4).
      if (result.conversation_id && result.conversation_id !== conversationId) {
        const isNewThread = conversationId === null;
        // Mark as already-hydrated: the turns we just produced are authoritative,
        // so the load effect must not refetch this thread.
        loadedConversationRef.current = result.conversation_id;
        setConversationId(result.conversation_id);
        const params = new URLSearchParams(searchParams.toString());
        params.set('conversation_id', result.conversation_id);
        router.replace(`/?${params.toString()}`);
        if (isNewThread) {
          void refreshConversations();
        }
      }

      const assistantMessage: Message = {
        role: 'assistant',
        content: result.assistant_response,
        sources: result.sources,
        suggested_actions: result.suggested_actions as SuggestedAction[],
        retrieval_trace: result.retrieval_trace,
      };
      setMessages((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = assistantMessage;
        return copy;
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last?.role === 'assistant' && last.content.trim().length === 0) {
            return prev.slice(0, -1);
          }
          return prev;
        });
        return;
      }
      const errMsg = e instanceof Error ? e.message : 'Ошибка при обращении к Аристотелю.';
      setMessages((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = {
          role: 'assistant',
          content: `Извини, возникла проблема: ${errMsg}. Попробуй перефразировать.`,
        };
        return copy;
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsLoading(false);
    }
  }

  function handleStop() {
    abortRef.current?.abort();
    setIsLoading(false);
  }

  // Onboarding examples from vision (mood, "я уже где-то встречал", Nietzsche-style)
  const onboardingExamples = [
    { label: 'Настроение: меланхолия и поиск смысла', msg: 'Что в моей библиотеке передает меланхолию и поиск смысла жизни?' },
    { label: 'Я уже где-то встречал похожую мысль', msg: 'Я уже где-то встречал похожую мысль об Übermensch — напомни и найди параллели.' },
    { label: 'Обсудить Ницше / Заратустру', msg: 'Синтезируй идеи о сверхчеловеке из Заратустры и других книг в библиотеке.' },
  ];

  function handleSuggested(action: SuggestedAction, statusKey?: string) {
    const type = action?.type;
    const meta = type ? ACTION_META[type] : undefined;
    const cid = action?.content_item_id;
    if (!meta || meta.mode === 'pending' || !cid) {
      // Unknown / unsupported types stay proposal-only; the button is disabled.
      return;
    }
    if (meta.mode === 'note') {
      void persistNote(action, meta.noteKind ?? 'note', cid, statusKey);
      return;
    }
    if (meta.mode === 'selection') {
      void persistSelection(action, cid, statusKey);
      return;
    }
    // Seamless handoff to reader / book card, carrying conversation context for return.
    const ctx = encodeURIComponent(
      action.conversation_context || messages[messages.length - 1]?.content || 'Продолжаем из чата.',
    );
    if (meta.mode === 'open_passage') {
      const locatorStr = encodeURIComponent(JSON.stringify(action.locator || {}));
      router.push(`/items/${cid}/read?conv_context=${ctx}&locator=${locatorStr}`);
      return;
    }
    // open_book
    router.push(`/items/${cid}?conv_context=${ctx}`);
  }

  // Persists a chat-proposed note/highlight into the user-scoped notes store.
  // The note body comes from the action's snippet (falling back to its reason);
  // source='chat' lets the personal memory layer prioritise these later.
  async function persistNote(
    action: SuggestedAction,
    kind: NoteKind,
    contentItemId: string,
    statusKey?: string,
  ) {
    const body = (action.text_snippet || action.reason || '').trim();
    if (!body) {
      return;
    }
    if (statusKey) {
      setActionStatus((prev) => ({ ...prev, [statusKey]: 'saving' }));
    }
    try {
      await createNote({
        content_item_id: contentItemId,
        kind,
        body,
        locator: (action.locator as Record<string, unknown> | null) ?? null,
        source: 'chat',
      });
      if (statusKey) {
        setActionStatus((prev) => ({ ...prev, [statusKey]: 'done' }));
      }
    } catch {
      if (statusKey) {
        setActionStatus((prev) => ({ ...prev, [statusKey]: 'error' }));
      }
    }
  }

  // Saves a chat-proposed book into the user's selection (idempotent server-side).
  // The reason/snippet becomes the selection note; source='chat' marks provenance.
  async function persistSelection(
    action: SuggestedAction,
    contentItemId: string,
    statusKey?: string,
  ) {
    const note = (action.reason || action.text_snippet || '').trim() || null;
    if (statusKey) {
      setActionStatus((prev) => ({ ...prev, [statusKey]: 'saving' }));
    }
    try {
      await addToSelection({
        content_item_id: contentItemId,
        note,
        source: 'chat',
      });
      if (statusKey) {
        setActionStatus((prev) => ({ ...prev, [statusKey]: 'done' }));
      }
    } catch {
      if (statusKey) {
        setActionStatus((prev) => ({ ...prev, [statusKey]: 'error' }));
      }
    }
  }

  const lastIdx = messages.length - 1;
  const lastMessage = messages[lastIdx];
  const canMutateLastExchange =
    !isLoading &&
    !editingLastExchange &&
    Boolean(conversationId) &&
    lastMessage?.role === 'assistant' &&
    !lastMessage.ephemeral &&
    lastMessage.content.trim().length > 0;
  let lastUserIdx = -1;
  if (canMutateLastExchange) {
    for (let i = lastIdx - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
  }

  return (
    <div className="companion-workspace">
      <ChatRail
        open={railOpen}
        onOpenChange={setRailOpen}
        conversations={conversations}
        conversationId={conversationId}
        disabled={!!userError}
        onNewThread={startNewThread}
        onSwitchThread={switchThread}
        onDeleteThread={(id) => {
          void handleDeleteThread(id);
        }}
      />

      <div className="companion-main">
      <div className="companion-rail-mobile-bar">
        <Button type="button" variant="secondary" size="sm" onClick={() => setRailOpen(true)}>
          Диалоги
        </Button>
      </div>
      <h1 className="sr-only">Чат с Аристотелем</h1>
      {isAuthenticated === null ? (
        <p className="text-sm text-muted-foreground">Проверяем сессию…</p>
      ) : null}
      {userError ? (
        <EmptyState
          kicker="вход"
          title="Чтобы разговаривать с Аристотелем, войдите"
          description="Чат опирается на вашу библиотеку и личный контекст, поэтому нужна сессия. После входа вы вернётесь сюда."
          action={
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href={buildLoginHref('/')}>Войти</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href={buildRegisterHref('/')}>Создать аккаунт</Link>
              </Button>
            </div>
          }
        />
      ) : null}

      {isAuthenticated ? (
        <>
      {messages.length <= 1 ? (
        <ChatOnboarding
          examples={onboardingExamples}
          dismissed={onboardingDismissed}
          disabled={isLoading}
          onPick={handleSendWithMessage}
          onDismiss={dismissOnboarding}
        />
      ) : null}

      <div
        className="companion-transcript"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Переписка с Аристотелем"
      >
        {messages.map((m, idx) => (
          <div key={idx} className={m.role === 'user' ? 'text-right' : ''}>
            <div
              className={`inline-block max-w-[85%] rounded px-3 py-2 text-sm ${
                m.role === 'user'
                  ? 'bg-primary text-primary-foreground whitespace-pre-wrap'
                  : 'bg-muted'
              }`}
            >
              {m.role === 'assistant' ? <ChatMarkdown>{m.content}</ChatMarkdown> : m.content}
            </div>

            {idx === lastUserIdx ? (
              <div className="companion-turn-actions">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-xs"
                  onClick={startEditLast}
                >
                  Изменить
                </Button>
              </div>
            ) : null}

            {m.role === 'assistant' && m.sources && m.sources.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>Источники:</span>
                {m.sources.map((s, i) => {
                  const label = s.title || s.content_item_id || `src${i}`;
                  const level = s.knowledge_level;
                  const levelLabel = level ? KNOWLEDGE_LEVEL_LABEL[level] : null;
                  const href = buildChatSourceHref(s);
                  return (
                    <span key={i} className="inline-flex items-center gap-1">
                      {href ? (
                        <Link
                          href={href}
                          className="font-medium text-foreground underline underline-offset-2 hover:text-accent-foreground"
                        >
                          {label}
                        </Link>
                      ) : (
                        <span>{label}</span>
                      )}
                      {levelLabel && (
                        <span className="rounded-full border px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
                          {levelLabel}
                        </span>
                      )}
                      {i < m.sources!.length - 1 && <span>,</span>}
                    </span>
                  );
                })}
              </div>
            )}

            {m.role === 'assistant' && m.retrieval_trace && Boolean(m.retrieval_trace.memory_used) && (
              <p className="mt-1 text-xs text-muted-foreground">Учтён личный контекст</p>
            )}

            {m.role === 'assistant' &&
              m.retrieval_trace &&
              (() => {
                // E.2: when the answer synthesizes across distinct books, surface
                // each voice as its own attributed card (title + honest knowledge
                // level + "open passage") so the user sees the debate is moderated
                // with distinct, attributed voices — not homogenized into one narrator.
                const polyphony = m.retrieval_trace.polyphony as PolyphonyTrace | undefined;
                const voices = buildVoiceBlocks(polyphony, m.sources);
                if (voices.length === 0) return null;
                return (
                  <div className="mt-2 rounded-md border p-2">
                    <div className="mb-1.5 inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                      <span aria-hidden>♟</span>
                      Полифония: {voices.length} голосов — каждый атрибутирован
                    </div>
                    <div className="stack gap-1.5">
                      {voices.map((v, i) => {
                        const levelLabel = v.knowledge_level
                          ? KNOWLEDGE_LEVEL_LABEL[v.knowledge_level]
                          : null;
                        return (
                          <div
                            key={v.content_item_id}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                              <span className="shrink-0 text-muted-foreground">Голос {i + 1}:</span>
                              <span className="truncate font-medium">{v.title}</span>
                              {levelLabel && (
                                <span className="shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
                                  {levelLabel}
                                </span>
                              )}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="shrink-0 text-xs"
                              onClick={() =>
                                handleSuggested({
                                  type: 'open_passage',
                                  content_item_id: v.content_item_id,
                                  locator: v.locator,
                                })
                              }
                            >
                              Открыть отрывок
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-1.5 text-[10px] text-muted-foreground">
                      Где авторы расходятся — смотри в ответе выше; каждое утверждение атрибутировано
                      книге.
                    </div>
                  </div>
                );
              })()}

            {m.role === 'assistant' && m.suggested_actions && m.suggested_actions.length > 0 && (
              <div className="mt-2">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Можно сделать</div>
                <div className="flex flex-wrap gap-2">
                  {m.suggested_actions.map((act: SuggestedAction, i) => {
                    const meta = act.type ? ACTION_META[act.type] : undefined;
                    const pending = !meta || meta.mode === 'pending';
                    const label = meta?.label ?? 'Действие';
                    const statusKey = `${idx}:${i}`;
                    const status = actionStatus[statusKey];
                    const isPersisting = meta?.mode === 'note' || meta?.mode === 'selection';
                    const disabled = pending || status === 'saving' || status === 'done';
                    let suffix = '';
                    if (pending) {
                      suffix = ' · скоро';
                    } else if (isPersisting && status === 'saving') {
                      suffix = ' · сохраняю…';
                    } else if (isPersisting && status === 'done') {
                      suffix = ' · сохранено';
                    } else if (isPersisting && status === 'error') {
                      suffix = ' · ошибка';
                    }
                    return (
                      <Button
                        key={i}
                        variant="secondary"
                        size="sm"
                        onClick={() => handleSuggested(act, statusKey)}
                        disabled={disabled}
                        className="text-xs"
                        title={
                          pending
                            ? PENDING_ACTION_HINT
                            : act.conversation_context
                              ? `С контекстом: ${act.conversation_context}`
                              : act.reason || ''
                        }
                      >
                        {label}
                        {suffix}
                        {act.reason ? ` — ${act.reason}` : ''}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}

            {idx === lastIdx && canMutateLastExchange ? (
              <div className="companion-turn-actions">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-xs"
                  onClick={() => {
                    void handleRegenerate();
                  }}
                >
                  Ещё раз
                </Button>
              </div>
            ) : null}
          </div>
        ))}

        {isLoading && messages[messages.length - 1]?.content === '' ? (
          <div className="text-sm text-muted-foreground">Думаю глубже...</div>
        ) : null}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="companion-composer"
      >
        {editingLastExchange ? (
          <p className="text-xs text-muted-foreground">Редактирование последнего вопроса</p>
        ) : null}
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void handleSend();
            }
          }}
          placeholder={
            editingLastExchange
              ? 'Исправьте вопрос и отправьте снова'
              : 'Спроси о связях в библиотеке, личных заметках, попроси синтез или открыть отрывок...'
          }
          disabled={isLoading}
          className="companion-composer-input"
          aria-keyshortcuts="Enter"
        />
        <div className="companion-composer-actions">
          {isLoading ? (
            <Button type="button" variant="secondary" onClick={handleStop}>
              Остановить
            </Button>
          ) : (
            <>
              {editingLastExchange ? (
                <Button type="button" variant="ghost" onClick={cancelEdit}>
                  Отмена
                </Button>
              ) : null}
              <Button type="submit" disabled={!input.trim()}>
                Отправить
              </Button>
            </>
          )}
        </div>
      </form>
        </>
      ) : null}
      </div>
    </div>
  );
}
