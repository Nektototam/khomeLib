'use client';

import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import type { ConversationSummaryDto } from '@/lib/types/ai';

type ChatRailBodyProps = {
  conversations: ConversationSummaryDto[];
  conversationId: string | null;
  disabled: boolean;
  onNewThread: () => void;
  onSwitchThread: (id: string) => void;
  onDeleteThread: (id: string) => void;
};

export function ChatRailBody({
  conversations,
  conversationId,
  disabled,
  onNewThread,
  onSwitchThread,
  onDeleteThread,
}: ChatRailBodyProps) {
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={onNewThread}
        disabled={disabled}
        className="w-full"
      >
        + Новый диалог
      </Button>
      <div className="companion-thread-list">
        {conversations.length === 0 ? (
          <p className="text-xs text-muted-foreground px-1">Пока нет сохранённых диалогов.</p>
        ) : (
          conversations.map((conversation) => {
            const isActive = conversation.id === conversationId;
            const label =
              conversation.title?.trim() ||
              `Диалог от ${new Date(conversation.created_at).toLocaleDateString()}`;
            return (
              <div
                key={conversation.id}
                className={`group flex items-center gap-1 rounded px-2 py-1.5 text-sm ${
                  isActive ? 'bg-muted' : 'hover:bg-muted/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSwitchThread(conversation.id)}
                  className="flex-1 truncate text-left"
                  title={label}
                >
                  {label}
                  <span className="ml-1 text-[10px] text-muted-foreground">
                    ({conversation.turn_count})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteThread(conversation.id)}
                  className="text-xs text-muted-foreground hover:text-[var(--danger)]"
                  title="Удалить диалог"
                  aria-label="Удалить диалог"
                >
                  ✕
                </button>
              </div>
            );
          })
        )}
      </div>

      <nav className="companion-library-nav" aria-label="Разделы библиотеки">
        <span className="companion-library-nav-label">Библиотека</span>
        <Link href="/catalog" className="companion-library-link">
          Каталог
        </Link>
        <Link href="/me" className="companion-library-link">
          Моё чтение
        </Link>
        <Link href="/me/search" className="companion-library-link">
          Личный поиск
        </Link>
        <Link href="/home" className="companion-library-link">
          Сценарии
        </Link>
        <Link href="/lyceum" className="companion-library-link">
          Лицей
        </Link>
      </nav>
    </>
  );
}

type ChatRailProps = ChatRailBodyProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ChatRail({
  open,
  onOpenChange,
  conversations,
  conversationId,
  disabled,
  onNewThread,
  onSwitchThread,
  onDeleteThread,
}: ChatRailProps) {
  const shared = {
    conversations,
    conversationId,
    disabled,
    onDeleteThread,
  };

  return (
    <>
      <aside className="companion-rail">
        <ChatRailBody
          {...shared}
          onNewThread={onNewThread}
          onSwitchThread={onSwitchThread}
        />
      </aside>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="left" aria-describedby={undefined}>
          <SheetTitle>Диалоги</SheetTitle>
          <ChatRailBody
            {...shared}
            onNewThread={() => {
              onNewThread();
              onOpenChange(false);
            }}
            onSwitchThread={(id) => {
              onSwitchThread(id);
              onOpenChange(false);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
