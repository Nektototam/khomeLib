'use client';

import { useCallback, useState, useTransition } from 'react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError } from '@/lib/api/client';
import { deleteNote } from '@/lib/api/notes';
import { removeFromSelection } from '@/lib/api/selections';
import { buildContentItemHref } from '@/lib/formatters/catalog-navigation';
import type { NoteDto } from '@/lib/types/notes';
import type { SelectionItemDto } from '@/lib/types/selections';

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function describeError(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Не удалось удалить запись. Попробуйте позже.';
}

const NOTE_KIND_LABEL: Record<NoteDto['kind'], string> = {
  note: 'Заметка',
  highlight: 'Выделение',
};

type SavedLibraryProps = {
  initialSelection: SelectionItemDto[];
  initialNotes: NoteDto[];
};

export function SavedLibrary({ initialSelection, initialNotes }: Readonly<SavedLibraryProps>) {
  const [selection, setSelection] = useState<SelectionItemDto[]>(initialSelection);
  const [notes, setNotes] = useState<NoteDto[]>(initialNotes);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleRemoveSelection = useCallback(
    (id: string) => {
      setErrorMessage(null);
      setPendingId(id);
      startTransition(async () => {
        try {
          await removeFromSelection(id);
          setSelection((current) => current.filter((entry) => entry.id !== id));
        } catch (error) {
          setErrorMessage(describeError(error));
        } finally {
          setPendingId(null);
        }
      });
    },
    [startTransition],
  );

  const handleRemoveNote = useCallback(
    (id: string) => {
      setErrorMessage(null);
      setPendingId(id);
      startTransition(async () => {
        try {
          await deleteNote(id);
          setNotes((current) => current.filter((entry) => entry.id !== id));
        } catch (error) {
          setErrorMessage(describeError(error));
        } finally {
          setPendingId(null);
        }
      });
    },
    [startTransition],
  );

  const hasSaved = selection.length > 0 || notes.length > 0;

  if (!hasSaved) {
    return (
      <Card asChild className="stack p-6">
        <section>
          <span className="kicker">сохранённое</span>
          <h2 className="detail-title">Сохранённое пока пусто</h2>
          <p className="muted">
            В диалоге Аристотель может предложить добавить книгу в подборку или сохранить выделенную
            мысль — всё это появится здесь.
          </p>
        </section>
      </Card>
    );
  }

  return (
    <div className="stack">
      {errorMessage ? (
        <p className="muted" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {selection.length > 0 ? (
        <Card asChild className="stack p-6">
          <section>
            <span className="kicker">сохранённое</span>
            <h2 className="detail-title">Моя подборка</h2>
            <p className="muted">
              Книги, которые вы отложили из диалога. Один список без смешения с другими читателями.
            </p>
            <div className="grid cards">
              {selection.map((entry) => (
                <Card asChild key={entry.id} className="stack p-6">
                  <article>
                    <strong>{entry.title ?? entry.content_item_id}</strong>
                    {entry.note ? <span className="muted">{entry.note}</span> : null}
                    <span className="muted">Сохранено: {formatDateTime(entry.created_at)}</span>
                    <div className="admin-actions-group">
                      <Button asChild variant="secondary">
                        <Link href={buildContentItemHref(entry.content_item_id)}>Открыть</Link>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={isPending && pendingId === entry.id}
                        onClick={() => handleRemoveSelection(entry.id)}
                      >
                        {isPending && pendingId === entry.id ? 'Удаляю…' : 'Убрать'}
                      </Button>
                    </div>
                  </article>
                </Card>
              ))}
            </div>
          </section>
        </Card>
      ) : null}

      {notes.length > 0 ? (
        <Card asChild className="stack p-6">
          <section>
            <span className="kicker">сохранённое</span>
            <h2 className="detail-title">Заметки и выделения</h2>
            <p className="muted">Личные мысли и цитаты, сохранённые во время чтения и диалога.</p>
            <div className="grid cards">
              {notes.map((entry) => (
                <Card asChild key={entry.id} className="stack p-6">
                  <article>
                    <span className="meta-list">
                      <span>{NOTE_KIND_LABEL[entry.kind]}</span>
                      <span>{formatDateTime(entry.created_at)}</span>
                    </span>
                    <p>{entry.body}</p>
                    <div className="admin-actions-group">
                      <Button asChild variant="secondary">
                        <Link href={buildContentItemHref(entry.content_item_id)}>
                          Открыть книгу
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={isPending && pendingId === entry.id}
                        onClick={() => handleRemoveNote(entry.id)}
                      >
                        {isPending && pendingId === entry.id ? 'Удаляю…' : 'Удалить'}
                      </Button>
                    </div>
                  </article>
                </Card>
              ))}
            </div>
          </section>
        </Card>
      ) : null}
    </div>
  );
}
