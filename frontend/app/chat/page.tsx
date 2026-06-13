'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { chatConversational, getConversation } from '@/lib/api/ai';
import { getCurrentUser } from '@/lib/api/auth';
import type {
  ConversationalChatResponse,
  ConversationalSourceDto,
  KnowledgeLevel,
} from '@/lib/types/ai';

import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

type Message = {
  role: 'user' | 'assistant';
  content: string;
  sources?: ConversationalSourceDto[];
  suggested_actions?: Record<string, unknown>[];
  retrieval_trace?: Record<string, unknown> | null;
};

// E.1: honest, human-readable label for how deeply the system knows a source.
const KNOWLEDGE_LEVEL_LABEL: Record<KnowledgeLevel, string> = {
  personal_read: 'Читали вместе',
  personal_owned: 'В вашей библиотеке',
  ondemand: 'Нашёл для вас',
  metadata_only: 'По описанию',
};

export default function ChatPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: 'Привет! Я Аристотель — проводник по твоей библиотеке. Спрашивай о прочитанном, ищи связи, проси открыть отрывки. Личный контекст всегда в приоритете.',
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  // D.4: conversation_id ties the browser thread to the server-authoritative
  // history. Seeded from the URL so a thread is shareable/reloadable.
  const [conversationId, setConversationId] = useState<string | null>(
    () => searchParams.get('conversation_id'),
  );
  const [historyLoaded, setHistoryLoaded] = useState(false);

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

  // D.4: history is server-authoritative. When the URL carries a conversation_id
  // and the user is authenticated, hydrate the thread from the backend once.
  useEffect(() => {
    if (!isAuthenticated || historyLoaded || !conversationId) return;

    let cancelled = false;
    setHistoryLoaded(true);
    getConversation(conversationId)
      .then((detail) => {
        if (cancelled || detail.turns.length === 0) return;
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
          setConversationId(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, historyLoaded, conversationId]);

  // Reader handoff prefill: if came from reader, prefill starter or auto-send context
  useEffect(() => {
    const fromReader = searchParams.get('from_reader');
    const contentItemId = searchParams.get('content_item_id');
    if (fromReader && contentItemId && isAuthenticated && messages.length === 1) {
      const starter = `Обсуди эту книгу (id=${contentItemId}) в контексте текущего чтения. Что важного здесь для меня?`;
      setInput(starter);
      // Optionally auto-send for seamless:
      // handleSendWithMessage(starter);
    }
  }, [searchParams, isAuthenticated, messages.length]);

  async function handleSend() {
    await handleSendWithMessage(input.trim());
  }

  async function handleSendWithMessage(message: string) {
    const trimmed = message.trim();
    if (!trimmed || !isAuthenticated || isLoading) return;

    const userMessage: Message = { role: 'user', content: trimmed };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput('');
    setIsLoading(true);

    try {
      const result: ConversationalChatResponse = await chatConversational({
        message: trimmed,
        conversation_id: conversationId,
      });

      // Persist the server-assigned thread id so subsequent turns and reloads
      // stay attached to the same conversation (D.4).
      if (result.conversation_id && result.conversation_id !== conversationId) {
        setConversationId(result.conversation_id);
        const params = new URLSearchParams(searchParams.toString());
        params.set('conversation_id', result.conversation_id);
        router.replace(`/chat?${params.toString()}`);
      }

      const assistantMessage: Message = {
        role: 'assistant',
        content: result.assistant_response,
        sources: result.sources,
        suggested_actions: result.suggested_actions,
        retrieval_trace: result.retrieval_trace,
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'Ошибка при обращении к Аристотелю.';
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Извини, возникла проблема: ${errMsg}. Попробуй перефразировать.`,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  // Onboarding examples from vision (mood, "я уже где-то встречал", Nietzsche-style)
  const onboardingExamples = [
    { label: 'Настроение: меланхолия и поиск смысла', msg: 'Что в моей библиотеке передает меланхолию и поиск смысла жизни?' },
    { label: 'Я уже где-то встречал похожую мысль', msg: 'Я уже где-то встречал похожую мысль об Übermensch — напомни и найди параллели.' },
    { label: 'Обсудить Ницше / Заратустру', msg: 'Синтезируй идеи о сверхчеловеке из Заратустры и других книг в библиотеке.' },
  ];

  function handleSuggested(action: any) {
    console.log('Suggested action:', action);

    if (action?.type === 'open_passage' && action.content_item_id) {
      const cid = action.content_item_id;
      const locatorStr = encodeURIComponent(JSON.stringify(action.locator || {}));
      const ctx = encodeURIComponent(
        action.conversation_context || messages[messages.length - 1]?.content || 'Продолжаем из чата.'
      );
      // Seamless handoff to reader with context preserved
      router.push(`/items/${cid}/read?conv_context=${ctx}&locator=${locatorStr}`);
    } else {
      alert(`Действие: ${action?.type || 'unknown'}\n(Интеграция с reader в процессе)`);
    }
  }

  return (
    <div className="max-w-3xl mx-auto p-6 stack">
      <div className="stack compact-gap">
        <h1 className="text-2xl font-semibold">Чат с Аристотелем</h1>
        <p className="text-muted-foreground">
          Первичный интерфейс. Личный контекст приоритетен. Источники и suggested actions — прямо здесь.
        </p>
        {userError && <p className="text-red-600 text-sm">{userError}</p>}
      </div>

      <div className="border rounded-md p-4 min-h-[420px] stack gap-4 bg-background">
        {messages.map((m, idx) => (
          <div key={idx} className={m.role === 'user' ? 'text-right' : ''}>
            <div
              className={`inline-block max-w-[85%] rounded px-3 py-2 text-sm whitespace-pre-wrap ${
                m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'
              }`}
            >
              {m.content}
            </div>

            {m.role === 'assistant' && m.sources && m.sources.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>Источники:</span>
                {m.sources.map((s, i) => {
                  const label = s.title || s.content_item_id || `src${i}`;
                  const level = s.knowledge_level;
                  const levelLabel = level ? KNOWLEDGE_LEVEL_LABEL[level] : null;
                  return (
                    <span key={i} className="inline-flex items-center gap-1">
                      <span>{label}</span>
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

            {m.role === 'assistant' && m.retrieval_trace && Boolean(m.retrieval_trace.personal_summary) && (
              <details className="mt-1 text-xs text-muted-foreground">
                <summary>Memory profile (click to expand)</summary>
                <div className="italic pl-2">{String(m.retrieval_trace.personal_summary).substring(0, 200)}...</div>
              </details>
            )}

            {m.role === 'assistant' && m.retrieval_trace && Boolean(m.retrieval_trace.cost_estimate) && (
              <div className="mt-1 text-[10px] text-muted-foreground">
                Cost: {String(m.retrieval_trace.cost_estimate)} (Phase 3 indicator)
              </div>
            )}

            {m.role === 'assistant' && m.suggested_actions && m.suggested_actions.length > 0 && (
              <div className="mt-2">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Предлагаемые действия (инструменты чата):</div>
                <div className="flex flex-wrap gap-2">
                  {m.suggested_actions.map((act: any, i) => (
                    <Button
                      key={i}
                      variant="secondary"
                      size="sm"
                      onClick={() => handleSuggested(act)}
                      className="text-xs"
                      title={act.conversation_context ? `С контекстом: ${act.conversation_context}` : ''}
                    >
                      {act.type || 'Действие'} {act.reason ? `— ${act.reason}` : ''}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}

        {isLoading && <div className="text-sm text-muted-foreground">Думаю глубже...</div>}
      </div>

      {/* Onboarding examples (vision-aligned) */}
      <div className="stack compact-gap">
        <div className="text-xs text-muted-foreground">Примеры из видения (нажми, чтобы начать):</div>
        <div className="flex flex-wrap gap-2">
          {onboardingExamples.map((ex, i) => (
            <Button
              key={i}
              variant="secondary"
              size="sm"
              onClick={() => handleSendWithMessage(ex.msg)}
              disabled={isLoading || !!userError}
            >
              {ex.label}
            </Button>
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="stack gap-2"
      >
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Спроси о связях в библиотеке, личных заметках, попроси синтез или открыть отрывок..."
          disabled={isLoading || !!userError}
          className="min-h-[80px]"
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={!input.trim() || isLoading || !!userError}>
            Отправить
          </Button>
        </div>
      </form>

      {isLoading && (
        <div className="text-sm text-muted-foreground italic">
          Думаю глубже... (on-demand чанки для затронутых книг загружаются при необходимости)
        </div>
      )}

      <p className="text-[10px] text-muted-foreground">
        Phase 2: чат — primary surface. Reader и каталог — инструменты через suggested actions. История диалога
        ведётся на сервере. Backend conversational core полностью подключен.
      </p>
    </div>
  );
}
