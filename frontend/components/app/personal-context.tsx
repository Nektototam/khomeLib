import Link from 'next/link';

import { Button } from '@/components/ui/button';
import type { PersonalContext } from '@/lib/types/personalization';

import { PersonalContextEmptyState } from '@/components/app/personal-context-empty-state';

function formatDateTime(value: string | null): string {
  if (!value) {
    return 'ещё нет активности';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

type PersonalContextProps = {
  context: PersonalContext;
};

export function PersonalContextView({ context }: PersonalContextProps) {
  const hasActivity = context.continue_reading.length > 0 || context.recently_opened.length > 0;

  if (!hasActivity) {
    return <PersonalContextEmptyState />;
  }

  return (
    <div className="stack">
      <section className="panel panel-content stack">
        <span className="kicker">personal library</span>
        <h2 className="detail-title">Продолжить чтение</h2>
        <p className="muted">
          Здесь появляются материалы, которые уже были открыты или добавлены в вашу личную библиотеку.
        </p>
        <div className="grid cards">
          {context.continue_reading.map((entry) => (
            <article key={entry.content_item_id} className="panel panel-content stack">
              <strong>{entry.content_item_title ?? entry.content_item_id}</strong>
              <span className="muted">Прогресс {Math.round(entry.progress_percent)}%</span>
              <span className="muted">Последний вход: {formatDateTime(entry.last_opened_at)}</span>
              <div>
                <Button asChild variant="secondary">
                  <Link href={`/items/${entry.content_item_id}/read`}>Открыть reader</Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="panel panel-content stack">
        <span className="kicker">history</span>
        <h2 className="detail-title">Недавняя активность</h2>
        <div>
          <Button asChild variant="secondary">
            <Link href="/me/search">Открыть личный полнотекстовый поиск</Link>
          </Button>
        </div>
        <div className="grid cards">
          {context.recently_opened.map((entry) => (
            <article key={`${entry.content_item_id}-${entry.last_opened_at}`} className="panel panel-content stack">
              <strong>{entry.content_item_title ?? entry.content_item_id}</strong>
              <span className="muted">Открытий: {entry.open_count}</span>
              <span className="muted">Последний вход: {formatDateTime(entry.last_opened_at)}</span>
              <div className="meta-list">
                <span>progress {Math.round(entry.progress_percent)}%</span>
                {entry.completed_at ? <span>завершено</span> : null}
                <span>scope user-library</span>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
