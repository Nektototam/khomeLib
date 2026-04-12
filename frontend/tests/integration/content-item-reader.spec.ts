import { act, render, screen } from '@testing-library/react';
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
