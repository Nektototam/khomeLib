import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/client';

const { requireAuthenticatedUser } = vi.hoisted(() => ({
  requireAuthenticatedUser: vi.fn(),
}));

const { getPersonalContext, getSavedSelection, getSavedNotes } = vi.hoisted(() => ({
  getPersonalContext: vi.fn(),
  getSavedSelection: vi.fn(),
  getSavedNotes: vi.fn(),
}));

const { saveReaderState, deletePersonalCopy, getReaderState } = vi.hoisted(() => ({
  saveReaderState: vi.fn(),
  deletePersonalCopy: vi.fn(),
  getReaderState: vi.fn(),
}));

const { listNotes, createNote, deleteNote } = vi.hoisted(() => ({
  listNotes: vi.fn(),
  createNote: vi.fn(),
  deleteNote: vi.fn(),
}));

vi.mock('@/lib/server/session', () => ({
  requireAuthenticatedUser,
}));

vi.mock('@/lib/server/personalization', () => ({
  getPersonalContext,
  getSavedSelection,
  getSavedNotes,
}));

vi.mock('@/lib/api/personalization', () => ({
  saveReaderState,
  deletePersonalCopy,
  getReaderState,
}));

vi.mock('@/lib/api/notes', () => ({
  listNotes,
  createNote,
  deleteNote,
}));

import MePage from '@/app/me/page';
import { ReaderView } from '@/components/reader/reader-view';

describe('personalization flow', () => {
  beforeEach(() => {
    getSavedSelection.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    getSavedNotes.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    listNotes.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    createNote.mockImplementation(async (payload) => ({
      id: 'note-1',
      content_item_id: payload.content_item_id,
      kind: payload.kind ?? 'note',
      body: payload.body,
      locator: payload.locator ?? null,
      source: payload.source ?? null,
      created_at: '2026-04-06T10:00:00Z',
      updated_at: '2026-04-06T10:00:00Z',
    }));
    deleteNote.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('renders the personal context page with continue-reading cards', async () => {
    requireAuthenticatedUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    getPersonalContext.mockResolvedValue({
      user: {
        id: 'user-1',
        username: 'reader',
        is_admin: false,
        is_active: true,
        last_login_at: null,
      },
      continue_reading: [
        {
          content_item_id: 'book-1',
          content_item_title: 'Roadside Picnic',
          progress_percent: 42,
          current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
          current_place_label: 'Глава 1',
          current_place_hint: 'Раздел 1',
          has_meaningful_progress: true,
          first_opened_at: null,
          last_opened_at: '2026-04-05T09:00:00Z',
          completed_at: null,
          open_count: 2,
          view_preferences: {},
        },
      ],
      recently_opened: [],
      admin_capabilities: null,
    });

    render(await MePage());

    expect(screen.getByRole('heading', { name: 'Здравствуйте, reader' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Продолжить чтение' })).toBeInTheDocument();
    expect(screen.getByText('Roadside Picnic')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Продолжить чтение' })).toHaveAttribute(
      'href',
      '/items/book-1/read#fb2-section-1',
    );
    expect(screen.getByText('Сейчас: Глава 1')).toBeInTheDocument();
  });

  it('renders continue-reading links with preserved catalog context when available', async () => {
    requireAuthenticatedUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    getPersonalContext.mockResolvedValue({
      user: {
        id: 'user-1',
        username: 'reader',
        is_admin: false,
        is_active: true,
        last_login_at: null,
      },
      continue_reading: [
        {
          content_item_id: 'book-1',
          content_item_title: 'Roadside Picnic',
          progress_percent: 42,
          current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
          current_place_label: 'Глава 1',
          current_place_hint: 'Раздел 1',
          has_meaningful_progress: true,
          first_opened_at: null,
          last_opened_at: '2026-04-05T09:00:00Z',
          completed_at: null,
          open_count: 2,
          view_preferences: {
            catalog_return_href: '/catalog?author=Arkady+%26+Boris+Strugatsky&selected=book-1',
          },
        },
      ],
      recently_opened: [],
      admin_capabilities: null,
    });

    render(await MePage());

    expect(screen.getByRole('link', { name: 'Продолжить чтение' })).toHaveAttribute(
      'href',
      '/items/book-1/read?catalog=%2Fcatalog%3Fauthor%3DArkady%2B%2526%2BBoris%2BStrugatsky%26selected%3Dbook-1#fb2-section-1',
    );
  });

  it('persists theme changes and bookmarks from ReaderView without overwriting initial empty state', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Not found'));
    saveReaderState.mockResolvedValue({
      content_item_id: 'book-txt',
      content_item_title: 'Plain Book',
      progress_percent: 0,
      current_locator: {},
      current_place_label: null,
      current_place_hint: null,
      has_meaningful_progress: false,
      first_opened_at: null,
      last_opened_at: '2026-12-21T10:00:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: {},
    });

    render(
      createElement(ReaderView, {
        basePath: '/items/book-txt/read?catalog=%2Fcatalog%3Fq%3Dpicnic',
        descriptor: {
          content_item_id: 'book-txt',
          title: 'Plain Book',
          reader_type: 'plain-text',
          reader_status: 'fallback',
          source_file_id: null,
          source_format: 'txt',
          has_text: true,
          content_text_id: 'text-1',
          content: {
            mime_type: 'text/plain',
            text: 'Первый абзац.\n\nВторой абзац.',
            char_count: 28,
            language: 'ru',
            extraction_method: 'txt',
          },
          chapters: [],
          personal_copy: null,
          status_message: null,
        },
      }),
    );

    await waitFor(() => {
      expect(screen.getByText('Первый абзац.')).toBeInTheDocument();
    });
    expect(saveReaderState).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Сепия' }));

    await waitFor(() => {
      expect(saveReaderState).toHaveBeenCalledWith(
        'book-txt',
        expect.objectContaining({
          view_preferences: expect.objectContaining({
            reader_preferences_v1: expect.objectContaining({ theme: 'sepia' }),
            catalog_return_href: '/catalog?q=picnic',
          }),
        }),
      );
    });
  });
});
