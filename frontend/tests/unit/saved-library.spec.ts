import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { deleteNote } = vi.hoisted(() => ({ deleteNote: vi.fn() }));
const { removeFromSelection } = vi.hoisted(() => ({ removeFromSelection: vi.fn() }));

vi.mock('@/lib/api/notes', () => ({ deleteNote }));
vi.mock('@/lib/api/selections', () => ({ removeFromSelection }));

import { SavedLibrary } from '@/components/app/saved-library';
import type { NoteDto } from '@/lib/types/notes';
import type { SelectionItemDto } from '@/lib/types/selections';

function makeSelection(overrides: Partial<SelectionItemDto> = {}): SelectionItemDto {
  return {
    id: 'sel-1',
    content_item_id: 'book-1',
    title: 'Так говорил Заратустра',
    note: 'тематически близко',
    source: 'chat',
    created_at: '2026-06-01T10:00:00Z',
    updated_at: '2026-06-01T10:00:00Z',
    ...overrides,
  };
}

function makeNote(overrides: Partial<NoteDto> = {}): NoteDto {
  return {
    id: 'note-1',
    content_item_id: 'book-2',
    kind: 'note',
    body: 'Важная мысль о вечном возвращении',
    locator: null,
    source: 'reader',
    created_at: '2026-06-02T12:00:00Z',
    updated_at: '2026-06-02T12:00:00Z',
    ...overrides,
  };
}

describe('saved library', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows an empty state when nothing is saved', () => {
    render(createElement(SavedLibrary, { initialSelection: [], initialNotes: [] }));

    expect(screen.getByText('Сохранённое пока пусто')).toBeInTheDocument();
  });

  it('renders saved selection and notes with their content', () => {
    render(
      createElement(SavedLibrary, {
        initialSelection: [makeSelection()],
        initialNotes: [makeNote()],
      }),
    );

    expect(screen.getByText('Так говорил Заратустра')).toBeInTheDocument();
    expect(screen.getByText('тематически близко')).toBeInTheDocument();
    expect(screen.getByText('Важная мысль о вечном возвращении')).toBeInTheDocument();
    expect(screen.getByText('Заметка')).toBeInTheDocument();
  });

  it('removes a selection item via the API and drops it from the list', async () => {
    removeFromSelection.mockResolvedValue(undefined);
    render(
      createElement(SavedLibrary, { initialSelection: [makeSelection()], initialNotes: [] }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Убрать' }));

    await waitFor(() => {
      expect(removeFromSelection).toHaveBeenCalledWith('sel-1');
    });
    await waitFor(() => {
      expect(screen.queryByText('Так говорил Заратустра')).not.toBeInTheDocument();
    });
  });

  it('removes a note via the API and drops it from the list', async () => {
    deleteNote.mockResolvedValue(undefined);
    render(createElement(SavedLibrary, { initialSelection: [], initialNotes: [makeNote()] }));

    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() => {
      expect(deleteNote).toHaveBeenCalledWith('note-1');
    });
    await waitFor(() => {
      expect(screen.queryByText('Важная мысль о вечном возвращении')).not.toBeInTheDocument();
    });
  });

  it('keeps the item and surfaces an error message when removal fails', async () => {
    removeFromSelection.mockRejectedValue(new Error('boom'));
    render(
      createElement(SavedLibrary, { initialSelection: [makeSelection()], initialNotes: [] }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Убрать' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByText('Так говорил Заратустра')).toBeInTheDocument();
  });
});
