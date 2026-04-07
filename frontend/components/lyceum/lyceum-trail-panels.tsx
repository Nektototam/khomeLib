'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import {
  buildLyceumTrailHref,
  formatLyceumTrailMode,
  LYCEUM_TRAIL_UPDATED_EVENT,
  readLyceumTrailSnapshot,
  removeSavedLyceumTrailEntry,
  saveLyceumTrailEntry,
  type LyceumTrailEntry,
  type LyceumTrailSnapshot,
} from '@/lib/lyceum-trail';

import { Button } from '@/components/ui/button';

function formatTrailTimestamp(value: string): string {
  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function truncateText(value: string, limit: number): string {
  if (value.length <= limit) {
    return value;
  }

  return `${value.slice(0, limit).trimEnd()}…`;
}

function getEntrySubtitle(entry: LyceumTrailEntry): string {
  if (entry.placeLabel && entry.placeHint) {
    return `${entry.placeLabel} · ${entry.placeHint}`;
  }

  return entry.placeLabel ?? entry.placeHint ?? `scope: ${formatLyceumTrailMode(entry.mode)}`;
}

function TrailEntryCard({
  entry,
  isSaved,
  onRemove,
  onSave,
}: Readonly<{
  entry: LyceumTrailEntry;
  isSaved: boolean;
  onRemove?: (entryId: string) => void;
  onSave?: (entry: LyceumTrailEntry) => void;
}>) {
  return (
    <article className="panel hub-entry-card stack">
      <span className="kicker">{formatLyceumTrailMode(entry.mode)}</span>
      <h3 className="hub-entry-title">{entry.title ?? 'Ликей'}</h3>
      <p className="muted">{getEntrySubtitle(entry)}</p>
      <p className="card-summary"><strong>Вопрос:</strong> {truncateText(entry.question, 180)}</p>
      <p className="card-summary"><strong>Ответ:</strong> {truncateText(entry.answer, 260)}</p>
      {entry.fragment ? (
        <blockquote className="card-summary lyceum-quote">«{truncateText(entry.fragment, 180)}»</blockquote>
      ) : null}
      <div className="meta-list">
        <span>{formatTrailTimestamp(entry.createdAt)}</span>
        <span>{entry.sourceTitles.length > 0 ? `источников: ${entry.sourceTitles.length}` : 'без отдельных источников'}</span>
        {isSaved ? <span>сохранено</span> : <span>recent</span>}
      </div>
      <div className="hub-entry-actions">
        <Button asChild variant="secondary">
          <Link href={buildLyceumTrailHref(entry)}>Вернуться к контексту</Link>
        </Button>
        {!isSaved && onSave ? (
          <Button type="button" variant="secondary" onClick={() => onSave(entry)}>
            Сохранить в след
          </Button>
        ) : null}
        {isSaved && onRemove ? (
          <Button type="button" variant="secondary" onClick={() => onRemove(entry.id)}>
            Удалить след
          </Button>
        ) : null}
      </div>
    </article>
  );
}

function TrailColumn({
  description,
  emptyDescription,
  entries,
  isSavedColumn,
  onRemove,
  onSave,
  savedIds,
  title,
}: Readonly<{
  description: string;
  emptyDescription: string;
  entries: LyceumTrailEntry[];
  isSavedColumn: boolean;
  onRemove: (entryId: string) => void;
  onSave: (entry: LyceumTrailEntry) => void;
  savedIds: Set<string>;
  title: string;
}>) {
  return (
    <div className="stack compact-gap">
      <div className="section-heading">
        <div className="stack compact-gap section-heading-copy">
          <h3 className="detail-title">{title}</h3>
          <p className="card-summary section-summary-text">{entries.length > 0 ? description : emptyDescription}</p>
        </div>
      </div>

      <div className="grid cards">
        {entries.length > 0 ? entries.map((entry) => (
          <TrailEntryCard
            key={entry.id}
            entry={entry}
            isSaved={savedIds.has(entry.id)}
            onRemove={isSavedColumn ? onRemove : undefined}
            onSave={isSavedColumn ? undefined : onSave}
          />
        )) : (
          <article className="panel hub-entry-card stack">
            <span className="kicker">пока пусто</span>
            <h4 className="hub-entry-title">След появится после первого разговора</h4>
            <p className="card-summary">{emptyDescription}</p>
          </article>
        )}
      </div>
    </div>
  );
}

export function LyceumTrailPanels() {
  const [snapshot, setSnapshot] = useState<LyceumTrailSnapshot>(() => readLyceumTrailSnapshot());

  useEffect(() => {
    function refreshSnapshot() {
      setSnapshot(readLyceumTrailSnapshot());
    }

    refreshSnapshot();
    globalThis.window.addEventListener(LYCEUM_TRAIL_UPDATED_EVENT, refreshSnapshot);
    return () => {
      globalThis.window.removeEventListener(LYCEUM_TRAIL_UPDATED_EVENT, refreshSnapshot);
    };
  }, []);

  const savedIds = useMemo(() => new Set(snapshot.saved.map((entry) => entry.id)), [snapshot.saved]);

  function handleSave(entry: LyceumTrailEntry) {
    const nextSnapshot = saveLyceumTrailEntry(entry);
    setSnapshot(nextSnapshot);
  }

  function handleRemove(entryId: string) {
    const nextSnapshot = removeSavedLyceumTrailEntry(entryId);
    setSnapshot(nextSnapshot);
  }

  return (
    <section className="panel panel-content stack" aria-label="Интеллектуальный след Ликея">
      <div className="section-heading">
        <div className="stack compact-gap section-heading-copy">
          <span className="kicker">intellectual trail</span>
          <h2 className="detail-title">Недавние разборы и сохранённые следы</h2>
          <p className="card-summary section-summary-text">
            Ликей больше не обнуляется после одного ответа: последние объяснения остаются рядом,
            а важные вопросы можно сохранить как собственную линию чтения.
          </p>
        </div>
      </div>

      <div className="stack">
        <TrailColumn
          title="Недавние разборы"
          description="Автоматически сохраняем последние book- и passage-разговоры, чтобы к ним можно было вернуться без охоты за потерянной мыслью."
          emptyDescription="После первого ответа Ликея здесь появятся последние объяснения, вопросы и контекст книги или фрагмента."
          entries={snapshot.recent}
          isSavedColumn={false}
          onRemove={handleRemove}
          onSave={handleSave}
          savedIds={savedIds}
        />

        <TrailColumn
          title="Сохранённые следы"
          description="Это ваш устойчивый study-layer: те разговоры, которые хочется не просто перечитать, а удержать как опорные артефакты."
          emptyDescription="Сохраняйте особенно удачные объяснения в след, чтобы собрать собственную интеллектуальную линию поверх чтения."
          entries={snapshot.saved}
          isSavedColumn={true}
          onRemove={handleRemove}
          onSave={handleSave}
          savedIds={savedIds}
        />
      </div>
    </section>
  );
}