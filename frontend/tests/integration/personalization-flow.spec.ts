import { act, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { requireAuthenticatedUser, getCurrentSessionUser } = vi.hoisted(() => ({
  requireAuthenticatedUser: vi.fn(),
  getCurrentSessionUser: vi.fn(),
}));

const { getPersonalContext } = vi.hoisted(() => ({
  getPersonalContext: vi.fn(),
}));

const { getCurrentUser, getReaderState, saveReaderState } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getReaderState: vi.fn(),
  saveReaderState: vi.fn(),
}));

vi.mock('@/lib/server/session', () => ({
  requireAuthenticatedUser,
  getCurrentSessionUser,
}));

vi.mock('@/lib/server/personalization', () => ({
  getPersonalContext,
}));

vi.mock('@/lib/api/auth', () => ({
  getCurrentUser,
}));

vi.mock('@/lib/api/personalization', () => ({
  getReaderState,
  saveReaderState,
}));

import MePage from '@/app/me/page';
import { ReaderView } from '@/components/reader/reader-view';

describe('personalization flow', () => {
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
          current_locator: { chunk_offset: 20, chunk_limit: 20 },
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
    expect(screen.getByRole('link', { name: 'Открыть reader' })).toHaveAttribute('href', '/items/book-1/read');
  });

  it('syncs reader position to the personalization API for authenticated users', async () => {
    getCurrentUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: {},
      first_opened_at: null,
      last_opened_at: null,
      completed_at: null,
      open_count: 0,
      view_preferences: {},
    });
    saveReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 50,
      current_locator: { chunk_offset: 20, chunk_limit: 20 },
      first_opened_at: null,
      last_opened_at: null,
      completed_at: null,
      open_count: 1,
      view_preferences: {},
    });

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'fb2-html',
            reader_status: 'ready',
            source_file_id: 'file-1',
            source_format: 'fb2',
            has_text: true,
            content_text_id: 'text-1',
            content: null,
            chunks: [
              {
                chunk_index: 20,
                section_label: 'Chapter 2',
                chunk_text: 'Red stepped back into the zone.',
                char_start: 0,
                char_end: 32,
              },
            ],
            total_chunks: 40,
            chunk_offset: 20,
            chunk_limit: 20,
            locator_seeds: [],
            chapters: [],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
          hasExplicitChunkOffset: true,
        }),
      );
      await Promise.resolve();
    });

    expect(saveReaderState).toHaveBeenCalledWith(
      'book-1',
      expect.objectContaining({
        current_locator: expect.objectContaining({
          chunk_offset: 20,
          chunk_limit: 20,
        }),
      }),
    );
  });

  it('records an opened book in personal context even on the first reader page', async () => {
    getCurrentUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: {},
      first_opened_at: null,
      last_opened_at: null,
      completed_at: null,
      open_count: 0,
      view_preferences: {},
    });
    saveReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 50,
      current_locator: { chunk_offset: 0, chunk_limit: 20 },
      first_opened_at: null,
      last_opened_at: null,
      completed_at: null,
      open_count: 1,
      view_preferences: {},
    });

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'fb2-html',
            reader_status: 'ready',
            source_file_id: 'file-1',
            source_format: 'fb2',
            has_text: true,
            content_text_id: 'text-1',
            content: null,
            chunks: [
              {
                chunk_index: 0,
                section_label: 'Chapter 1',
                chunk_text: 'The road to the zone was quiet.',
                char_start: 0,
                char_end: 31,
              },
            ],
            total_chunks: 40,
            chunk_offset: 0,
            chunk_limit: 20,
            locator_seeds: [],
            chapters: [],
            personal_copy: {
              storage_scope: 'user-library',
              char_count: 75,
              prepared_segment_count: 40,
              stored_at: '2026-04-05T09:00:00Z',
              last_accessed_at: '2026-04-05T09:05:00Z',
              deletion_supported: true,
            },
            status_message: null,
          },
          basePath: '/items/book-1/read',
          hasExplicitChunkOffset: false,
        }),
      );
      await Promise.resolve();
    });

    expect(saveReaderState).toHaveBeenCalledWith(
      'book-1',
      expect.objectContaining({
        current_locator: expect.objectContaining({
          chunk_offset: 0,
          chunk_limit: 20,
        }),
      }),
    );
  });

  it('shows document structure, saved places, and the last reading place in reader navigation', async () => {
    const richHtml = [
      '<section id="fb2-section-1" class="fb2-section fb2-depth-1"><h2 class="fb2-title">Chapter 1</h2><p>The road to the zone was quiet.</p></section>',
      '<section id="fb2-section-2" class="fb2-section fb2-depth-1"><h2 class="fb2-title">Chapter 2</h2><p>Red returned to the bar and whispered to himself.</p></section>',
    ].join('');

    getCurrentUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 24,
      current_locator: {
        anchor_id: 'fb2-section-2',
        navigation_label: 'Chapter 2',
        navigation_hint: 'Последнее открытое место в книге',
      },
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:10:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {
        saved_places: [
          {
            id: 'anchor:fb2-section-1',
            label: 'Начало книги',
            hint: 'Глава 1',
            anchor_id: 'fb2-section-1',
            created_at: '2026-04-05T09:00:00Z',
          },
        ],
      },
    });
    saveReaderState.mockImplementation(async (_contentItemId: string, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: payload.current_locator,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:11:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: payload.view_preferences,
    }));

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'fb2-html',
            reader_status: 'ready',
            source_file_id: 'file-1',
            source_format: 'fb2',
            has_text: true,
            content_text_id: 'text-1',
            content: {
              mime_type: 'text/html',
              text: 'Chapter 1. Chapter 2.',
              html: richHtml,
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chunks: [],
            total_chunks: 0,
            chunk_offset: 0,
            chunk_limit: 20,
            locator_seeds: [],
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
                locator_seed_index: null,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 2,
                locator_seed_index: null,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
          hasExplicitChunkOffset: false,
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole('heading', { name: 'Структура документа' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Последнее место чтения' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Отмеченные места' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Вы остановились здесь' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Chapter 2 Подраздел · уровень 2/i })).toHaveAttribute('href', '#fb2-section-2');

    const chapterTwoParagraph = screen.getByText('Red returned to the bar and whispered to himself.');
    const chapterTwoTextNode = chapterTwoParagraph.firstChild;
    const originalGetSelection = window.getSelection;

    Object.defineProperty(window, 'getSelection', {
      configurable: true,
      value: () => ({
        rangeCount: 1,
        isCollapsed: false,
        toString: () => 'Red returned to the bar',
        getRangeAt: () => ({
          commonAncestorContainer: chapterTwoTextNode,
        }),
        anchorNode: chapterTwoTextNode,
        focusNode: chapterTwoTextNode,
      }),
    });

    const markPlaceButton = screen.getByRole('button', { name: 'Отметить текущее место' });

    await act(async () => {
      fireEvent.mouseDown(markPlaceButton);
      fireEvent.click(markPlaceButton);
      await Promise.resolve();
    });

    const saveAfterSelection = saveReaderState.mock.lastCall?.[1];

    expect(saveAfterSelection).toEqual(
      expect.objectContaining({
        view_preferences: expect.objectContaining({
          saved_places: expect.arrayContaining([
            expect.objectContaining({ label: 'Начало книги' }),
            expect.objectContaining({
              id: 'anchor:fb2-section-2',
              label: 'Red returned to the bar',
              anchor_id: 'fb2-section-2',
            }),
          ]),
        }),
      }),
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Переименовать отметку «Начало книги»/i }));
      await Promise.resolve();
    });

    fireEvent.change(screen.getByRole('textbox', { name: /Название отметки «Начало книги»/i }), {
      target: { value: 'Вступление' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
      await Promise.resolve();
    });

    const saveAfterRename = saveReaderState.mock.lastCall?.[1];

    expect(saveAfterRename).toEqual(
      expect.objectContaining({
        view_preferences: expect.objectContaining({
          saved_places: expect.arrayContaining([
            expect.objectContaining({
              id: 'anchor:fb2-section-1',
              label: 'Вступление',
            }),
            expect.objectContaining({
              id: 'anchor:fb2-section-2',
              label: 'Red returned to the bar',
            }),
          ]),
        }),
      }),
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Удалить отметку «Вступление»/i }));
      await Promise.resolve();
    });

    const saveAfterDelete = saveReaderState.mock.lastCall?.[1];

    expect(saveAfterDelete?.view_preferences.saved_places).toHaveLength(1);
    expect(saveAfterDelete?.view_preferences.saved_places).toEqual([
      expect.objectContaining({
        id: 'anchor:fb2-section-2',
        label: 'Red returned to the bar',
      }),
    ]);

    Object.defineProperty(window, 'getSelection', {
      configurable: true,
      value: originalGetSelection,
    });
  });
});
