import Link from 'next/link';

import { Button } from '@/components/ui/button';
import {
  buildContentItemResumeHref,
  getCatalogReturnHrefFromViewPreferences,
} from '@/lib/formatters/catalog-navigation';
import type {
  PersonalContext,
  ReaderState,
} from '@/lib/types/personalization';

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

function buildResumeHref(entry: ReaderState): string {
  const anchorId =
    typeof entry.current_locator.anchor_id === 'string'
      ? entry.current_locator.anchor_id.trim() || null
      : null;
  const catalogReturnHref = getCatalogReturnHrefFromViewPreferences(entry.view_preferences);

  return buildContentItemResumeHref(
    entry.content_item_id,
    anchorId,
    catalogReturnHref,
  );
}

function getCurrentPlaceSummary(entry: ReaderState): string | null {
  return entry.current_place_hint ?? entry.current_place_label;
}

type PersonalContextProps = {
  context: PersonalContext;
};

export function PersonalContextView(
  { context }: Readonly<PersonalContextProps>,
) {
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
          Только то, к чему реально хочется вернуться: активная книга, последнее место и один понятный путь обратно в текст.
        </p>
        <div className="grid cards">
          {context.continue_reading.map((entry) => (
            <article key={entry.content_item_id} className="panel panel-content stack">
              <strong>{entry.content_item_title ?? entry.content_item_id}</strong>
              <span className="muted">Прогресс {Math.round(entry.progress_percent)}%</span>
              {entry.current_place_label ? (
                <span className="muted">Сейчас: {entry.current_place_label}</span>
              ) : null}
              {getCurrentPlaceSummary(entry) && getCurrentPlaceSummary(entry) !== entry.current_place_label ? (
                <span className="muted">{getCurrentPlaceSummary(entry)}</span>
              ) : null}
              <span className="muted">Последний вход: {formatDateTime(entry.last_opened_at)}</span>
              <div>
                <Button asChild variant="secondary">
                  <Link href={buildResumeHref(entry)}>Продолжить чтение</Link>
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
              {entry.current_place_label ? (
                <span className="muted">Место: {entry.current_place_label}</span>
              ) : null}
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
