import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/client';

const { getContentItemReaderForSession } = vi.hoisted(() => ({
  getContentItemReaderForSession: vi.fn(),
}));
const { requireAuthenticatedUser } = vi.hoisted(() => ({
  requireAuthenticatedUser: vi.fn(),
}));
const { getLatestReaderPreferenceSeed } = vi.hoisted(() => ({
  getLatestReaderPreferenceSeed: vi.fn(),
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
const { mockFoliatePrev, mockFoliateNext } = vi.hoisted(() => ({
  mockFoliatePrev: vi.fn(),
  mockFoliateNext: vi.fn(),
}));

vi.mock('@/lib/server/reader', () => ({
  getContentItemReaderForSession,
}));
vi.mock('@/lib/server/session', () => ({
  requireAuthenticatedUser,
}));
vi.mock('@/lib/server/personalization', () => ({
  getLatestReaderPreferenceSeed,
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

// Lightweight stub for FoliateReaderCanvas in jsdom (real Web Component + iframe runs in browser)
vi.mock('@/components/reader/foliate-reader-canvas', async () => {
  const React = await import('react');
  return {
    FoliateReaderCanvas: React.forwardRef(function MockFoliateReaderCanvas(
      props: {
        sourceFileId: string;
        flowMode: string;
        initialTarget?: string | { fraction: number } | null;
        onReady: (toc: Array<{ label: string; href: string }>, fractions: number[]) => void;
        onRelocate: (payload: {
          cfi: string;
          fraction: number;
          progressPercent: number;
          tocLabel: string;
          tocHref: string;
          pageLabel: null;
          locationCurrent: number;
          locationTotal: number;
        }) => void;
        onSelectionChange: (sel: {
          text: string;
          label: string;
          cfi: string;
          placeLabel: string;
        }) => void;
      },
      ref: React.ForwardedRef<unknown>,
    ) {
      React.useImperativeHandle(ref, () => ({
        prev: mockFoliatePrev,
        next: mockFoliateNext,
        goTo: vi.fn(),
        goToFraction: vi.fn(),
        deselect: vi.fn(),
        search: vi.fn().mockResolvedValue([]),
        clearSearch: vi.fn(),
      }));

      React.useEffect(() => {
        props.onReady([{ label: 'Глава 1', href: 'ch1.xhtml' }], [0, 0.5]);
        props.onRelocate({
          cfi: 'epubcfi(/6/2!/4/2)',
          fraction: 0.25,
          progressPercent: 25,
          tocLabel: 'Глава 1',
          tocHref: 'ch1.xhtml',
          pageLabel: null,
          locationCurrent: 5,
          locationTotal: 20,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      return React.createElement(
        'div',
        {
          'data-testid': 'foliate-canvas',
          'data-flow': props.flowMode,
          'data-initial-target':
            typeof props.initialTarget === 'string'
              ? props.initialTarget
              : props.initialTarget
                ? JSON.stringify(props.initialTarget)
                : '',
        },
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              props.onSelectionChange({
                text: 'Счастье для всех, даром',
                label: 'Счастье для всех, даром',
                cfi: 'epubcfi(/6/2!/4/2/1:0,1:23)',
                placeLabel: 'Глава 1',
              }),
          },
          'Simulate selection',
        ),
      );
    }),
  };
});

import ContentItemReaderPage from '@/app/items/[id]/read/page';

describe('content item reader flow (foliate-js)', () => {
  beforeEach(() => {
    requireAuthenticatedUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    getLatestReaderPreferenceSeed.mockResolvedValue(null);
    getReaderState.mockRejectedValue(new ApiError(404, 'Not found'));
    saveReaderState.mockResolvedValue({
      content_item_id: 'item-1',
      content_item_title: 'Пикник на обочине',
      progress_percent: 25,
      current_locator: { cfi: 'epubcfi(/6/2!/4/2)' },
      current_place_label: 'Глава 1',
      current_place_hint: '25%',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-12-21T10:00:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: {},
    });
    listNotes.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    createNote.mockImplementation(async (payload) => ({
      id: 'note-1',
      content_item_id: payload.content_item_id,
      kind: payload.kind ?? 'note',
      body: payload.body,
      locator: payload.locator ?? null,
      source: payload.source ?? null,
      created_at: '2026-12-21T10:00:00Z',
      updated_at: '2026-12-21T10:00:00Z',
    }));
    deleteNote.mockResolvedValue(undefined);
    deletePersonalCopy.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('opens FB2 books in FoliateReaderCanvas with paginated flow by default and switches to scrolled', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Пикник на обочине',
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_file_id: 'file-fb2-1',
      source_format: 'fb2',
      has_text: true,
      content_text_id: 'text-1',
      content: null,
      chapters: [],
      personal_copy: null,
      status_message: null,
    });

    const element = await ContentItemReaderPage({ params: Promise.resolve({ id: 'item-1' }) });
    render(element);

    await waitFor(() => {
      expect(screen.getByTestId('foliate-canvas')).toHaveAttribute('data-flow', 'paginated');
      expect(screen.getByText('25% · 5/20')).toBeInTheDocument();
    });

    // Bottom scrubber removed in favor of right-side vertical page-turn buttons
    expect(screen.queryByRole('slider', { name: 'Позиция в книге' })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Листание страниц' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Предыдущая страница' }));
    fireEvent.click(screen.getByRole('button', { name: 'Следующая страница' }));
    expect(mockFoliatePrev).toHaveBeenCalledTimes(1);
    expect(mockFoliateNext).toHaveBeenCalledTimes(1);

    // Open settings drawer and switch to scrolled flow
    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Прокрутка' }));

    await waitFor(() => {
      expect(screen.getByTestId('foliate-canvas')).toHaveAttribute('data-flow', 'scrolled');
    });
    // Close modal settings sheet so background page controls are accessible again
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть панель' }));
    expect(screen.getByRole('button', { name: 'Предыдущая страница' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Следующая страница' })).toBeInTheDocument();
    expect(saveReaderState).toHaveBeenCalled();
  });

  it('saves a highlight from selection overlay and toggles zen mode', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Пикник на обочине',
      reader_type: 'epub-html',
      reader_status: 'ready',
      source_file_id: 'file-epub-1',
      source_format: 'epub',
      has_text: true,
      content_text_id: null,
      content: null,
      chapters: [],
      personal_copy: null,
      status_message: null,
    });

    const element = await ContentItemReaderPage({ params: Promise.resolve({ id: 'item-1' }) });
    render(element);

    await waitFor(() => {
      expect(screen.getByTestId('foliate-canvas')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Simulate selection' }));
    expect(screen.getByRole('dialog', { name: 'Действия для выделения' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Выделить' }));
    });

    expect(createNote).toHaveBeenCalledWith(
      expect.objectContaining({
        content_item_id: 'item-1',
        kind: 'highlight',
        body: 'Счастье для всех, даром',
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
    expect(screen.getByRole('button', { name: 'Выйти из дзен-режима' })).toBeInTheDocument();
  });

  it('falls back to plain-text canvas for txt books', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-txt',
      title: 'Заметки в TXT',
      reader_type: 'plain-text',
      reader_status: 'fallback',
      source_file_id: 'file-txt-1',
      source_format: 'txt',
      has_text: true,
      content_text_id: 'text-2',
      content: {
        mime_type: 'text/plain',
        text: 'Первый абзац текста.\n\nВторой абзац текста.',
        char_count: 42,
        language: 'ru',
        extraction_method: 'txt',
      },
      chapters: [],
      personal_copy: null,
      status_message: null,
    });

    const element = await ContentItemReaderPage({ params: Promise.resolve({ id: 'item-txt' }) });
    render(element);

    await waitFor(() => {
      expect(screen.getByText('Первый абзац текста.')).toBeInTheDocument();
    });
    expect(screen.getByText('Второй абзац текста.')).toBeInTheDocument();
  });

  it('shows unavailable card when neither foliate file nor text is present', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-pdf',
      title: 'Скан PDF',
      reader_type: 'pdf-placeholder',
      reader_status: 'unavailable',
      source_file_id: 'file-pdf-1',
      source_format: 'pdf',
      has_text: false,
      content_text_id: null,
      content: null,
      chapters: [],
      personal_copy: null,
      status_message: 'PDF пока не поддерживается.',
    });

    const element = await ContentItemReaderPage({ params: Promise.resolve({ id: 'item-pdf' }) });
    render(element);

    expect(screen.getByText('Материал пока недоступен')).toBeInTheDocument();
    expect(screen.getByText('PDF пока не поддерживается.')).toBeInTheDocument();
  });

  it('prefers URL ?cfi deep-link over persisted reader state', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
      content_item_title: 'Пикник на обочине',
      progress_percent: 40,
      current_locator: { cfi: 'epubcfi(/6/4!/4/2)' },
      current_place_label: 'Глава 2',
      current_place_hint: '40%',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-12-21T10:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Пикник на обочине',
      reader_type: 'epub-html',
      reader_status: 'ready',
      source_file_id: 'file-epub-1',
      source_format: 'epub',
      has_text: true,
      content_text_id: null,
      content: null,
      chapters: [],
      personal_copy: null,
      status_message: null,
    });

    const element = await ContentItemReaderPage({
      params: Promise.resolve({ id: 'item-1' }),
      searchParams: Promise.resolve({ cfi: 'epubcfi(/6/8!/4/2)' }),
    });
    render(element);

    await waitFor(() => {
      expect(screen.getByTestId('foliate-canvas')).toHaveAttribute(
        'data-initial-target',
        'epubcfi(/6/8!/4/2)',
      );
    });
  });
});
