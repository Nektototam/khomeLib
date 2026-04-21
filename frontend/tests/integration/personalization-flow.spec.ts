import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/client';

const { requireAuthenticatedUser } = vi.hoisted(() => ({
  requireAuthenticatedUser: vi.fn(),
}));

const { getPersonalContext } = vi.hoisted(() => ({
  getPersonalContext: vi.fn(),
}));

const { saveReaderState, deletePersonalCopy, getReaderState } = vi.hoisted(() => ({
  saveReaderState: vi.fn(),
  deletePersonalCopy: vi.fn(),
  getReaderState: vi.fn(),
}));

vi.mock('@/lib/server/session', () => ({
  requireAuthenticatedUser,
}));

vi.mock('@/lib/server/personalization', () => ({
  getPersonalContext,
}));

vi.mock('@/lib/api/personalization', () => ({
  saveReaderState,
  deletePersonalCopy,
  getReaderState,
}));

import MePage from '@/app/me/page';
import { ReaderView } from '@/components/reader/reader-view';

describe('personalization flow', () => {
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

  it('persists a meaningful chapter move and shows the saved resume context', async () => {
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

    expect(screen.getByRole('heading', { name: 'Вы остановились здесь' })).toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: 'Вернуться к обычному режиму' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Разделы' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Показать пометки' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Пометки' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Вернуться к обычному режиму' }));
      await Promise.resolve();
    });

    expect(screen.queryByRole('dialog', { name: 'Дзен-режим чтения' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Разделы' })).toBeInTheDocument();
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
    expect(within(zenDialog).queryByRole('heading', { name: 'Пометки' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Показать пометки' }));
      await Promise.resolve();
    });

    expect(within(zenDialog).getByRole('heading', { name: 'Пометки' })).toBeInTheDocument();
    expect(within(zenDialog).getByRole('link', { name: /road to the zone/i })).toBeInTheDocument();
    expect(within(zenDialog).getByRole('button', { name: 'Скрыть пометки' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(zenDialog).getByRole('button', { name: 'Скрыть пометки' }));
      await Promise.resolve();
    });

    expect(within(zenDialog).queryByRole('heading', { name: 'Пометки' })).not.toBeInTheDocument();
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

  it('repositions zen mode at the saved chapter instead of restarting from the top', async () => {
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
      expect(screen.getByText('Прогресс 50%')).toBeInTheDocument();
      expect(screen.getAllByText('Chapter 2').length).toBeGreaterThan(0);
    });

    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });

    try {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Дзен-режим' }));
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
      });
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        value: originalScrollIntoView,
      });
    }
  });

  it('offers the same current-place mark action inside zen mode and keeps the mark after returning', async () => {
    getReaderState.mockRejectedValue(new ApiError(404, 'Reader state not found.'));
    saveReaderState.mockImplementation(async (_contentItemId, payload) => ({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: payload.progress_percent,
      current_locator: JSON.parse(JSON.stringify(payload.current_locator)),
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
      view_preferences: JSON.parse(JSON.stringify(payload.view_preferences ?? {})),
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

    const savedPlacesSection = screen.getByRole('heading', { name: 'Пометки' }).closest('section');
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
      current_locator: JSON.parse(JSON.stringify(payload.current_locator)),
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
      view_preferences: JSON.parse(JSON.stringify(payload.view_preferences ?? {})),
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

    const savedPlacesSection = screen.getByRole('heading', { name: 'Пометки' }).closest('section');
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

    expect(screen.getByRole('heading', { name: 'Пометки' })).toBeInTheDocument();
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

    expect(within(zenDialog).getByRole('heading', { name: 'Пометки' })).toBeInTheDocument();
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

    const savedPlacesSection = screen.getByRole('heading', { name: 'Пометки' }).closest('section');
    expect(savedPlacesSection).not.toBeNull();
    expect(
      await within(savedPlacesSection as HTMLElement).findByRole('link', { name: /Chapter 1/i }),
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
