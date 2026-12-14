import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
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

import ContentItemReaderPage from '@/app/items/[id]/read/page';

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

async function renderReaderPage(element: ReactNode) {
  await act(async () => {
    render(element);
    await Promise.resolve();
  });
}

async function showReaderSearchIfCollapsed() {
  const trigger = screen.queryByRole('button', { name: 'Показать поиск' });
  if (!trigger) {
    return;
  }

  await act(async () => {
    fireEvent.click(trigger);
    await Promise.resolve();
  });
}

async function showReaderPreferencesIfCollapsed() {
  const trigger = screen.queryByRole('button', { name: 'Показать настройки чтения' });
  if (!trigger) {
    return;
  }

  await act(async () => {
    fireEvent.click(trigger);
    await Promise.resolve();
  });
}

describe('content item reader smoke flow', () => {
  beforeEach(() => {
    requireAuthenticatedUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    saveReaderState.mockResolvedValue({
      content_item_id: 'item-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: { navigation_mode: 'chapters' },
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
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));
    getLatestReaderPreferenceSeed.mockResolvedValue(null);
    listNotes.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    createNote.mockResolvedValue({
      id: 'note-1',
      content_item_id: 'item-1',
      kind: 'note',
      body: '',
      locator: null,
      source: 'reader',
      created_at: '2026-04-06T10:00:00Z',
      updated_at: '2026-04-06T10:00:00Z',
    });
    deleteNote.mockResolvedValue(undefined);
  });

  afterEach(() => {
    globalThis.window?.localStorage?.clear();
    vi.clearAllMocks();
  });

  it('renders rich fb2 content without forwarding chunk query params', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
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
        html: '<section id="fb2-section-1" class="fb2-section fb2-depth-1"><h2 class="fb2-title">Chapter 1</h2><p>The road to the zone was <em>quiet</em>.</p><p>Red knew better than to trust the silence.</p></section>',
        char_count: 75,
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
      personal_copy: {
        storage_scope: 'user-library',
        char_count: 75,
        stored_at: '2026-04-05T09:00:00Z',
        last_accessed_at: '2026-04-05T09:05:00Z',
        deletion_supported: true,
      },
      status_message: null,
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(getContentItemReaderForSession).toHaveBeenCalledWith('item-1');
    expect(getReaderState).toHaveBeenCalledWith('item-1');
    expect(screen.getByRole('heading', { name: 'Roadside Picnic' })).toBeInTheDocument();
    expect(screen.getByText('читалка')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Chapter 1/i })).toHaveLength(1);
    expect(screen.getByRole('article')).toHaveTextContent('The road to the zone was quiet.');
    expect(screen.getByRole('link', { name: 'Спросить о книге в Ликее' })).toHaveAttribute(
      'href',
      '/lyceum?mode=book&contentItemId=item-1&title=Roadside+Picnic',
    );
    expect(screen.getByRole('link', { name: 'Обсудить с Аристотелем' })).toHaveAttribute(
      'href',
      '/?from_reader=1&content_item_id=item-1&title=Roadside%20Picnic',
    );
    expect(screen.getByRole('button', { name: 'Объяснить выделение в Ликее' })).toBeInTheDocument();
    expect(saveReaderState).not.toHaveBeenCalled();
  });

  it('renders plain-text fallback content', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Stoicism Notes',
      reader_type: 'plain-text',
      reader_status: 'fallback',
      source_file_id: 'file-1',
      source_format: 'pdf',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/plain',
        text: 'Control what you can control.',
        char_count: 29,
        language: 'en',
        extraction_method: 'pdf-text',
      },
      chapters: [],
      personal_copy: null,
      status_message: 'Используется личная текстовая копия материала из вашей области чтения.',
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(screen.getByText('Control what you can control.')).toBeInTheDocument();
    expect(getReaderState).toHaveBeenCalledWith('item-1');
    expect(saveReaderState).not.toHaveBeenCalled();
  });

  it('executes explicit plain-text search, shows match count, and jumps to the first result', async () => {
    const plainText = [
      `В первой части ${'а'.repeat(1905)} ничего важного не происходит.`,
      'Зона появляется только дальше по книге.',
      'Во второй части зона становится главным словом.',
      'И ещё одна зона подтверждает результат.',
    ].join('\n\n');

    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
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
      content_item_id: 'item-1',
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
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    await showReaderSearchIfCollapsed();

    const searchInput = screen.getByRole('textbox', { name: 'Поиск по книге' });
    await act(async () => {
      fireEvent.change(searchInput, { target: { value: 'зона' } });
      fireEvent.click(screen.getByRole('button', { name: 'Искать' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByText('1 из 3 совпадений')).toBeInTheDocument();
      expect(document.querySelector('.reader-search-match-active')).not.toBeNull();
    });

    expect(document.querySelector('.reader-search-match-active')?.textContent).toContain(
      'Зона появляется только дальше по книге.',
    );
  });

  it('shows a calm zero-results state without moving the current reading position', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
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
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'plain-text',
      reader_status: 'fallback',
      source_file_id: 'file-1',
      source_format: 'txt',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/plain',
        text: 'Тихая глава без нужного слова.',
        char_count: 1200,
        language: 'ru',
        extraction_method: 'plain-text',
      },
      chapters: [],
      personal_copy: null,
      status_message: null,
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    await showReaderSearchIfCollapsed();

    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Поиск по книге' }), {
        target: { value: 'зона' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Искать' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByText('Совпадений нет')).toBeInTheDocument();
      expect(screen.getAllByText('Страница 1 из 1 · 0%').length).toBeGreaterThan(0);
    });
  });

  it('applies reader preferences immediately and persists them without dropping active search or saved places', async () => {
    const plainText = [
      'Вступление без ключевого слова.',
      'Зона появляется в первом совпадении.',
      'Потом зона возвращается ещё раз.',
      'В финале зона всё ещё рядом.',
    ].join('\n\n');

    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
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
      view_preferences: {
        saved_places: [
          {
            id: 'selection:anchor:paragraph-1:zone',
            label: 'Место про зону',
            hint: 'Полный текст · Первая находка',
            anchor_id: 'paragraph-1',
            created_at: '2026-04-24T09:00:00Z',
          },
        ],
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
      content_item_id: 'item-1',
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
          : '1 200 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-24T10:00:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    await showReaderSearchIfCollapsed();

    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Поиск по книге' }), {
        target: { value: 'зона' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Искать' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByText('1 из 3 совпадений')).toBeInTheDocument();
    });

    const readingSurface = document.querySelector('.reader-reading-surface');
    expect(readingSurface).not.toBeNull();
    expect(readingSurface).toHaveAttribute('data-reader-theme', 'light');
    expect(screen.getByRole('link', { name: /Место про зону/i })).toBeInTheDocument();

    await showReaderPreferencesIfCollapsed();

    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Тема чтения' }), {
        target: { value: 'dark' },
      });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(readingSurface).toHaveAttribute('data-reader-theme', 'dark');
    });

    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Шрифт' }), {
        target: { value: 'sans' },
      });
      fireEvent.change(screen.getByRole('combobox', { name: 'Размер текста' }), {
        target: { value: 'relaxed' },
      });
      fireEvent.change(screen.getByRole('combobox', { name: 'Интерлиньяж' }), {
        target: { value: 'relaxed' },
      });
      fireEvent.change(screen.getByRole('combobox', { name: 'Ширина текста' }), {
        target: { value: 'wide' },
      });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(readingSurface).toHaveAttribute('data-reader-font-family', 'sans');
      expect(readingSurface).toHaveAttribute('data-reader-text-scale', 'relaxed');
      expect(readingSurface).toHaveAttribute('data-reader-line-height', 'relaxed');
      expect(readingSurface).toHaveAttribute('data-reader-content-width', 'wide');
    });

    expect(screen.getByDisplayValue('зона')).toBeInTheDocument();
    expect(screen.getByText('1 из 3 совпадений')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Место про зону/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(saveReaderState).toHaveBeenLastCalledWith(
        'item-1',
        expect.objectContaining({
          view_preferences: expect.objectContaining({
            saved_places: expect.arrayContaining([
              expect.objectContaining({
                label: 'Место про зону',
              }),
            ]),
            reader_preferences_v1: expect.objectContaining({
              theme: 'dark',
              font_family: 'sans',
              text_scale: 'relaxed',
              line_height: 'relaxed',
              content_width: 'wide',
            }),
          }),
        }),
      );
    });
  });

  it('seeds first-open reader preferences from the latest personal defaults when the current book has no saved state', async () => {
    getLatestReaderPreferenceSeed.mockResolvedValue({
      theme: 'sepia',
      font_family: 'sans',
      text_scale: 'compact',
      line_height: 'relaxed',
      content_width: 'wide',
    });
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'plain-text',
      reader_status: 'fallback',
      source_file_id: 'file-1',
      source_format: 'txt',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/plain',
        text: 'The road to the zone was quiet.',
        char_count: 31,
        language: 'en',
        extraction_method: 'plain-text',
      },
      chapters: [],
      personal_copy: null,
      status_message: null,
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    const readingSurface = document.querySelector('.reader-reading-surface');
    expect(readingSurface).not.toBeNull();
    expect(getLatestReaderPreferenceSeed).toHaveBeenCalledWith('item-1');
    expect(readingSurface).toHaveAttribute('data-reader-theme', 'sepia');
    expect(readingSurface).toHaveAttribute('data-reader-font-family', 'sans');
    expect(readingSurface).toHaveAttribute('data-reader-text-scale', 'compact');
    expect(readingSurface).toHaveAttribute('data-reader-line-height', 'relaxed');
    expect(readingSurface).toHaveAttribute('data-reader-content-width', 'wide');
  });

  it('prefers the current-book preference payload over seeded user defaults on reopen', async () => {
    getLatestReaderPreferenceSeed.mockResolvedValue({
      theme: 'sepia',
      font_family: 'sans',
      text_scale: 'compact',
      line_height: 'relaxed',
      content_width: 'wide',
    });
    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 24,
      current_locator: {
        navigation_mode: 'full-document',
        navigation_label: 'Полный текст',
        paragraph_index: 0,
        char_offset: 0,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      current_place_label: 'Полный текст',
      current_place_hint: '31 знак',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-24T12:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {
        reader_preferences_v1: {
          theme: 'dark',
          font_family: 'serif',
          text_scale: 'relaxed',
          line_height: 'compact',
          content_width: 'narrow',
        },
      },
    });
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'plain-text',
      reader_status: 'fallback',
      source_file_id: 'file-1',
      source_format: 'txt',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/plain',
        text: 'The road to the zone was quiet.',
        char_count: 31,
        language: 'en',
        extraction_method: 'plain-text',
      },
      chapters: [],
      personal_copy: null,
      status_message: null,
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    const readingSurface = document.querySelector('.reader-reading-surface');
    expect(readingSurface).not.toBeNull();

    await waitFor(() => {
      expect(readingSurface).toHaveAttribute('data-reader-theme', 'dark');
      expect(readingSurface).toHaveAttribute('data-reader-font-family', 'serif');
      expect(readingSurface).toHaveAttribute('data-reader-text-scale', 'relaxed');
      expect(readingSurface).toHaveAttribute('data-reader-line-height', 'compact');
      expect(readingSurface).toHaveAttribute('data-reader-content-width', 'narrow');
    });
  });

  it('finds a rich-text phrase that spans inline markup inside one paragraph', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'item-1',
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
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_file_id: 'file-1',
      source_format: 'fb2',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/html',
        text: 'The road to the zone was quiet.',
        html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to <em>the zone</em> was quiet.</p></section>',
        char_count: 1200,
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    await showReaderSearchIfCollapsed();

    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Поиск по книге' }), {
        target: { value: 'to the zone' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Искать' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByText('1 из 1 совпадений')).toBeInTheDocument();
      expect(document.querySelector('.reader-search-match-active')).not.toBeNull();
    });
  });

  it('navigates search results, shows boundary feedback, and jumps from the compact results list', async () => {
    const plainText = [
      'Вступление без нужного слова.',
      'Зона появляется в первом совпадении.',
      'Потом зона возвращается ещё раз.',
      'Наконец, зона остаётся в последнем абзаце.',
    ].join('\n\n');

    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'item-1',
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
          : '1 200 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));

    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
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
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    await showReaderSearchIfCollapsed();

    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Поиск по книге' }), {
        target: { value: 'зона' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Искать' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByText('1 из 3 совпадений')).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Предыдущее совпадение' }));
      await Promise.resolve();
    });

    expect(screen.getByText('Начало списка')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Следующее совпадение' }));
      await Promise.resolve();
    });

    expect(screen.getByText('2 из 3 совпадений')).toBeInTheDocument();
    expect(document.querySelector('.reader-search-match-active')?.textContent).toContain(
      'Потом зона возвращается ещё раз.',
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /3 Наконец/i }));
      await Promise.resolve();
    });

    expect(screen.getByText('3 из 3 совпадений')).toBeInTheDocument();
    expect(document.querySelector('.reader-search-match-active')?.textContent).toContain(
      'Наконец, зона остаётся в последнем абзаце.',
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Следующее совпадение' }));
      await Promise.resolve();
    });

    expect(screen.getByText('Конец списка')).toBeInTheDocument();
  });

  it('scrolls the reader body to the selected search match instead of leaving the container at the wrong position', async () => {
    const plainText = [
      'Вступление без нужного слова.',
      'Зона появляется в первом совпадении.',
      'Потом зона возвращается ещё раз.',
      'Наконец, зона остаётся в последнем абзаце.',
    ].join('\n\n');

    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'item-1',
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
          : '1 200 знаков',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-06T10:00:00Z',
      completed_at: null,
      open_count: 3,
      view_preferences: structuredClone(payload.view_preferences ?? {}),
    }));

    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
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
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    await showReaderSearchIfCollapsed();

    const readerBody = screen.getByRole('article');
    let currentScrollTop = 0;
    Object.defineProperty(readerBody, 'scrollTop', {
      configurable: true,
      get: () => currentScrollTop,
      set: (value: number) => {
        currentScrollTop = value;
      },
    });
    Object.defineProperty(readerBody, 'clientHeight', {
      configurable: true,
      value: 400,
    });
    Object.defineProperty(readerBody, 'scrollHeight', {
      configurable: true,
      value: 1600,
    });
    Object.defineProperty(readerBody, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(100, 500),
    });

    const paragraphBaseOffsets = [20, 420, 820, 1220];
    paragraphBaseOffsets.forEach((baseOffset, index) => {
      const paragraph = document.getElementById(`paragraph-${index}`);
      expect(paragraph).not.toBeNull();

      Object.defineProperty(paragraph, 'getBoundingClientRect', {
        configurable: true,
        value: () => makeRect(100 + baseOffset - currentScrollTop, 160 + baseOffset - currentScrollTop),
      });
    });

    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Поиск по книге' }), {
        target: { value: 'зона' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Искать' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByText('1 из 3 совпадений')).toBeInTheDocument();
      expect(currentScrollTop).toBe(420);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /3 Наконец/i }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByText('3 из 3 совпадений')).toBeInTheDocument();
      expect(currentScrollTop).toBe(1200);
    });
  });

  it('supports normal-mode page controls and reconciles page status after manual scroll', async () => {
    const plainText = ['А'.repeat(900), 'Б'.repeat(900), 'В'.repeat(900), 'Г'.repeat(900)].join(
      '\n\n',
    );

    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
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
      content_item_id: 'item-1',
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
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(screen.getAllByText('Страница 1 из 2 · 0%').length).toBeGreaterThan(0);
    expect(screen.queryByText('Прогресс 0%')).not.toBeInTheDocument();
    expect(screen.getByText('← → · PgUp / PgDn')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Предыдущая страница' })).toHaveAttribute(
      'aria-keyshortcuts',
      'ArrowLeft PageUp',
    );
    expect(screen.getByRole('button', { name: 'Следующая страница' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Следующая страница' })).toHaveAttribute(
      'aria-keyshortcuts',
      'ArrowRight PageDown',
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Следующая страница' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
      expect(screen.queryByText('Прогресс 50%')).not.toBeInTheDocument();
    });

    expect(saveReaderState).toHaveBeenCalledWith(
      'item-1',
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

    const readerBody = screen.getByRole('article');
    Object.defineProperty(readerBody, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(0, 520),
    });
    Object.defineProperty(readerBody, 'scrollTop', {
      configurable: true,
      writable: true,
      value: 0,
    });

    const paragraphRects = [
      makeRect(20, 320),
      makeRect(340, 640),
      makeRect(660, 960),
      makeRect(980, 1280),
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
      expect(screen.getAllByText('Страница 1 из 2 · 0%').length).toBeGreaterThan(0);
      expect(screen.queryByText('Прогресс 0%')).not.toBeInTheDocument();
    });
  });

  it('does not render a redundant resume banner when already restored to the saved place', async () => {
    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 42,
      current_locator: {
        anchor_id: 'fb2-section-1',
        navigation_mode: 'chapters',
      },
      current_place_label: 'Chapter 1',
      current_place_hint: 'Раздел 1',
      has_meaningful_progress: true,
      first_opened_at: null,
      last_opened_at: '2026-04-05T09:00:00Z',
      completed_at: null,
      open_count: 2,
      view_preferences: {},
    });
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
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
        html: '<section id="fb2-section-1" class="fb2-section"><h2 class="fb2-title">Chapter 1</h2><p>The road to the zone was quiet.</p></section>',
        char_count: 75,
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(screen.queryByRole('heading', { name: 'Вы остановились здесь' })).not.toBeInTheDocument();
    expect(
      screen.queryByText('Сейчас вы на последнем сохранённом месте чтения.'),
    ).not.toBeInTheDocument();
    expect(saveReaderState).not.toHaveBeenCalled();
  });

  it('keeps catalog author filter in reader back links', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_file_id: 'file-1',
      source_format: 'fb2',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/html',
        text: 'The road to the zone was quiet.',
        html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section>',
        char_count: 29,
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
        searchParams: Promise.resolve({
          catalog: '/catalog?author=Arkady+Strugatsky&series=Noon&view=comfortable',
        }),
      }),
    );

    expect(screen.getByRole('link', { name: '← К карточке' })).toHaveAttribute(
      'href',
      '/items/item-1?catalog=%2Fcatalog%3Fauthor%3DArkady%2BStrugatsky%26series%3DNoon%26view%3Dcomfortable',
    );
    expect(screen.getByRole('link', { name: 'К каталогу' })).toHaveAttribute(
      'href',
      '/catalog?author=Arkady+Strugatsky&series=Noon&view=comfortable',
    );
    expect(
      screen.queryByLabelText('Контекст возврата в каталог недоступен'),
    ).not.toBeInTheDocument();
    expect(requireAuthenticatedUser).toHaveBeenCalledWith(
      '/items/item-1/read?catalog=%2Fcatalog%3Fauthor%3DArkady%2BStrugatsky%26series%3DNoon%26view%3Dcomfortable',
    );
  });

  it('explains catalog fallback when reader was opened without catalog context', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_file_id: 'file-1',
      source_format: 'fb2',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/html',
        text: 'The road to the zone was quiet.',
        html: '<section id="fb2-section-1"><h2>Chapter 1</h2><p>The road to the zone was quiet.</p></section>',
        char_count: 29,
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(screen.getByRole('link', { name: 'К каталогу' })).toHaveAttribute('href', '/catalog');
    expect(screen.getByLabelText('Контекст возврата в каталог недоступен')).toHaveAttribute(
      'title',
      'Для этой ссылки не сохранён прошлый фильтр каталога, поэтому возврат откроет общий каталог.',
    );
  });

  it('tracks window scroll on tablet viewport and preserves reading paragraph across Zen mode transitions', async () => {
    const plainText = ['А'.repeat(900), 'Б'.repeat(900), 'В'.repeat(900), 'Г'.repeat(900)].join(
      '\n\n',
    );
    const originalScrollTo = window.scrollTo;
    const scrollToSpy = vi.fn();
    Object.defineProperty(window, 'scrollTo', { configurable: true, value: scrollToSpy });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 1200 });

    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Tablet Book',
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
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'item-1',
      content_item_title: 'Tablet Book',
      progress_percent: payload.progress_percent,
      current_locator: payload.current_locator,
      current_place_label: 'Полный текст',
      current_place_hint: null,
      has_meaningful_progress: true,
      first_opened_at: '2026-04-06T10:00:00Z',
      last_opened_at: '2026-04-06T10:05:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: payload.view_preferences ?? {},
    }));

    try {
      await renderReaderPage(
        await ContentItemReaderPage({
          params: Promise.resolve({ id: 'item-1' }),
        }),
      );

      const readerBody = screen.getByRole('article');
      Object.defineProperty(readerBody, 'clientHeight', { configurable: true, value: 4000 });
      Object.defineProperty(readerBody, 'scrollHeight', { configurable: true, value: 4000 });
      Object.defineProperty(readerBody, 'getBoundingClientRect', {
        configurable: true,
        value: () => makeRect(-1200, 2800),
      });

      const paragraphTops = [-1000, -400, 120, 620];
      paragraphTops.forEach((top, index) => {
        const paragraph = document.getElementById(`paragraph-${index}`);
        expect(paragraph).not.toBeNull();
        Object.defineProperty(paragraph, 'getBoundingClientRect', {
          configurable: true,
          value: () => makeRect(top, top + 200),
        });
      });

      await act(async () => {
        fireEvent.scroll(window);
        await Promise.resolve();
      });

      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
        await Promise.resolve();
      });

      expect(screen.getByRole('dialog', { name: 'Дзен-режим чтения' })).toBeInTheDocument();
      expect(screen.getByText('Страница 2 из 2 · 50%')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Вернуться к обычному режиму' }));
        await Promise.resolve();
      });

      expect(screen.queryByRole('dialog', { name: 'Дзен-режим чтения' })).not.toBeInTheDocument();
      expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(window, 'scrollTo', { configurable: true, value: originalScrollTo });
    }
  });

  it('saves precise paragraph coordinates for marked places and navigates back without page reload', async () => {
    const plainText = ['А'.repeat(900), 'Б'.repeat(900), 'В'.repeat(900), 'Г'.repeat(900)].join(
      '\n\n',
    );
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Bookmark Book',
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
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'item-1',
      content_item_title: 'Bookmark Book',
      progress_percent: payload.progress_percent,
      current_locator: payload.current_locator,
      current_place_label: 'Полный текст',
      current_place_hint: null,
      has_meaningful_progress: true,
      first_opened_at: '2026-04-06T10:00:00Z',
      last_opened_at: '2026-04-06T10:05:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: payload.view_preferences ?? {},
    }));

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Следующая страница' }));
      await Promise.resolve();
    });

    expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Отметить текущее место' }));
      await Promise.resolve();
    });

    const lastPayload = saveReaderState.mock.calls.at(-1)?.[1];
    expect(lastPayload?.view_preferences?.saved_places?.[0]).toEqual(
      expect.objectContaining({
        paragraph_index: 2,
        char_offset: 1800,
      }),
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Предыдущая страница' }));
      await Promise.resolve();
    });
    expect(screen.getAllByText('Страница 1 из 2 · 0%').length).toBeGreaterThan(0);

    const savedPlaceLink = screen.getByRole('link', { name: /Полный текст/i });
    await act(async () => {
      fireEvent.click(savedPlaceLink);
      await Promise.resolve();
    });

    expect(screen.getAllByText('Страница 2 из 2 · 50%').length).toBeGreaterThan(0);
  });

  it('recovers selection popover after touch pointercancel and preserves selection when clicking popover actions', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Touch Selection Book',
      reader_type: 'plain-text',
      reader_status: 'fallback',
      source_file_id: 'file-1',
      source_format: 'txt',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/plain',
        text: 'The road to the zone was quiet and long.',
        char_count: 40,
        language: 'en',
        extraction_method: 'plain-text',
      },
      chapters: [],
      personal_copy: null,
      status_message: null,
    });
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'item-1',
      content_item_title: 'Touch Selection Book',
      progress_percent: payload.progress_percent,
      current_locator: payload.current_locator,
      current_place_label: 'Полный текст',
      current_place_hint: null,
      has_meaningful_progress: true,
      first_opened_at: '2026-04-06T10:00:00Z',
      last_opened_at: '2026-04-06T10:05:00Z',
      completed_at: null,
      open_count: 1,
      view_preferences: payload.view_preferences ?? {},
    }));

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    const paragraph = document.getElementById('paragraph-0');
    expect(paragraph?.firstChild).not.toBeNull();
    const textNode = paragraph!.firstChild as Text;

    const range = document.createRange();
    range.setStart(textNode, 4);
    range.setEnd(textNode, 24);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    await act(async () => {
      fireEvent.pointerDown(screen.getByRole('article'), { pointerType: 'mouse' });
      fireEvent(window, new Event('pointercancel'));
      fireEvent(document, new Event('selectionchange'));
      await Promise.resolve();
    });

    const popover = screen.getByRole('dialog', { name: 'Действия для выделения' });
    expect(popover).toBeInTheDocument();

    const saveButton = screen.getByRole('button', { name: 'Сохранить пометку' });
    await act(async () => {
      fireEvent.pointerDown(saveButton, { pointerType: 'touch' });
      fireEvent.click(saveButton);
      await Promise.resolve();
    });

    const lastPayload = saveReaderState.mock.calls.at(-1)?.[1];
    expect(lastPayload?.view_preferences?.saved_places?.[0]).toEqual(
      expect.objectContaining({
        label: 'road to the zone was',
        paragraph_index: 0,
      }),
    );
  });
});
