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

const { saveReaderState, deletePersonalCopy, getReaderState } = vi.hoisted(() => ({
  saveReaderState: vi.fn(),
  deletePersonalCopy: vi.fn(),
  getReaderState: vi.fn(),
}));

vi.mock('@/lib/server/reader', () => ({
  getContentItemReaderForSession,
}));

vi.mock('@/lib/server/session', () => ({
  requireAuthenticatedUser,
}));

vi.mock('@/lib/api/personalization', () => ({
  saveReaderState,
  deletePersonalCopy,
  getReaderState,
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
  });

  afterEach(() => {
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
    expect(screen.getByText('reader')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Chapter 1/i })).toHaveLength(1);
    expect(screen.getByRole('article')).toHaveTextContent('The road to the zone was quiet.');
    expect(screen.getByRole('link', { name: 'Спросить о книге в Ликее' })).toHaveAttribute(
      'href',
      '/lyceum?mode=book&contentItemId=item-1&title=Roadside+Picnic',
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

    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Поиск по книге' }), {
        target: { value: 'зона' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Искать' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByText('Совпадений нет')).toBeInTheDocument();
      expect(screen.getByText('Страница 1 из 1 · 0%')).toBeInTheDocument();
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

    expect(screen.getByText('Страница 1 из 2 · 0%')).toBeInTheDocument();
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
      expect(screen.getByText('Страница 2 из 2 · 50%')).toBeInTheDocument();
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
      expect(screen.getByText('Страница 1 из 2 · 0%')).toBeInTheDocument();
      expect(screen.queryByText('Прогресс 0%')).not.toBeInTheDocument();
    });
  });

  it('renders a resume banner when a meaningful saved place exists', async () => {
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

    expect(screen.getByRole('heading', { name: 'Вы остановились здесь' })).toBeInTheDocument();
    expect(
      screen.getByText('Сейчас вы на последнем сохранённом месте чтения.'),
    ).toBeInTheDocument();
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
});
