'use client';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export type OnboardingExample = {
  label: string;
  msg: string;
};

type ChatOnboardingProps = {
  examples: readonly OnboardingExample[];
  dismissed: boolean;
  disabled?: boolean;
  onPick: (message: string) => void;
  onDismiss: () => void;
};

// D.3: first-screen explainer that frames the chat-first default — "ask the
// library in your own words". Shown on a fresh thread. After the user dismisses
// it, the verbose explainer collapses but starter examples stay available so a
// blank conversation never feels empty.
export function ChatOnboarding({
  examples,
  dismissed,
  disabled,
  onPick,
  onDismiss,
}: Readonly<ChatOnboardingProps>) {
  const exampleChips = (
    <div className="flex flex-wrap gap-2">
      {examples.map((example) => (
        <Button
          key={example.label}
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onPick(example.msg)}
          disabled={disabled}
        >
          {example.label}
        </Button>
      ))}
    </div>
  );

  if (dismissed) {
    return (
      <div className="stack compact-gap">
        <span className="text-xs text-muted-foreground">С чего начать:</span>
        {exampleChips}
      </div>
    );
  }

  return (
    <Card asChild className="stack p-5">
      <section aria-label="Знакомство с чатом">
        <span className="kicker">знакомство</span>
        <h2 className="text-xl font-semibold">Спросите библиотеку своими словами</h2>
        <p className="text-muted-foreground">
          Это не строка поиска, а разговор. Опишите настроение, идею или вопрос обычным языком —
          Аристотель найдёт книги, приведёт цитаты с источниками и предложит открыть нужный отрывок.
          Ваши заметки и прочитанное всегда в приоритете.
        </p>
        <ul className="stack compact-gap text-sm text-muted-foreground">
          <li>· «Что у меня есть про стоицизм простыми словами?»</li>
          <li>· «Найди мрачную короткую фантастику на вечер»</li>
          <li>· «Я где-то встречал похожую мысль — напомни и найди параллели»</li>
        </ul>
        <div className="stack compact-gap">
          <span className="text-xs text-muted-foreground">Или начните с примера:</span>
          {exampleChips}
        </div>
        <div>
          <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
            Понятно, скрыть подсказку
          </Button>
        </div>
      </section>
    </Card>
  );
}
