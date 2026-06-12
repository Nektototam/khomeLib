'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { chatConversational } from '@/lib/api/ai';
import { getCurrentUser } from '@/lib/api/auth';
import type { ConversationalChatResponse } from '@/lib/types/ai';

import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

type Message = {
  role: 'user' | 'assistant';
  content: string;
  sources?: Record<string, unknown>[];
  suggested_actions?: Record<string, unknown>[];
};

export default function ChatPage() {
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: 'Привет! Я Аристотель — проводник по твоей библиотеке. Спрашивай о прочитанном, ищи связи, проси открыть отрывки. Личный контекст всегда в приоритете.',
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);

  // Load current user on mount (for skeleton user_id in payload)
  useEffect(() => {
    if (userId === null && !userError) {
      getCurrentUser()
        .then((u) => {
          if (u?.id) {
            setUserId(u.id);
          } else {
            setUserError('Нужно войти, чтобы использовать чат (скелет требует user_id).');
          }
        })
        .catch(() => setUserError('Не удалось получить текущего пользователя.'));
    }
  }, [userId, userError]);

  async function handleSend() {
    const trimmed = input.trim();
    if (!trimmed || !userId || isLoading) return;

    const userMessage: Message = { role: 'user', content: trimmed };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput('');
    setIsLoading(true);

    // Build short history for backend (last turns as strings, personal priority respected on server)
    const history = nextMessages.slice(-6).map((m) =>
      `${m.role === 'user' ? 'Пользователь' : 'Аристотель'}: ${m.content}`
    );

    try {
      const result: ConversationalChatResponse = await chatConversational({
        user_id: userId,
        message: trimmed,
        conversation_history: history,
      });

      const assistantMessage: Message = {
        role: 'assistant',
        content: result.assistant_response,
        sources: result.sources,
        suggested_actions: result.suggested_actions,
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
              <div className="mt-1 text-xs text-muted-foreground">
                Источники: {m.sources.map((s: any, i) => s.title || s.content_item_id || `src${i}`).join(', ')}
              </div>
            )}

            {m.role === 'assistant' && m.suggested_actions && m.suggested_actions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {m.suggested_actions.map((act: any, i) => (
                  <Button
                    key={i}
                    variant="outline"
                    size="sm"
                    onClick={() => handleSuggested(act)}
                    className="text-xs"
                  >
                    {act.type || 'Действие'} {act.reason ? `— ${act.reason}` : ''}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ))}

        {isLoading && <div className="text-sm text-muted-foreground">Думаю глубже...</div>}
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

      <p className="text-[10px] text-muted-foreground">
        Минимальная поверхность Phase 2. Полноценный handoff в reader и suggested actions — следующим шагом.
        Backend: /api/v1/ai/chat (conversational core).
      </p>
    </div>
  );
}
