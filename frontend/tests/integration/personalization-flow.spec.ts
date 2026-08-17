import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

function makeRect(top: number, bottom: number): DOMRect {
  return {
    x: 0,
    y: top,
    width: 720,
    height: bottom - top,
    top,
    right: 720,
    bottom,
    left: 0,
    toJSON: () => '',
  } as DOMRect;
}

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

  it('does not overwrite continuity on initial reader mount without a saved state', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));
    saveReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: null,
      current_place_hint: null,
      has_meaningful_progress: false,
      first_opened_at: null,
      last_opened_at: null,
      completed_at: null,
      open_count: 1,
      view_preferences: {},
    });
    deletePersonalCopy.mockResolvedValue(undefined);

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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    expect(getReaderState).toHaveBeenCalledWith('book-1');
    expect(saveReaderState).not.toHaveBeenCalled();
  });

  it('persists a meaningful chapter move without showing a redundant resume banner at the restored place', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    saveReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 50,
      current_locator: { anchor_id: 'fb2-section-2', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 2',
      current_place_hint: 'Раздел 2',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:10:00Z',
      completed_at: null,
      open_count: 3,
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
            content: {
              mime_type: 'text/html',
              text: 'Chapter 1. Chapter 2.',
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    expect(screen.queryByRole('heading', { name: 'Вы остановились здесь' })).not.toBeInTheDocument();
    expect(saveReaderState).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: /Chapter 2/i }));
      await Promise.resolve();
    });

    expect(saveReaderState).toHaveBeenCalledWith(
      'book-1',
      expect.objectContaining({
        current_locator: expect.objectContaining({
          anchor_id: 'fb2-section-2',
          navigation_label: 'Chapter 2',
        }),
      }),
    );
  });

  it('persists catalog return context during reader progress saves when basePath contains it', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    saveReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 50,
      current_locator: { anchor_id: 'fb2-section-2', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 2',
      current_place_hint: 'Раздел 2',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:10:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: {
        catalog_return_href: '/catalog?author=Roadside+Picnic&selected=book-1',
      },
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
            content: {
              mime_type: 'text/html',
              text: 'Chapter 1. Chapter 2.',
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath:
            '/items/book-1/read?catalog=%2Fcatalog%3Fauthor%3DRoadside%2BPicnic%26selected%3Dbook-1',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: /Chapter 2/i }));
      await Promise.resolve();
    });

    expect(saveReaderState).toHaveBeenCalledWith(
      'book-1',
      expect.objectContaining({
        view_preferences: expect.objectContaining({
          catalog_return_href: '/catalog?author=Roadside+Picnic&selected=book-1',
        }),
      }),
    );
  });

  it('switches reader into zen mode and back', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));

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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    expect(screen.getByRole('button', { name: 'Дзен-режим' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    expect(screen.getByRole('dialog', { name: 'Дзен-режим чтения' })).toBeInTheDocument();
    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });
    expect(within(zenDialog).getByText('← → · PgUp / PgDn')).toBeInTheDocument();
    expect(within(zenDialog).getByRole('button', { name: 'Вернуться к обычному режиму' })).toBeInTheDocument();
    expect(within(zenDialog).getByRole('button', { name: 'Показать настройки чтения' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Разделы' })).not.toBeInTheDocument();
    expect(within(zenDialog).getByRole('button', { name: 'Показать пометки' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Пометки и заметки' })).not.toBeInTheDocument();
    expect(within(zenDialog).queryByRole('heading', { name: 'Настройки чтения' })).not.toBeInTheDocument();
    expect(within(zenDialog).queryByRole('combobox', { name: 'Тема чтения' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Вернуться к обычному режиму' }));
      await Promise.resolve();
    });

    expect(screen.queryByRole('dialog', { name: 'Дзен-режим чтения' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Разделы' })).toBeInTheDocument();
  });

  it('keeps the utility toolbar compact before the reading surface in normal mode', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));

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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const article = screen.getByRole('article');
    const utilityToolbar = screen.getByRole('toolbar', { name: 'Инструменты чтения' });
    const showSearchButton = screen.getByRole('button', { name: 'Показать поиск' });
    const showPreferencesButton = screen.getByRole('button', { name: 'Показать настройки чтения' });

    expect(
      utilityToolbar.compareDocumentPosition(article) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(showSearchButton).toBeInTheDocument();
    expect(showPreferencesButton).toBeInTheDocument();
    expect(
      screen.queryByText('Быстрый переход по словам и фразам без постоянной панели.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Поиск по книге' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Тема чтения' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Поиск по книге' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Настройки чтения' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Где вы сейчас' })).not.toBeInTheDocument();
  });

  it('uses the reader footer as the canonical current-position surface after the reading body', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));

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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const article = screen.getByRole('article');
    const readingControls = screen.getByLabelText('Текущий контекст чтения');
    const readingFooter = screen.getByLabelText('Текущая позиция чтения');

    expect(
      article.compareDocumentPosition(readingFooter) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(readingFooter).getByText('Страница 1 из 1 · 0%')).toBeInTheDocument();
    expect(within(readingFooter).getByText('Chapter 1')).toBeInTheDocument();
    expect(within(readingControls).queryByText('Страница 1 из 1 · 0%')).not.toBeInTheDocument();
  });

  it('navigates zen mode page-by-page with keyboard shortcuts and tap zones', async () => {
    const plainText = [
      'А'.repeat(900),
      'Б'.repeat(900),
      'В'.repeat(900),
      'Г'.repeat(900),
    ].join('\n\n');

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: {
        navigation_mode: 'full-document',
        navigation_label: 'Полный текст',
        paragraph_index: 0,
        char_offset: 0,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      current_place_label: 'Полный текст',
      current_place_hint: '3 600 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Полный текст',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : '3 600 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'plain-text',
            reader_status: 'fallback',
            source_file_id: 'file-1',
            source_format: 'txt',
            has_text: true,
            content_text_id: 'text-1',
            content: {
              mime_type: 'text/plain',
              text: plainText,
              char_count: 3600,
              language: 'ru',
              extraction_method: 'plain-text',
            },
            chapters: [],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    expect(screen.getAllByText('Страница 1 из 2 · 0%').length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.keyDown(globalThis.window, { key: 'PageDown' });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
    });

    expect(saveReaderState).toHaveBeenCalledWith(
      'book-1',
      expect.objectContaining({
        current_locator: expect.objectContaining({
          paragraph_index: 2,
          char_offset: 1800,
          chunk_offset: 1800,
          chunk_limit: 1800,
        }),
        progress_percent: 50,
      }),
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Предыдущая страница' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getAllByText('Страница 1 из 2 · 0%').length).toBeGreaterThan(0);
    });
  });

  it('updates zen reading progress from the zen stage scroll container', async () => {
    const plainText = [
      'А'.repeat(900),
      'Б'.repeat(900),
      'В'.repeat(900),
      'Г'.repeat(900),
    ].join('\n\n');

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: {
        navigation_mode: 'full-document',
        navigation_label: 'Полный текст',
        paragraph_index: 0,
        char_offset: 0,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      current_place_label: 'Полный текст',
      current_place_hint: '3 600 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Полный текст',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : '3 600 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'plain-text',
            reader_status: 'fallback',
            source_file_id: 'file-1',
            source_format: 'txt',
            has_text: true,
            content_text_id: 'text-1',
            content: {
              mime_type: 'text/plain',
              text: plainText,
              char_count: 3600,
              language: 'ru',
              extraction_method: 'plain-text',
            },
            chapters: [],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });
    const zenStage = zenDialog.querySelector('.reader-zen-stage') as HTMLElement;
    expect(zenStage).not.toBeNull();

    let currentScrollTop = 1800;
    Object.defineProperty(zenStage, 'scrollTop', {
      configurable: true,
      get: () => currentScrollTop,
      set: (value: number) => {
        currentScrollTop = value;
      },
    });
    Object.defineProperty(zenStage, 'clientHeight', {
      configurable: true,
      value: 520,
    });
    Object.defineProperty(zenStage, 'scrollHeight', {
      configurable: true,
      value: 2200,
    });
    Object.defineProperty(zenStage, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(0, 520),
    });

    const paragraphRects = [
      makeRect(-720, -420),
      makeRect(-360, -40),
      makeRect(20, 320),
      makeRect(340, 640),
    ];

    paragraphRects.forEach((rect, index) => {
      const paragraph = document.getElementById(`paragraph-${index}`);
      expect(paragraph).not.toBeNull();
      Object.defineProperty(paragraph, 'getBoundingClientRect', {
        configurable: true,
        value: () => rect,
      });
    });

    await act(async () => {
      fireEvent.scroll(zenStage);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(saveReaderState).toHaveBeenCalledWith(
        'book-1',
        expect.objectContaining({
          current_locator: expect.objectContaining({
            navigation_mode: 'full-document',
            paragraph_index: 2,
            char_offset: 1800,
            chunk_offset: 1800,
            chunk_limit: 1800,
          }),
          progress_percent: 50,
        }),
      );
      expect(within(zenDialog).getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
    });
  });

  it('keeps the current page stable when switching between normal and zen after normal paging', async () => {
    const plainText = [
      'А'.repeat(900),
      'Б'.repeat(900),
      'В'.repeat(900),
      'Г'.repeat(900),
    ].join('\n\n');

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: {
        navigation_mode: 'full-document',
        navigation_label: 'Полный текст',
        paragraph_index: 0,
        char_offset: 0,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      current_place_label: 'Полный текст',
      current_place_hint: '3 600 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Полный текст',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : '3 600 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'plain-text',
            reader_status: 'fallback',
            source_file_id: 'file-1',
            source_format: 'txt',
            has_text: true,
            content_text_id: 'text-1',
            content: {
              mime_type: 'text/plain',
              text: plainText,
              char_count: 3600,
              language: 'ru',
              extraction_method: 'plain-text',
            },
            chapters: [],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    expect(screen.getAllByText('Страница 1 из 2 · 0%').length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Следующая страница' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
      expect(screen.queryByText('Прогресс 50%')).not.toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Вернуться к обычному режиму' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
      expect(screen.queryByText('Прогресс 50%')).not.toBeInTheDocument();
    });
  });

  it('clears an active selection when normal-mode page navigation is used', async () => {
    const plainText = ['А'.repeat(900), 'Б'.repeat(900), 'В'.repeat(900), 'Г'.repeat(900)].join(
      '\n\n',
    );
    const removeAllRanges = vi.fn();

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: {
        navigation_mode: 'full-document',
        navigation_label: 'Полный текст',
        paragraph_index: 0,
        char_offset: 0,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      current_place_label: 'Полный текст',
      current_place_hint: '3 600 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Полный текст',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : '3 600 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'plain-text',
            reader_status: 'fallback',
            source_file_id: 'file-1',
            source_format: 'txt',
            has_text: true,
            content_text_id: 'text-1',
            content: {
              mime_type: 'text/plain',
              text: plainText,
              char_count: 3600,
              language: 'ru',
              extraction_method: 'plain-text',
            },
            chapters: [],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const paragraph = document.getElementById('paragraph-0');
    expect(paragraph).not.toBeNull();
    const textNode = paragraph?.firstChild;

    vi.spyOn(globalThis, 'getSelection').mockReturnValue({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'АААА',
      getRangeAt: () => ({
        commonAncestorContainer: textNode,
        getBoundingClientRect: () => ({
          top: 140,
          left: 80,
          bottom: 168,
          right: 220,
          width: 140,
          height: 28,
        }),
      }),
      removeAllRanges,
      anchorNode: textNode,
      focusNode: textNode,
    } as unknown as Selection);

    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
      await Promise.resolve();
    });

    expect(screen.getByRole('dialog', { name: 'Действия для выделения' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Следующая страница' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Действия для выделения' }),
      ).not.toBeInTheDocument();
      expect(removeAllRanges).toHaveBeenCalled();
      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
    });
  });

  it('toggles zen saved places popover on demand and lets the reader collapse it again', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {
        saved_places: [
          {
            id: 'anchor:fb2-section-1',
            label: 'road to the zone',
            hint: 'Chapter 1 · Раздел 1',
            anchor_id: 'fb2-section-1',
            created_at: '2026-04-06T10:00:00Z',
          },
        ],
      },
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
            content: {
              mime_type: 'text/html',
              text: 'Chapter 1. Chapter 2.',
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });
    expect(within(zenDialog).getByRole('button', { name: 'Показать пометки' })).toBeInTheDocument();
    expect(within(zenDialog).queryByRole('heading', { name: 'Пометки и заметки' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Показать пометки' }));
      await Promise.resolve();
    });

    expect(within(zenDialog).getByRole('heading', { name: 'Пометки и заметки' })).toBeInTheDocument();
    expect(within(zenDialog).getByRole('link', { name: /road to the zone/i })).toBeInTheDocument();
    expect(within(zenDialog).getByRole('button', { name: 'Скрыть пометки' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Скрыть пометки' }));
      await Promise.resolve();
    });

    expect(within(zenDialog).queryByRole('heading', { name: 'Пометки и заметки' })).not.toBeInTheDocument();
    expect(within(zenDialog).queryByRole('link', { name: /road to the zone/i })).not.toBeInTheDocument();
  });

  it('offers zen controls for font size and frontmatter visibility', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));

    const { container } = render(
      createElement(ReaderView, {
        descriptor: {
          content_item_id: 'book-1',
          title: 'Трудно быть богом',
          reader_type: 'fb2-html',
          reader_status: 'ready',
          source_file_id: 'file-1',
          source_format: 'fb2',
          has_text: true,
          content_text_id: 'text-1',
          content: {
            mime_type: 'text/html',
            text: 'Аркадий и Борис Стругацкие Трудно быть богом Пролог Анка бросила рулевое весло и оглянулась. Солнце уже поднялось над лесом.',
            html: '<p>Аркадий и Борис Стругацкие</p><h2>Трудно быть богом</h2><blockquote><p>«То были дни, когда я познал...»</p></blockquote><p>Анка бросила рулевое весло и оглянулась. Солнце уже поднялось над лесом, и всё было голубое, зелёное и золотое.</p>',
            char_count: 160,
            language: 'ru',
            extraction_method: 'fb2-body',
          },
          chapters: [],
          personal_copy: null,
          status_message: null,
        },
        basePath: '/items/book-1/read',
      }),
    );

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });
    const zenSurface = container.querySelector('.reader-reading-surface-zen');
    expect(zenSurface).not.toBeNull();
    expect(zenSurface).toHaveAttribute('data-zen-font-scale', 'default');

    const toolbar = within(zenDialog).getByLabelText('Настройки zen-режима');
    expect(within(toolbar).getByRole('button', { name: 'A−' })).toBeInTheDocument();
    expect(within(toolbar).getByRole('button', { name: 'A+' })).toBeInTheDocument();
    expect(within(toolbar).getByRole('button', { name: 'Скрыть титул' })).toBeInTheDocument();
    expect(within(toolbar).getByRole('button', { name: 'Показать настройки чтения' })).toBeInTheDocument();
    expect(within(zenDialog).queryByRole('heading', { name: 'Настройки чтения' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(toolbar).getByRole('button', { name: 'Показать настройки чтения' }));
      await Promise.resolve();
    });

    expect(within(zenDialog).getByRole('heading', { name: 'Настройки чтения' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(toolbar).getByRole('button', { name: 'A+' }));
      await Promise.resolve();
    });

    expect(zenSurface).toHaveAttribute('data-zen-font-scale', 'relaxed');

    expect(screen.getByText('Аркадий и Борис Стругацкие')).toBeVisible();

    await act(async () => {
      fireEvent.click(within(toolbar).getByRole('button', { name: 'Скрыть титул' }));
      await Promise.resolve();
    });

    expect(zenSurface).toHaveAttribute('data-zen-frontmatter', 'hidden');
    expect(screen.getByText('Аркадий и Борис Стругацкие')).not.toBeVisible();

    await act(async () => {
      fireEvent.click(within(toolbar).getByRole('button', { name: 'Показать титул' }));
      await Promise.resolve();
    });

    expect(zenSurface).toHaveAttribute('data-zen-frontmatter', 'visible');
    expect(screen.getByText('Аркадий и Борис Стругацкие')).toBeVisible();
  });

  it('lets the reader change the full comfort profile inside zen mode and keeps it after returning', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Трудно быть богом',
      progress_percent: 18,
      current_locator: {
        navigation_mode: 'full-document',
        navigation_label: 'Полный текст',
        paragraph_index: 0,
        char_offset: 0,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      current_place_label: 'Полный текст',
      current_place_hint: '160 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-24T12:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {
        reader_preferences_v1: {
          theme: 'light',
          font_family: 'serif',
          text_scale: 'default',
          line_height: 'normal',
          content_width: 'standard',
        },
      },
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Трудно быть богом',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Полный текст',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : '160 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-24T12:10:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));

    const { container } = render(
      createElement(ReaderView, {
        descriptor: {
          content_item_id: 'book-1',
          title: 'Трудно быть богом',
          reader_type: 'fb2-html',
          reader_status: 'ready',
          source_file_id: 'file-1',
          source_format: 'fb2',
          has_text: true,
          content_text_id: 'text-1',
          content: {
            mime_type: 'text/html',
            text: 'Аркадий и Борис Стругацкие Трудно быть богом Пролог Анка бросила рулевое весло и оглянулась. Солнце уже поднялось над лесом.',
            html: '<p>Аркадий и Борис Стругацкие</p><h2>Трудно быть богом</h2><blockquote><p>«То были дни, когда я познал...»</p></blockquote><p>Анка бросила рулевое весло и оглянулась. Солнце уже поднялось над лесом, и всё было голубое, зелёное и золотое.</p>',
            char_count: 160,
            language: 'ru',
            extraction_method: 'fb2-body',
          },
          chapters: [],
          personal_copy: null,
          status_message: null,
        },
        basePath: '/items/book-1/read',
      }),
    );

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });
    const zenSurface = container.querySelector('.reader-reading-surface-zen');
    expect(zenSurface).not.toBeNull();

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Показать настройки чтения' }));
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.change(within(zenDialog).getByRole('combobox', { name: 'Тема чтения' }), {
        target: { value: 'dark' },
      });
      fireEvent.change(within(zenDialog).getByRole('combobox', { name: 'Шрифт' }), {
        target: { value: 'sans' },
      });
      fireEvent.change(within(zenDialog).getByRole('combobox', { name: 'Размер текста' }), {
        target: { value: 'relaxed' },
      });
      fireEvent.change(within(zenDialog).getByRole('combobox', { name: 'Интерлиньяж' }), {
        target: { value: 'compact' },
      });
      fireEvent.change(within(zenDialog).getByRole('combobox', { name: 'Ширина текста' }), {
        target: { value: 'wide' },
      });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(zenDialog).toHaveAttribute('data-reader-theme', 'dark');
      expect(zenDialog).toHaveAttribute('data-reader-font-family', 'sans');
      expect(zenDialog).toHaveAttribute('data-reader-text-scale', 'relaxed');
      expect(zenDialog).toHaveAttribute('data-reader-line-height', 'compact');
      expect(zenDialog).toHaveAttribute('data-reader-content-width', 'wide');
      expect(zenSurface).toHaveAttribute('data-reader-theme', 'dark');
      expect(zenSurface).toHaveAttribute('data-reader-font-family', 'sans');
      expect(zenSurface).toHaveAttribute('data-reader-text-scale', 'relaxed');
      expect(zenSurface).toHaveAttribute('data-reader-line-height', 'compact');
      expect(zenSurface).toHaveAttribute('data-reader-content-width', 'wide');
      expect(zenSurface).toHaveAttribute('data-zen-font-scale', 'relaxed');
    });

    await waitFor(() => {
      expect(saveReaderState).toHaveBeenLastCalledWith(
        'book-1',
        expect.objectContaining({
          view_preferences: expect.objectContaining({
            reader_preferences_v1: expect.objectContaining({
              theme: 'dark',
              font_family: 'sans',
              text_scale: 'relaxed',
              line_height: 'compact',
              content_width: 'wide',
            }),
          }),
        }),
      );
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Вернуться к обычному режиму' }));
      await Promise.resolve();
    });

    const normalSurface = document.querySelector('.reader-reading-surface');
    expect(normalSurface).not.toBeNull();

    await waitFor(() => {
      expect(normalSurface).toHaveAttribute('data-reader-theme', 'dark');
      expect(normalSurface).toHaveAttribute('data-reader-font-family', 'sans');
      expect(normalSurface).toHaveAttribute('data-reader-text-scale', 'relaxed');
      expect(normalSurface).toHaveAttribute('data-reader-line-height', 'compact');
      expect(normalSurface).toHaveAttribute('data-reader-content-width', 'wide');
    });
  });

  it('preserves scroll position when switching to zen mode and back', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 50,
      current_locator: { anchor_id: 'fb2-section-2', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 2',
      current_place_hint: 'Раздел 2',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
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
            content: {
              mime_type: 'text/html',
              text: 'Chapter 1. Chapter 2.',
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getAllByText(/^В разделе: Страница 1 из 1 · \d+%$/).length).toBeGreaterThan(0);
      expect(screen.getAllByText('По книге: Страница 1 из 1 · 50%').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Chapter 2').length).toBeGreaterThan(0);
    });

    // Simulate that the user has scrolled to position 400 in normal mode
    const normalBody = document.querySelector('.reader-body') as HTMLElement;
    expect(normalBody).not.toBeNull();
    Object.defineProperty(normalBody, 'scrollTop', {
      configurable: true,
      writable: true,
      value: 400,
    });

    // Switch to zen mode — scroll position should be saved and restored
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      const zenStage = document.querySelector('.reader-zen-stage') as HTMLElement;
      expect(zenStage).not.toBeNull();
      expect(zenStage.scrollTop).toBe(400);
    });

    // Simulate scrolling further in zen mode
    const zenStage = document.querySelector('.reader-zen-stage') as HTMLElement;
    Object.defineProperty(zenStage, 'scrollTop', {
      configurable: true,
      writable: true,
      value: 800,
    });

    // Switch back to normal mode — zen scroll position should be preserved
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Вернуться к обычному режиму' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      const restoredBody = document.querySelector('.reader-body') as HTMLElement;
      expect(restoredBody).not.toBeNull();
      expect(restoredBody.scrollTop).toBe(800);
    });
  });

  it('shows section-scoped page status in normal mode and keeps book-wide progress as secondary context', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 50,
      current_locator: {
        anchor_id: 'fb2-section-2',
        navigation_mode: 'chapters',
        navigation_label: 'Chapter 2',
        paragraph_index: 3,
        char_offset: 1800,
        chunk_offset: 1800,
        chunk_limit: 1800,
      },
      current_place_label: 'Chapter 2',
      current_place_hint: 'Раздел 2',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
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
            content: {
              mime_type: 'text/html',
              text: ['А'.repeat(900), 'Б'.repeat(900), 'В'.repeat(900), 'Г'.repeat(900)].join(' '),
              html: `<section id="fb2-section-1"><h2>Chapter 1</h2><p>${'А'.repeat(900)}</p><p>${'Б'.repeat(900)}</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>${'В'.repeat(900)}</p><p>${'Г'.repeat(900)}</p></section>`,
              char_count: 3600,
              language: 'ru',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await waitFor(() => {
      const readingControls = screen.getByLabelText('Текущий контекст чтения');
      const readingFooter = screen.getByLabelText('Текущая позиция чтения');

      expect(within(readingFooter).getByText('В разделе: Страница 1 из 2 · 0%')).toBeInTheDocument();
      expect(within(readingFooter).getByText('По книге: Страница 2 из 2 · 50%')).toBeInTheDocument();
      expect(within(readingFooter).getByText('Chapter 2')).toBeInTheDocument();
      expect(within(readingControls).queryByText('В разделе: Страница 1 из 2 · 0%')).not.toBeInTheDocument();
      expect(within(readingControls).queryByText('По книге: Страница 2 из 2 · 50%')).not.toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });
    expect(within(zenDialog).getByLabelText('Chapter 2, Страница 1 из 2 · 0%')).toBeInTheDocument();
    expect(within(zenDialog).getByText('Страница 1 из 2 · 0%')).toBeInTheDocument();
    expect(within(zenDialog).queryByText('Страница 2 из 2 · 50%')).not.toBeInTheDocument();
  });

  it('restores a saved plain-text paragraph locator and shows page progress in normal and zen mode', async () => {
    const plainText = [
      'А'.repeat(900),
      'Б'.repeat(900),
      'В'.repeat(900),
      'Г'.repeat(900),
    ].join('\n\n');
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrolledIds: string[] = [];

    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: function scrollIntoView(this: HTMLElement) {
        scrolledIds.push(this.id);
      },
    });

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 50,
      current_locator: {
        navigation_mode: 'full-document',
        navigation_label: 'Продолжить чтение',
        paragraph_index: 2,
        char_offset: 1800,
        chunk_offset: 1800,
        chunk_limit: 1800,
      },
      current_place_label: 'Продолжить чтение',
      current_place_hint: null,
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });

    try {
      await act(async () => {
        render(
          createElement(ReaderView, {
            descriptor: {
              content_item_id: 'book-1',
              title: 'Roadside Picnic',
              reader_type: 'plain-text',
              reader_status: 'fallback',
              source_file_id: 'file-1',
              source_format: 'txt',
              has_text: true,
              content_text_id: 'text-1',
              content: {
                mime_type: 'text/plain',
                text: plainText,
                char_count: 3600,
                language: 'ru',
                extraction_method: 'plain-text',
              },
              chapters: [],
              personal_copy: null,
              status_message: null,
            },
            basePath: '/items/book-1/read',
          }),
        );
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(scrolledIds).toContain('paragraph-2');
      });

      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
      expect(screen.queryByText('Прогресс 50%')).not.toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
        await Promise.resolve();
      });

      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        value: originalScrollIntoView,
      });
    }
  });

  it('prefers a saved html paragraph locator over the chapter anchor when both are present', async () => {
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrolledTargets: string[] = [];

    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: function scrollIntoView(this: HTMLElement) {
        scrolledTargets.push(this.id || this.textContent?.trim() || '');
      },
    });

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 50,
      current_locator: {
        anchor_id: 'fb2-section-2',
        navigation_mode: 'chapters',
        navigation_label: 'Chapter 2',
        paragraph_index: 3,
        char_offset: 90,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      current_place_label: 'Chapter 2',
      current_place_hint: 'Раздел 2',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });

    try {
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
                html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
                char_count: 120,
                language: 'en',
                extraction_method: 'fb2-body',
              },
              chapters: [
                {
                  id: 'fb2-section-1',
                  title: 'Chapter 1',
                  depth: 1,
                },
                {
                  id: 'fb2-section-2',
                  title: 'Chapter 2',
                  depth: 1,
                },
              ],
              personal_copy: null,
              status_message: null,
            },
            basePath: '/items/book-1/read',
          }),
        );
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(scrolledTargets).toContain('Red knew better than to trust the silence.');
      });

      expect(scrolledTargets).not.toContain('fb2-section-2');
      expect(screen.getAllByText('Chapter 2').length).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        value: originalScrollIntoView,
      });
    }
  });

  it('persists paragraph and page locator when plain-text reading position changes', async () => {
    const plainText = [
      'А'.repeat(900),
      'Б'.repeat(900),
      'В'.repeat(900),
      'Г'.repeat(900),
    ].join('\n\n');

    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Продолжить чтение',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : null,
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'plain-text',
            reader_status: 'fallback',
            source_file_id: 'file-1',
            source_format: 'txt',
            has_text: true,
            content_text_id: 'text-1',
            content: {
              mime_type: 'text/plain',
              text: plainText,
              char_count: 3600,
              language: 'ru',
              extraction_method: 'plain-text',
            },
            chapters: [],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const readerBody = screen.getByRole('article');
    Object.defineProperty(readerBody, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(0, 520),
    });
    Object.defineProperty(readerBody, 'scrollTop', {
      configurable: true,
      writable: true,
      value: 1800,
    });

    const paragraphRects = [
      makeRect(-720, -420),
      makeRect(-360, -40),
      makeRect(20, 320),
      makeRect(340, 640),
    ];

    paragraphRects.forEach((rect, index) => {
      const paragraph = document.getElementById(`paragraph-${index}`);
      expect(paragraph).not.toBeNull();
      Object.defineProperty(paragraph, 'getBoundingClientRect', {
        configurable: true,
        value: () => rect,
      });
    });

    await act(async () => {
      fireEvent.scroll(readerBody);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(saveReaderState).toHaveBeenCalledWith(
        'book-1',
        expect.objectContaining({
          current_locator: expect.objectContaining({
            navigation_mode: 'full-document',
            paragraph_index: 2,
            char_offset: 1800,
            chunk_offset: 1800,
            chunk_limit: 1800,
          }),
          progress_percent: 50,
        }),
      );
    });

    expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
    expect(screen.queryByText('Прогресс 50%')).not.toBeInTheDocument();
  });

  it('uses rendered text length for scroll-derived progress when descriptor char count is stale', async () => {
    const plainText = [
      'А'.repeat(900),
      'Б'.repeat(900),
      'В'.repeat(900),
      'Г'.repeat(900),
    ].join('\n\n');

    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Продолжить чтение',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : null,
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'plain-text',
            reader_status: 'fallback',
            source_file_id: 'file-1',
            source_format: 'txt',
            has_text: true,
            content_text_id: 'text-1',
            content: {
              mime_type: 'text/plain',
              text: plainText,
              char_count: 1100,
              language: 'ru',
              extraction_method: 'plain-text',
            },
            chapters: [],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const readerBody = screen.getByRole('article');
    Object.defineProperty(readerBody, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(0, 520),
    });
    Object.defineProperty(readerBody, 'scrollTop', {
      configurable: true,
      writable: true,
      value: 1800,
    });

    const paragraphRects = [
      makeRect(-720, -420),
      makeRect(-360, -40),
      makeRect(20, 320),
      makeRect(340, 640),
    ];

    paragraphRects.forEach((rect, index) => {
      const paragraph = document.getElementById(`paragraph-${index}`);
      expect(paragraph).not.toBeNull();
      Object.defineProperty(paragraph, 'getBoundingClientRect', {
        configurable: true,
        value: () => rect,
      });
    });

    await act(async () => {
      fireEvent.scroll(readerBody);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(saveReaderState).toHaveBeenCalledWith(
        'book-1',
        expect.objectContaining({
          current_locator: expect.objectContaining({
            navigation_mode: 'full-document',
            paragraph_index: 2,
            char_offset: 1800,
            chunk_offset: 1800,
            chunk_limit: 1800,
          }),
          progress_percent: 50,
        }),
      );
    });

    expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
    expect(screen.queryByText('Страница 1 из 1 · 100%')).not.toBeInTheDocument();
  });

  it('preserves active search context across normal and zen mode, and distinguishes hide from clear', async () => {
    const plainText = [
      'Вступление без ключевого слова.',
      'Зона появляется в первом совпадении.',
      'Потом зона возвращается ещё раз.',
      'В финале зона всё ещё рядом.',
    ].join('\n\n');

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: {
        navigation_mode: 'full-document',
        navigation_label: 'Полный текст',
        paragraph_index: 0,
        char_offset: 0,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      current_place_label: 'Полный текст',
      current_place_hint: '1 200 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });

    await act(async () => {
      render(
        createElement(ReaderView, {
          descriptor: {
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            reader_type: 'plain-text',
            reader_status: 'fallback',
            source_file_id: 'file-1',
            source_format: 'txt',
            has_text: true,
            content_text_id: 'text-1',
            content: {
              mime_type: 'text/plain',
              text: plainText,
              char_count: 1200,
              language: 'ru',
              extraction_method: 'plain-text',
            },
            chapters: [],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Показать поиск' }));
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Поиск по книге' }), {
        target: { value: 'зона' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Искать' }));
      await Promise.resolve();
    });

    expect(screen.getByText('1 из 3 совпадений')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Следующее совпадение' }));
      await Promise.resolve();
    });

    expect(screen.getByText('2 из 3 совпадений')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });
    expect(within(zenDialog).getByDisplayValue('зона')).toBeInTheDocument();
    expect(within(zenDialog).getByText('2 из 3 совпадений')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Скрыть поиск' }));
      await Promise.resolve();
    });

    expect(within(zenDialog).queryByRole('textbox', { name: 'Поиск по книге' })).not.toBeInTheDocument();
    expect(zenDialog.querySelector('.reader-search-match-active')).toBeNull();
    expect(within(zenDialog).getByRole('button', { name: 'Показать поиск' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Показать поиск' }));
      await Promise.resolve();
    });

    expect(within(zenDialog).getByDisplayValue('зона')).toBeInTheDocument();
    expect(within(zenDialog).getByText('2 из 3 совпадений')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Очистить' }));
      await Promise.resolve();
    });

    expect(within(zenDialog).queryByText(/из 3 совпадений/i)).not.toBeInTheDocument();
    expect(within(zenDialog).getByRole('textbox', { name: 'Поиск по книге' })).toHaveValue('');
  });

  it('keeps selection and saved-place flows available while search is active', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Chapter 1',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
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
              text: 'The road to the zone was quiet. Red knew better than to trust the silence.',
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to <em>the zone</em> was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              { id: 'fb2-section-1', title: 'Chapter 1', depth: 1 },
              { id: 'fb2-section-2', title: 'Chapter 2', depth: 1 },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Показать поиск' }));
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Поиск по книге' }), {
        target: { value: 'zone' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Искать' }));
      await Promise.resolve();
    });

    expect(screen.getByText('1 из 1 совпадений')).toBeInTheDocument();

    const paragraph = screen.getByText((_, node) => {
      return node?.tagName === 'P' && node.textContent === 'The road to the zone was quiet.';
    });
    const textNode = paragraph.firstChild;

    vi.spyOn(globalThis, 'getSelection').mockReturnValue({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'road to the zone',
      getRangeAt: () => ({
        commonAncestorContainer: textNode,
        getBoundingClientRect: () => ({
          top: 140,
          left: 80,
          bottom: 168,
          right: 220,
          width: 140,
          height: 28,
        }),
      }),
      anchorNode: textNode,
      focusNode: textNode,
    } as unknown as Selection);

    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
      await Promise.resolve();
    });

    expect(screen.getByRole('dialog', { name: 'Действия для выделения' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить пометку' }));
      await Promise.resolve();
    });

    expect(screen.getByText('1 из 1 совпадений')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /road to the zone/i })).toBeInTheDocument();
  });

  it('saves a reader highlight into the notes store from the selection dialog', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));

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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section>',
              char_count: 80,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [{ id: 'fb2-section-1', title: 'Chapter 1', depth: 1 }],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const paragraph = screen.getByText((_, node) => {
      return node?.tagName === 'P' && node.textContent === 'The road to the zone was quiet.';
    });
    const textNode = paragraph.firstChild;

    vi.spyOn(globalThis, 'getSelection').mockReturnValue({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'road to the zone',
      getRangeAt: () => ({
        commonAncestorContainer: textNode,
        getBoundingClientRect: () => ({
          top: 140,
          left: 80,
          bottom: 168,
          right: 220,
          width: 140,
          height: 28,
        }),
      }),
      anchorNode: textNode,
      focusNode: textNode,
    } as unknown as Selection);

    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
      await Promise.resolve();
    });

    expect(screen.getByRole('dialog', { name: 'Действия для выделения' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Выделить' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(createNote).toHaveBeenCalledWith({
        content_item_id: 'book-1',
        kind: 'highlight',
        body: 'road to the zone',
        locator: expect.objectContaining({
          quote: 'road to the zone',
        }),
        source: 'reader',
      });
    });

    expect(await screen.findByText('Выделение сохранено в заметках.')).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Заметки', selected: true })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Выделение/ })).toBeInTheDocument();
    expect(screen.getByText('road to the zone')).toBeInTheDocument();
  });

  it('offers the same current-place mark action inside zen mode and keeps the mark after returning', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Chapter 1',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Показать пометки' }));
      await Promise.resolve();
    });

    const markButton = within(zenDialog).getByRole('button', { name: 'Отметить текущее место' });

    await act(async () => {
      fireEvent.click(markButton);
      await Promise.resolve();
    });

    expect(
      await within(zenDialog).findByRole('link', { name: /^Chapter 1\s+Раздел 1$/i }),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Вернуться к обычному режиму' }));
      await Promise.resolve();
    });

    const savedPlacesSection = screen.getByRole('heading', { name: 'Пометки и заметки' }).closest('section');
    expect(savedPlacesSection).not.toBeNull();
    expect(
      within(savedPlacesSection as HTMLElement).getByRole('link', {
        name: /^Chapter 1\s+Раздел 1$/i,
      }),
    ).toBeInTheDocument();
  });

  it('keeps current-place marks and selected fragment marks as separate entries across reading modes', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Chapter 1',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Отметить текущее место' }));
      await Promise.resolve();
    });

    const savedPlacesSection = screen.getByRole('heading', { name: 'Пометки и заметки' }).closest('section');
    expect(savedPlacesSection).not.toBeNull();
    expect(
      await within(savedPlacesSection as HTMLElement).findByRole('link', {
        name: /^Chapter 1\s+Раздел 1$/i,
      }),
    ).toBeInTheDocument();

    const paragraph = screen.getByText('The road to the zone was quiet.');
    const textNode = paragraph.firstChild;

    vi.spyOn(globalThis, 'getSelection').mockReturnValue({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'road to the zone',
      getRangeAt: () => ({
        commonAncestorContainer: textNode,
        getBoundingClientRect: () => ({
          top: 140,
          left: 80,
          bottom: 168,
          right: 220,
          width: 140,
          height: 28,
        }),
      }),
      anchorNode: textNode,
      focusNode: textNode,
    } as unknown as Selection);

    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить пометку' }));
      await Promise.resolve();
    });

    expect(
      await within(savedPlacesSection as HTMLElement).findByRole('link', {
        name: /^Chapter 1\s+Раздел 1$/i,
      }),
    ).toBeInTheDocument();
    expect(
      await within(savedPlacesSection as HTMLElement).findByRole('link', {
        name: /^road to the zone\s+Chapter 1\s+·\s+Раздел 1$/i,
      }),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });
    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Показать пометки' }));
      await Promise.resolve();
    });
    expect(
      within(zenDialog).getByRole('link', { name: /^Chapter 1\s+Раздел 1$/i }),
    ).toBeInTheDocument();
    expect(
      within(zenDialog).getByRole('link', {
        name: /^road to the zone\s+Chapter 1\s+·\s+Раздел 1$/i,
      }),
    ).toBeInTheDocument();
  });

  it('clears saved reader places in normal mode and persists the empty list', async () => {
    const savedPlaces = [
      {
        id: 'anchor:fb2-section-1',
        label: 'Chapter 1',
        hint: 'Раздел 1',
        anchor_id: 'fb2-section-1',
        created_at: '2026-04-06T10:00:00Z',
      },
      {
        id: 'selection:anchor:fb2-section-1:road',
        label: 'road to the zone',
        hint: 'Chapter 1 · Раздел 1',
        anchor_id: 'fb2-section-1',
        created_at: '2026-04-06T10:05:00Z',
      },
    ];

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {
        reader_preferences_v1: {
          theme: 'sepia',
          font_family: 'serif',
          text_scale: 'default',
          line_height: 'normal',
          content_width: 'standard',
        },
        saved_places: savedPlaces,
      },
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Chapter 1',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:10:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              { id: 'fb2-section-1', title: 'Chapter 1', depth: 1 },
              { id: 'fb2-section-2', title: 'Chapter 2', depth: 1 },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const savedPlacesSection = screen.getByRole('heading', { name: 'Пометки и заметки' }).closest('section');
    expect(savedPlacesSection).not.toBeNull();
    expect(
      within(savedPlacesSection as HTMLElement).getByRole('link', {
        name: /^road to the zone\s+Chapter 1\s+·\s+Раздел 1$/i,
      }),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(
        within(savedPlacesSection as HTMLElement).getByRole('button', {
          name: 'Очистить пометки',
        }),
      );
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(
        within(savedPlacesSection as HTMLElement).queryByRole('link', {
          name: /^road to the zone\s+Chapter 1\s+·\s+Раздел 1$/i,
        }),
      ).not.toBeInTheDocument();
      expect(within(savedPlacesSection as HTMLElement).getByText('Пока без отметок')).toBeInTheDocument();
    });

    expect(saveReaderState).toHaveBeenCalledWith(
      'book-1',
      expect.objectContaining({
        progress_percent: 42,
        view_preferences: expect.objectContaining({
          reader_preferences_v1: expect.objectContaining({ theme: 'sepia' }),
          saved_places: [],
        }),
      }),
    );
  });

  it('clears saved reader places from zen mode and keeps them empty after returning', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {
        saved_places: [
          {
            id: 'selection:anchor:fb2-section-1:road',
            label: 'road to the zone',
            hint: 'Chapter 1 · Раздел 1',
            anchor_id: 'fb2-section-1',
            created_at: '2026-04-06T10:05:00Z',
          },
        ],
      },
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: structuredClone(payload.current_locator),
      current_place_label:
        typeof payload.current_locator.navigation_label === 'string'
          ? payload.current_locator.navigation_label
          : 'Chapter 1',
      current_place_hint:
        typeof payload.current_locator.navigation_hint === 'string'
          ? payload.current_locator.navigation_hint
          : 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:10:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              { id: 'fb2-section-1', title: 'Chapter 1', depth: 1 },
              { id: 'fb2-section-2', title: 'Chapter 2', depth: 1 },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });
    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Показать пометки' }));
      await Promise.resolve();
    });

    expect(
      within(zenDialog).getByRole('link', {
        name: /^road to the zone\s+Chapter 1\s+·\s+Раздел 1$/i,
      }),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Очистить пометки' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(
        within(zenDialog).queryByRole('link', {
          name: /^road to the zone\s+Chapter 1\s+·\s+Раздел 1$/i,
        }),
      ).not.toBeInTheDocument();
      expect(within(zenDialog).getByText('Пока без отметок')).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Вернуться к обычному режиму' }));
      await Promise.resolve();
    });

    const savedPlacesSection = screen.getByRole('heading', { name: 'Пометки и заметки' }).closest('section');
    expect(savedPlacesSection).not.toBeNull();
    expect(within(savedPlacesSection as HTMLElement).getByText('Пока без отметок')).toBeInTheDocument();
    expect(saveReaderState).toHaveBeenCalledWith(
      'book-1',
      expect.objectContaining({
        view_preferences: expect.objectContaining({
          saved_places: [],
        }),
      }),
    );
  });

  it('saves selected text as a marked place and preserves it during later progress updates', async () => {
    const savedPlace = {
      id: 'anchor:fb2-section-1',
      label: 'road to the zone',
      hint: 'Chapter 1 · Раздел 1',
      anchor_id: 'fb2-section-1',
      created_at: '2026-04-06T10:00:00Z',
    };

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    saveReaderState
      .mockResolvedValueOnce({
        content_item_id: 'book-1',
        content_item_title: 'Roadside Picnic',
        progress_percent: 42,
        current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
        current_place_label: 'Chapter 1',
        current_place_hint: 'Раздел 1',
        has_meaningful_progress: true,
        first_opened_at: null,
        last_opened_at: '2026-04-06T10:00:00Z',
        completed_at: null,
        open_count: 3,
        view_preferences: {
          reader_type: 'fb2-html',
          source_format: 'fb2',
          saved_places: [savedPlace],
        },
      })
      .mockResolvedValueOnce({
        content_item_id: 'book-1',
        content_item_title: 'Roadside Picnic',
        progress_percent: 50,
        current_locator: { anchor_id: 'fb2-section-2', navigation_mode: 'chapters' },
        current_place_label: 'Chapter 2',
        current_place_hint: 'Раздел 2',
        has_meaningful_progress: true,
        first_opened_at: null,
        last_opened_at: '2026-04-06T10:05:00Z',
        completed_at: null,
        open_count: 4,
        view_preferences: {
          reader_type: 'fb2-html',
          source_format: 'fb2',
          saved_places: [savedPlace],
        },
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
            content: {
              mime_type: 'text/html',
              text: 'Chapter 1. Chapter 2.',
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const paragraph = screen.getByText('The road to the zone was quiet.');
    const textNode = paragraph.firstChild;
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText,
      },
    });

    vi.spyOn(globalThis, 'getSelection').mockReturnValue({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'road to the zone',
      getRangeAt: () => ({
        commonAncestorContainer: textNode,
        getBoundingClientRect: () => ({
          top: 140,
          left: 80,
          bottom: 168,
          right: 220,
          width: 140,
          height: 28,
        }),
      }),
      anchorNode: textNode,
      focusNode: textNode,
    } as unknown as Selection);

    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
      await Promise.resolve();
    });

    expect(screen.getByRole('dialog', { name: 'Действия для выделения' })).toBeInTheDocument();
    expect(screen.getByText('«road to the zone»')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Действия для выделения' })).toHaveAttribute(
      'data-placement',
      'below',
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Копировать цитату' }));
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith('road to the zone');
    expect(screen.getByText('Цитата скопирована.')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить пометку' }));
      await Promise.resolve();
    });

    expect(saveReaderState).toHaveBeenNthCalledWith(
      1,
      'book-1',
      expect.objectContaining({
        view_preferences: expect.objectContaining({
          saved_places: [
            expect.objectContaining({
              label: 'road to the zone',
              anchor_id: 'fb2-section-1',
            }),
          ],
        }),
      }),
    );
    expect(await screen.findByText('road to the zone')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: /Chapter 2/i }));
      await Promise.resolve();
    });

    expect(saveReaderState).toHaveBeenNthCalledWith(
      2,
      'book-1',
      expect.objectContaining({
        current_locator: expect.objectContaining({
          anchor_id: 'fb2-section-2',
          navigation_label: 'Chapter 2',
        }),
        view_preferences: expect.objectContaining({
          saved_places: [
            expect.objectContaining({
              label: 'road to the zone',
              anchor_id: 'fb2-section-1',
            }),
          ],
        }),
      }),
    );
  });

  it('keeps a newly saved marked place visible when the server response omits saved_places', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    saveReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: {
        reader_type: 'fb2-html',
        source_format: 'fb2',
      },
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
            content: {
              mime_type: 'text/html',
              text: 'Chapter 1. Chapter 2.',
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const paragraph = screen.getByText('The road to the zone was quiet.');
    const textNode = paragraph.firstChild;

    vi.spyOn(globalThis, 'getSelection').mockReturnValue({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'road to the zone',
      getRangeAt: () => ({
        commonAncestorContainer: textNode,
        getBoundingClientRect: () => ({
          top: 140,
          left: 80,
          bottom: 168,
          right: 220,
          width: 140,
          height: 28,
        }),
      }),
      anchorNode: textNode,
      focusNode: textNode,
    } as unknown as Selection);

    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить пометку' }));
      await Promise.resolve();
    });

    expect(screen.getByRole('heading', { name: 'Пометки и заметки' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /road to the zone/i })).toBeInTheDocument();
  });

  it('shows saved marked places inside zen mode', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {
        saved_places: [
          {
            id: 'anchor:fb2-section-1',
            label: 'road to the zone',
            hint: 'Chapter 1 · Раздел 1',
            anchor_id: 'fb2-section-1',
            created_at: '2026-04-06T10:00:00Z',
          },
        ],
      },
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
            content: {
              mime_type: 'text/html',
              text: 'Chapter 1. Chapter 2.',
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const zenDialog = screen.getByRole('dialog', { name: 'Дзен-режим чтения' });

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Показать пометки' }));
      await Promise.resolve();
    });

    expect(within(zenDialog).getByRole('heading', { name: 'Пометки и заметки' })).toBeInTheDocument();
    expect(within(zenDialog).getByRole('link', { name: /road to the zone/i })).toBeInTheDocument();
  });

  it('does not let a late progress autosave wipe a freshly saved marked place', async () => {
    let resolveStaleProgressSave:
      | ((value: {
          content_item_id: string;
          content_item_title: string;
          progress_percent: number;
          current_locator: { anchor_id: string; navigation_mode: string };
          current_place_label: string;
          current_place_hint: string;
          has_meaningful_progress: boolean;
          first_opened_at: null;
          last_opened_at: string;
          completed_at: null;
          open_count: number;
          view_preferences: Record<string, unknown>;
        }) => void)
      | null = null;

    getReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 68,
      current_locator: { anchor_id: 'fb2-section-2', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 2',
      current_place_hint: 'Раздел 2',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {
        reader_type: 'fb2-html',
        source_format: 'fb2',
      },
    });
    saveReaderState.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStaleProgressSave = resolve;
        }),
    );
    saveReaderState.mockResolvedValueOnce({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: {
        reader_type: 'fb2-html',
        source_format: 'fb2',
        saved_places: [
          {
            id: 'anchor:fb2-section-1',
            label: 'Chapter 1',
            hint: 'Chapter 1 · Раздел 1',
            anchor_id: 'fb2-section-1',
            created_at: '2026-04-06T10:00:00Z',
          },
        ],
      },
    });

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
            html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
            char_count: 120,
            language: 'en',
            extraction_method: 'fb2-body',
          },
          chapters: [
            {
              id: 'fb2-section-1',
              title: 'Chapter 1',
              depth: 1,
            },
            {
              id: 'fb2-section-2',
              title: 'Chapter 2',
              depth: 1,
            },
          ],
          personal_copy: null,
          status_message: null,
        },
        basePath: '/items/book-1/read',
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Chapter 2 Раздел 2' })).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'Chapter 1 Раздел 1' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(saveReaderState).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Отметить текущее место' }));
      await Promise.resolve();
    });

    const savedPlacesSection = screen.getByRole('heading', { name: 'Пометки и заметки' }).closest('section');
    expect(savedPlacesSection).not.toBeNull();
    expect(
      await within(savedPlacesSection as HTMLElement).findByRole('link', {
        name: /^Chapter 1\s+Раздел 1$/i,
      }),
    ).toBeInTheDocument();

    await act(async () => {
      resolveStaleProgressSave?.({
        content_item_id: 'book-1',
        content_item_title: 'Roadside Picnic',
        progress_percent: 42,
        current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
        current_place_label: 'Chapter 1',
        current_place_hint: 'Раздел 1',
        has_meaningful_progress: true,
        first_opened_at: null,
        last_opened_at: '2026-04-05T09:00:00Z',
        completed_at: null,
        open_count: 2,
        view_preferences: {},
      });
      await Promise.resolve();
    });

    expect(
      within(savedPlacesSection as HTMLElement).getByRole('link', { name: /Chapter 1/i }),
    ).toBeInTheDocument();
  });

  it('hides selection popup when the reader surface scrolls', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));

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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    const paragraph = screen.getByText('The road to the zone was quiet.');
    const textNode = paragraph.firstChild;
    vi.spyOn(globalThis, 'getSelection').mockReturnValue({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'road to the zone',
      getRangeAt: () => ({
        commonAncestorContainer: textNode,
        getBoundingClientRect: () => ({
          top: 240,
          left: 100,
          bottom: 268,
          right: 240,
          width: 140,
          height: 28,
        }),
      }),
      anchorNode: textNode,
      focusNode: textNode,
    } as unknown as Selection);

    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
      await Promise.resolve();
    });

    expect(screen.getByRole('dialog', { name: 'Действия для выделения' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.scroll(screen.getByRole('article'));
      await Promise.resolve();
    });

    expect(
      screen.queryByRole('dialog', { name: 'Действия для выделения' }),
    ).not.toBeInTheDocument();
  });

  it('waits for selection gesture end before showing the selection popup in zen mode', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));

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
              html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section><section id="fb2-section-2"><h2>Chapter 2</h2><p>Red knew better than to trust the silence.</p></section>',
              char_count: 120,
              language: 'en',
              extraction_method: 'fb2-body',
            },
            chapters: [
              {
                id: 'fb2-section-1',
                title: 'Chapter 1',
                depth: 1,
              },
              {
                id: 'fb2-section-2',
                title: 'Chapter 2',
                depth: 1,
              },
            ],
            personal_copy: null,
            status_message: null,
          },
          basePath: '/items/book-1/read',
        }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
      await Promise.resolve();
    });

    const article = screen.getByRole('article');
    const paragraph = screen.getByText('The road to the zone was quiet.');
    const textNode = paragraph.firstChild;

    vi.spyOn(globalThis, 'getSelection').mockReturnValue({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'road to the zone',
      getRangeAt: () => ({
        commonAncestorContainer: textNode,
        getBoundingClientRect: () => ({
          top: 140,
          left: 80,
          bottom: 168,
          right: 220,
          width: 140,
          height: 28,
        }),
      }),
      anchorNode: textNode,
      focusNode: textNode,
    } as unknown as Selection);

    await act(async () => {
      fireEvent.pointerDown(article);
      document.dispatchEvent(new Event('selectionchange'));
      await Promise.resolve();
    });

    expect(
      screen.queryByRole('dialog', { name: 'Действия для выделения' }),
    ).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.pointerUp(document);
      await Promise.resolve();
    });

    expect(screen.getByRole('dialog', { name: 'Действия для выделения' })).toBeInTheDocument();
    expect(screen.getByText('«road to the zone»')).toBeInTheDocument();
  });
});
