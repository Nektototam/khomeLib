'use client';

import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { ChatMarkdown } from '@/components/app/chat-markdown';
import { buildChatSourceHref } from '@/lib/chat-sources';

import {
  ACTION_META,
  KNOWLEDGE_LEVEL_LABEL,
  PENDING_ACTION_HINT,
  buildVoiceBlocks,
  type Message,
  type PolyphonyTrace,
  type SuggestedAction,
} from './chat-types';

type ChatMessageCardProps = Readonly<{
  message: Message;
  messageIndex: number;
  isLastUserMessage: boolean;
  isLastRegeneratableMessage: boolean;
  actionStatus: Record<string, 'saving' | 'done' | 'error'>;
  onStartEditLast: () => void;
  onRegenerate: () => void;
  onSuggestedAction: (action: SuggestedAction, statusKey?: string) => void;
}>;

export function ChatMessageCard({
  message: m,
  messageIndex: idx,
  isLastUserMessage,
  isLastRegeneratableMessage,
  actionStatus,
  onStartEditLast,
  onRegenerate,
  onSuggestedAction,
}: ChatMessageCardProps) {
  const polyphony = m.retrieval_trace?.polyphony as PolyphonyTrace | undefined;
  const voices =
    m.role === 'assistant' && m.retrieval_trace ? buildVoiceBlocks(polyphony, m.sources) : [];

  return (
    <div className={m.role === 'user' ? 'text-right' : ''}>
      <div
        className={`inline-block max-w-[85%] rounded px-3 py-2 text-sm ${
          m.role === 'user'
            ? 'bg-primary text-primary-foreground whitespace-pre-wrap'
            : 'bg-muted'
        }`}
      >
        {m.role === 'assistant' ? <ChatMarkdown>{m.content}</ChatMarkdown> : m.content}
      </div>

      {isLastUserMessage ? (
        <div className="companion-turn-actions">
          <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={onStartEditLast}>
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

      {voices.length > 0 ? (
        <div className="mt-2 rounded-md border p-2">
          <div className="mb-1.5 inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
            <span aria-hidden>♟</span>
            Полифония: {voices.length} голосов — каждый атрибутирован
          </div>
          <div className="stack gap-1.5">
            {voices.map((v, i) => {
              const levelLabel = v.knowledge_level ? KNOWLEDGE_LEVEL_LABEL[v.knowledge_level] : null;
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
                      onSuggestedAction({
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
            Где авторы расходятся — смотри в ответе выше; каждое утверждение атрибутировано книге.
          </div>
        </div>
      ) : null}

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
                  onClick={() => onSuggestedAction(act, statusKey)}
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

      {isLastRegeneratableMessage ? (
        <div className="companion-turn-actions">
          <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={onRegenerate}>
            Ещё раз
          </Button>
        </div>
      ) : null}
    </div>
  );
}
