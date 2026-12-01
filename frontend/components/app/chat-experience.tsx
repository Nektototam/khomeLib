'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { chatConversational, deleteConversation, getConversation, listConversations } from '@/lib/api/ai';
import { getCurrentUser } from '@/lib/api/auth';
import { buildLoginHref, buildRegisterHref } from '@/lib/api/client';
import { createNote } from '@/lib/api/notes';
import { addToSelection } from '@/lib/api/selections';
import type { NoteKind } from '@/lib/types/notes';
import type { ConversationalChatResponse, ConversationSummaryDto } from '@/lib/types/ai';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Textarea } from '@/components/ui/textarea';
import { ChatOnboarding } from '@/components/app/chat-onboarding';
import { ChatRail } from '@/components/app/chat-rail';
import { ChatMessageCard } from '@/components/app/chat-message-card';
import {
  ACTION_META,
  CHAT_ONBOARDING_EXAMPLES,
  GREETING_MESSAGE,
  ONBOARDING_DISMISSED_KEY,
  dropLastAssistant,
  dropLastExchange,
  type Message,
  type SuggestedAction,
} from '@/components/app/chat-types';

export function ChatExperience() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<Message[]>([GREETING_MESSAGE]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<Record<string, 'saving' | 'done' | 'error'>>({});
  const [conversationId, setConversationId] = useState<string | null>(
    () => searchParams.get('conversation_id'),
  );
  const loadedConversationRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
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
        if (!cancelled) {
          loadedConversationRef.current = null;
          setConversationId(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, conversationId]);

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

  useEffect(() => {
    const fromReader = searchParams.get('from_reader');
    const contentItemId = searchParams.get('content_item_id');
    if (fromReader && contentItemId && isAuthenticated && messages.length === 1) {
      const title = searchParams.get('title');
      const subject = title ? `«${title}»` : `эту книгу (id=${contentItemId})`;
      setInput(`Обсуди ${subject} в контексте текущего чтения. Что важного здесь для меня?`);
      return;
    }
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

      if (result.conversation_id && result.conversation_id !== conversationId) {
        const isNewThread = conversationId === null;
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

  function handleSuggested(action: SuggestedAction, statusKey?: string) {
    const type = action?.type;
    const meta = type ? ACTION_META[type] : undefined;
    const cid = action?.content_item_id;
    if (!meta || meta.mode === 'pending' || !cid) {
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
    const ctx = encodeURIComponent(
      action.conversation_context || messages[messages.length - 1]?.content || 'Продолжаем из чата.',
    );
    if (meta.mode === 'open_passage') {
      const locatorStr = encodeURIComponent(JSON.stringify(action.locator || {}));
      router.push(`/items/${cid}/read?conv_context=${ctx}&locator=${locatorStr}`);
      return;
    }
    router.push(`/items/${cid}?conv_context=${ctx}`);
  }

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
                examples={CHAT_ONBOARDING_EXAMPLES}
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
                <ChatMessageCard
                  key={idx}
                  message={m}
                  messageIndex={idx}
                  isLastUserMessage={idx === lastUserIdx}
                  isLastRegeneratableMessage={idx === lastIdx && canMutateLastExchange}
                  actionStatus={actionStatus}
                  onStartEditLast={startEditLast}
                  onRegenerate={() => {
                    void handleRegenerate();
                  }}
                  onSuggestedAction={handleSuggested}
                />
              ))}

              {isLoading && messages[messages.length - 1]?.content === '' ? (
                <div className="text-sm text-muted-foreground">Думаю глубже...</div>
              ) : null}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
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
