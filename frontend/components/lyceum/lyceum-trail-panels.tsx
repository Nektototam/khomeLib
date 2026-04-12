'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { buildLoginHref } from '@/lib/api/client';
import {
  getLyceumTrail,
  saveLyceumTrailEntry,
  unsaveLyceumTrailEntry,
} from '@/lib/api/personalization';
import {
  buildLyceumTrailHref,
  formatLyceumTrailMode,
  LYCEUM_TRAIL_UPDATED_EVENT,
} from '@/lib/lyceum-trail';
import type { LyceumTrail, LyceumTrailEntry } from '@/lib/types/personalization';

import { Button } from '@/components/ui/button';

type LyceumTrailPanelsProps = {
  initialTrail: LyceumTrail | null;
  isAuthenticated: boolean;
};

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
  if (entry.place_label && entry.place_hint) {
    return `${entry.place_label} · ${entry.place_hint}`;
  }

  return entry.place_label ?? entry.place_hint ?? `scope: ${formatLyceumTrailMode(entry.mode)}`;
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
      <p className="card-summary">
        <strong>Вопрос:</strong> {truncateText(entry.question, 180)}
      </p>
      <p className="card-summary">
        <strong>Ответ:</strong> {truncateText(entry.answer, 260)}
      </p>
      {entry.fragment ? (
        <blockquote className="card-summary lyceum-quote">
          «{truncateText(entry.fragment, 180)}»
        </blockquote>
      ) : null}
      <div className="meta-list">
        <span>{formatTrailTimestamp(entry.created_at)}</span>
        <span>
          {entry.source_titles.length > 0
            ? `источников: ${entry.source_titles.length}`
            : 'без отдельных источников'}
        </span>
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
          <p className="card-summary section-summary-text">
            {entries.length > 0 ? description : emptyDescription}
          </p>
        </div>
      </div>

      <div className="grid cards">
        {entries.length > 0 ? (
          entries.map((entry) => (
            <TrailEntryCard
              key={entry.id}
              entry={entry}
              isSaved={savedIds.has(entry.id)}
              onRemove={isSavedColumn ? onRemove : undefined}
              onSave={isSavedColumn ? undefined : onSave}
            />
          ))
        ) : (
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

function applySavedEntry(snapshot: LyceumTrail, savedEntry: LyceumTrailEntry): LyceumTrail {
  const recent = snapshot.recent.some((entry) => entry.id === savedEntry.id)
    ? snapshot.recent.map((entry) => (entry.id === savedEntry.id ? savedEntry : entry))
    : snapshot.recent;
  const saved = [savedEntry, ...snapshot.saved.filter((entry) => entry.id !== savedEntry.id)];

  return { recent, saved };
}

function removeSavedEntry(snapshot: LyceumTrail, entryId: string): LyceumTrail {
  return {
    recent: snapshot.recent.map((entry) =>
      entry.id === entryId ? { ...entry, saved_at: null } : entry,
    ),
    saved: snapshot.saved.filter((entry) => entry.id !== entryId),
  };
}

export function LyceumTrailPanels({
  initialTrail,
  isAuthenticated,
}: Readonly<LyceumTrailPanelsProps>) {
  const [snapshot, setSnapshot] = useState<LyceumTrail>(initialTrail ?? { recent: [], saved: [] });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      return undefined;
    }

    function refreshSnapshot() {
      void getLyceumTrail()
        .then((trail) => {
          setSnapshot(trail);
          setErrorMessage(null);
        })
        .catch((error) => {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Не удалось обновить интеллектуальный след из персонального хранилища.',
          );
        });
    }

    if (initialTrail === null) {
      refreshSnapshot();
    }

    globalThis.window.addEventListener(LYCEUM_TRAIL_UPDATED_EVENT, refreshSnapshot);
    return () => {
      globalThis.window.removeEventListener(LYCEUM_TRAIL_UPDATED_EVENT, refreshSnapshot);
    };
  }, [initialTrail, isAuthenticated]);

  const savedIds = useMemo(
    () => new Set(snapshot.saved.map((entry) => entry.id)),
    [snapshot.saved],
  );

  async function handleSave(entry: LyceumTrailEntry) {
    const savedEntry = await saveLyceumTrailEntry(entry.id);
    setSnapshot((currentSnapshot) => applySavedEntry(currentSnapshot, savedEntry));
    setErrorMessage(null);
  }

  async function handleRemove(entryId: string) {
    await unsaveLyceumTrailEntry(entryId);
    setSnapshot((currentSnapshot) => removeSavedEntry(currentSnapshot, entryId));
    setErrorMessage(null);
  }

  if (!isAuthenticated) {
    return (
      <section className="panel panel-content stack" aria-label="Интеллектуальный след Ликея">
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">intellectual trail</span>
            <h2 className="detail-title">Интеллектуальный след живёт в личной БД-сессии</h2>
            <p className="card-summary section-summary-text">
              Для гостей Ликей всё ещё отвечает, но недавние разборы и сохранённые следы теперь
              хранятся не в браузере, а в вашем персональном пространстве.
            </p>
          </div>
        </div>

        <div className="hub-entry-actions">
          <Button asChild variant="secondary">
            <Link href={buildLoginHref('/lyceum')}>Войти и включить интеллектуальный след</Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel panel-content stack" aria-label="Интеллектуальный след Ликея">
      <div className="section-heading">
        <div className="stack compact-gap section-heading-copy">
          <span className="kicker">intellectual trail</span>
          <h2 className="detail-title">Недавние разборы и сохранённые следы</h2>
          <p className="card-summary section-summary-text">
            Ликей больше не обнуляется после одного ответа: последние объяснения остаются рядом, а
            важные вопросы можно сохранить как собственную линию чтения.
          </p>
        </div>
      </div>

      {errorMessage ? <p className="muted">{errorMessage}</p> : null}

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
