'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { NoteDto } from '@/lib/types/notes';
import type { ReaderDescriptor, ReaderSavedPlace } from '@/lib/types/reader';

import {
  buildNoteHref,
  READER_HIGHLIGHT_SAVED_FEEDBACK,
  READER_NOTE_SAVED_FEEDBACK,
} from './reader-notes';
import { buildSavedPlaceHref, getChapterHint } from './reader-state';
import type {
  ReaderViewContentState,
  ReaderViewNavigationState,
  ReaderViewPersonalCopyState,
  ReaderViewSelectionState,
} from './reader-view-result';

export type ReaderChapterNavigationProps = Readonly<{
  chapters: ReaderDescriptor['chapters'];
  currentPlace: ReaderViewContentState['currentPlace'];
  descriptor: ReaderDescriptor;
  onNavigateToTarget?: ReaderViewNavigationState['navigateToTarget'];
  onSelect: ReaderViewNavigationState['setActiveSection'];
}>;

export type ReaderSavedPlacesCardProps = Readonly<{
  basePath: string;
  currentPlace: ReaderViewContentState['currentPlace'];
  currentSavedPlaceId: ReaderViewSelectionState['currentSavedPlaceId'];
  feedback: ReaderViewSelectionState['feedback'];
  isSavingPlace: ReaderViewSelectionState['isSavingPlace'];
  readerStateHydrated: ReaderViewContentState['readerStateHydrated'];
  savedPlaces: ReaderViewSelectionState['savedPlaces'];
  notes: ReaderViewSelectionState['notes'];
  onCaptureSelection: ReaderViewSelectionState['captureSelectionSnapshot'];
  onClearSavedPlaces: ReaderViewSelectionState['onClearSavedPlaces'];
  onDeleteNote: ReaderViewSelectionState['onDeleteNote'];
  onNavigateToTarget?: ReaderViewNavigationState['navigateToTarget'];
  onSaveMarkedPlace: ReaderViewSelectionState['onSaveCurrentPlace'];
}>;

export type ReaderPersonalCopyCardProps = Readonly<{
  deleteError: ReaderViewPersonalCopyState['deleteError'];
  isDeleting: ReaderViewPersonalCopyState['isDeleting'];
  personalCopy: ReaderViewPersonalCopyState['personalCopy'];
  onDeleteCopy: ReaderViewPersonalCopyState['onDeleteCopy'];
}>;

export type ReaderLyceumCardProps = Readonly<{
  bookHref: ReaderViewSelectionState['lyceumBookHref'];
  helperMessage: ReaderViewSelectionState['lyceumMessage'];
  isSubmitting: ReaderViewSelectionState['isSavingPlace'];
  onExplainSelection: ReaderViewSelectionState['onExplainSelection'];
}>;

export function ReaderChapterNavigation({
  chapters,
  currentPlace,
  descriptor,
  onNavigateToTarget,
  onSelect,
}: Readonly<ReaderChapterNavigationProps>) {
  if (chapters.length === 0) {
    return null;
  }

  return (
    <Card asChild className="stack reader-sidebar-card p-6">
      <section>
        <span className="kicker">навигация</span>
        <h2 className="card-title">Разделы</h2>
        <div className="reader-sidebar-list scrollable" aria-label="Навигация по разделам">
          {chapters.map((chapter) => {
            const isCurrent = currentPlace?.anchorId === chapter.id;

            return (
              <a
                key={chapter.id}
                href={`#${chapter.id}`}
                className={`reader-sidebar-link${isCurrent ? ' current' : ''}`}
                onClick={(event) => {
                  const nextPlace = {
                    label: chapter.title,
                    hint: getChapterHint(descriptor, chapter.id),
                    anchorId: chapter.id,
                  };
                  if (onNavigateToTarget) {
                    event.preventDefault();
                    onNavigateToTarget({
                      anchorId: chapter.id,
                      place: nextPlace,
                    });
                    return;
                  }
                  onSelect(nextPlace);
                }}
              >
                <strong>{chapter.title}</strong>{' '}
                <span className="muted">
                  {getChapterHint(descriptor, chapter.id) ?? 'Открыть это место в тексте'}
                </span>
              </a>
            );
          })}
        </div>
      </section>
    </Card>
  );
}

function ReaderSavedPlacesList({
  basePath,
  currentSavedPlaceId,
  emptyHint = 'Выделите фрагмент или сохраните текущее место, чтобы потом быстро к нему вернуться.',
  emptyTitle = 'Пока без отметок',
  onNavigateToTarget,
  savedPlaces,
  scrollable = true,
}: Readonly<{
  basePath: string;
  currentSavedPlaceId: string | null;
  emptyHint?: string;
  emptyTitle?: string;
  onNavigateToTarget?: ReaderViewNavigationState['navigateToTarget'];
  savedPlaces: ReaderSavedPlace[];
  scrollable?: boolean;
}>) {
  if (savedPlaces.length > 0) {
    return (
      <div className={`reader-sidebar-list${scrollable ? ' scrollable' : ''}`}>
        {savedPlaces.map((place) => {
          const href = buildSavedPlaceHref(basePath, place);
          const isCurrent = currentSavedPlaceId === place.id;

          return (
            <a
              key={place.id}
              href={href}
              className={`reader-sidebar-link${isCurrent ? ' current' : ''}`}
              onClick={(event) => {
                if (!onNavigateToTarget) {
                  return;
                }

                event.preventDefault();
                onNavigateToTarget({
                  anchorId: place.anchorId,
                  paragraphIndex: place.paragraphIndex ?? null,
                  charOffset: place.charOffset ?? place.chunkOffset ?? null,
                });
              }}
            >
              <strong>{place.label}</strong>{' '}
              {place.hint ? (
                <span className="muted">{place.hint}</span>
              ) : (
                <span className="muted">Быстрый возврат к сохранённому месту</span>
              )}
            </a>
          );
        })}
      </div>
    );
  }

  return (
    <div className="reader-sidebar-link static">
      <strong>{emptyTitle}</strong>
      <span className="muted">{emptyHint}</span>
    </div>
  );
}

function ReaderNotesList({
  basePath,
  notes,
  onDeleteNote,
  onNavigateToTarget,
}: Readonly<{
  basePath: string;
  notes: NoteDto[];
  onDeleteNote: (noteId: string) => void;
  onNavigateToTarget?: ReaderViewNavigationState['navigateToTarget'];
}>) {
  if (notes.length === 0) {
    return (
      <div className="reader-sidebar-link static">
        <strong>Пока нет заметок</strong>
        <span className="muted">
          Выделите фрагмент в тексте и нажмите «Выделить» или «Заметка».
        </span>
      </div>
    );
  }

  return (
    <div className="reader-sidebar-list scrollable">
      {notes.map((note) => (
        <div key={note.id} className="reader-sidebar-link reader-note-row">
          <a
            href={buildNoteHref(basePath, note)}
            onClick={(event) => {
              if (!onNavigateToTarget) {
                return;
              }

              const locator = note.locator;
              const anchorId =
                typeof locator?.anchor_id === 'string' && locator.anchor_id.trim()
                  ? locator.anchor_id.trim()
                  : null;
              const paragraphIndex =
                typeof locator?.paragraph_index === 'number' &&
                Number.isFinite(locator.paragraph_index)
                  ? Math.trunc(locator.paragraph_index)
                  : null;
              const charOffset =
                typeof locator?.char_offset === 'number' && Number.isFinite(locator.char_offset)
                  ? Math.trunc(locator.char_offset)
                  : null;

              if (anchorId || paragraphIndex !== null || charOffset !== null) {
                event.preventDefault();
                onNavigateToTarget({
                  anchorId,
                  paragraphIndex,
                  charOffset,
                });
              }
            }}
          >
            <strong>{note.kind === 'highlight' ? 'Выделение' : 'Заметка'}</strong>{' '}
            <span className="muted">{note.body}</span>
          </a>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="sm" aria-label="Действия с заметкой">
                ···
              </Button>
            </PopoverTrigger>
            <PopoverContent>
              <Button type="button" variant="ghost" size="sm" onClick={() => onDeleteNote(note.id)}>
                Удалить
              </Button>
            </PopoverContent>
          </Popover>
        </div>
      ))}
    </div>
  );
}

function ReaderPlacesAndNotes({
  basePath,
  currentPlace,
  currentSavedPlaceId,
  emptyHint,
  feedback,
  isSavingPlace,
  notes,
  readerStateHydrated,
  savedPlaces,
  onCaptureSelection,
  onClearSavedPlaces,
  onDeleteNote,
  onNavigateToTarget,
  onSaveMarkedPlace,
}: ReaderSavedPlacesCardProps & { emptyHint?: string }) {
  const hasSavedPlaces = savedPlaces.length > 0;
  const [tab, setTab] = useState('places');

  useEffect(() => {
    if (feedback === READER_HIGHLIGHT_SAVED_FEEDBACK || feedback === READER_NOTE_SAVED_FEEDBACK) {
      setTab('notes');
    }
  }, [feedback]);

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList aria-label="Пометки и заметки">
        <TabsTrigger value="places">Пометки</TabsTrigger>
        <TabsTrigger value="notes">Заметки</TabsTrigger>
      </TabsList>
      {feedback ? <p className="reader-selection-feedback">{feedback}</p> : null}
      <TabsContent value="places">
        <p className="muted">
          Точки возврата по книге: текущее место или выделенный фрагмент. Это не текстовые
          выделения для AI.
        </p>
        <div className="detail-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={isSavingPlace || currentPlace === null || !readerStateHydrated}
            onMouseDownCapture={onCaptureSelection}
            onPointerDownCapture={onCaptureSelection}
            onClick={onSaveMarkedPlace}
          >
            {isSavingPlace ? 'Сохраняем отметку…' : 'Отметить текущее место'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={isSavingPlace || !readerStateHydrated || !hasSavedPlaces}
            onClick={onClearSavedPlaces}
          >
            Очистить пометки
          </Button>
        </div>
        <ReaderSavedPlacesList
          basePath={basePath}
          currentSavedPlaceId={currentSavedPlaceId}
          emptyHint={emptyHint}
          onNavigateToTarget={onNavigateToTarget}
          savedPlaces={savedPlaces}
        />
      </TabsContent>
      <TabsContent value="notes">
        <p className="muted">Заметки и выделения хранятся в личном списке и доступны AI как контекст.</p>
        <ReaderNotesList
          basePath={basePath}
          notes={notes}
          onDeleteNote={onDeleteNote}
          onNavigateToTarget={onNavigateToTarget}
        />
      </TabsContent>
    </Tabs>
  );
}

export function ReaderSavedPlacesCard(props: Readonly<ReaderSavedPlacesCardProps>) {
  return (
    <Card asChild className="stack reader-sidebar-card p-6">
      <section>
        <span className="kicker">пометки</span>
        <h2 className="card-title">Пометки и заметки</h2>
        <ReaderPlacesAndNotes {...props} />
      </section>
    </Card>
  );
}

export function ReaderZenSavedPlacesCard(props: ReaderSavedPlacesCardProps) {
  return (
    <Card asChild className="stack reader-sidebar-card reader-zen-saved-places p-6">
      <section>
        <span className="kicker">пометки</span>
        <h2 className="card-title">Пометки и заметки</h2>
        <ReaderPlacesAndNotes
          {...props}
          emptyHint="Выделите фрагмент или отметьте текущее место, чтобы видеть эти точки возврата и в zen-режиме."
        />
      </section>
    </Card>
  );
}

export function ReaderPersonalCopyCard({
  deleteError,
  isDeleting,
  personalCopy,
  onDeleteCopy,
}: Readonly<ReaderPersonalCopyCardProps>) {
  if (!personalCopy) {
    return null;
  }

  return (
    <Card className="stack reader-sidebar-card reader-copy-card p-6">
      <span className="kicker">личная копия</span>
      <h2 className="card-title">Личная копия</h2>
      <p className="muted">
        Копия готова для чтения и полнотекстового поиска в вашей личной библиотеке.
      </p>
      <div className="section-heading-meta">
        <span>{personalCopy.char_count.toLocaleString('ru-RU')} знаков</span>
        <span>{personalCopy.storage_scope}</span>
      </div>
      <div className="detail-actions">
        <Button asChild variant="secondary">
          <Link href="/me/search">Искать по моей библиотеке</Link>
        </Button>
        {personalCopy.deletion_supported ? (
          <Button type="button" variant="secondary" onClick={onDeleteCopy} disabled={isDeleting}>
            {isDeleting ? 'Удаляем…' : 'Удалить личную копию'}
          </Button>
        ) : null}
      </div>
      {deleteError ? <p className="muted">{deleteError}</p> : null}
    </Card>
  );
}

export function ReaderLyceumCard({
  bookHref,
  helperMessage,
  isSubmitting,
  onExplainSelection,
}: Readonly<ReaderLyceumCardProps>) {
  return (
    <Card asChild className="stack reader-sidebar-card p-6">
      <section>
        <span className="kicker">Ликей</span>
        <h2 className="card-title">Разобрать книгу или фрагмент</h2>
        <p className="muted">
          Книга уходит в book mode, а выделенное место — в passage mode. Так разговор не теряет
          нужный масштаб.
        </p>
        <div className="detail-actions">
          <Button asChild variant="secondary">
            <Link href={bookHref}>Спросить о книге в Ликее</Link>
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={isSubmitting}
            onClick={onExplainSelection}
          >
            Объяснить выделение в Ликее
          </Button>
        </div>
        {helperMessage ? <p className="muted reader-selection-hint">{helperMessage}</p> : null}
      </section>
    </Card>
  );
}
