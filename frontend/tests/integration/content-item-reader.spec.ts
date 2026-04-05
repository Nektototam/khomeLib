import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getContentItemReaderForSession } = vi.hoisted(() => ({
  getContentItemReaderForSession: vi.fn(),
}));

const { requireAuthenticatedUser } = vi.hoisted(() => ({
  requireAuthenticatedUser: vi.fn(),
}));

const { getCurrentUser, getReaderState, saveReaderState } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getReaderState: vi.fn(),
  saveReaderState: vi.fn(),
}));

vi.mock('@/lib/server/reader', () => ({
  getContentItemReaderForSession,
}));

vi.mock('@/lib/server/session', () => ({
  requireAuthenticatedUser,
}));

vi.mock('@/lib/api/auth', () => ({
  getCurrentUser,
}));

vi.mock('@/lib/api/personalization', () => ({
  getReaderState,
  saveReaderState,
}));

import ContentItemReaderPage from '@/app/items/[id]/read/page';

async function renderReaderPage(element: ReactNode) {
  await act(async () => {
    render(element);
    await Promise.resolve();
  });
}

describe('content item reader smoke flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  beforeEach(() => {
    requireAuthenticatedUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    getCurrentUser.mockResolvedValue(null);
    getReaderState.mockResolvedValue({
      content_item_id: 'item-1',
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
      content_item_id: 'item-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: {},
      first_opened_at: null,
      last_opened_at: null,
      completed_at: null,
      open_count: 0,
      view_preferences: {},
    });
  });

  it('renders rich fb2 content for a text-capable item and forwards query params', async () => {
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
      ],
      personal_copy: {
        storage_scope: 'user-library',
        char_count: 75,
        prepared_segment_count: 40,
        stored_at: '2026-04-05T09:00:00Z',
        last_accessed_at: '2026-04-05T09:05:00Z',
        deletion_supported: true,
      },
      status_message: null,
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
        searchParams: Promise.resolve({ chunk_offset: '0', chunk_limit: '20' }),
      }),
    );

    expect(getContentItemReaderForSession).toHaveBeenCalledWith('item-1', {
      chunkOffset: 0,
      chunkLimit: 20,
    });
    expect(screen.getByRole('heading', { name: 'Roadside Picnic' })).toBeInTheDocument();
    expect(screen.getByText('Reader готов')).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, node) => node?.tagName === 'P' && (node.textContent?.includes('The road to the zone was quiet.') ?? false),
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Red knew better than to trust the silence.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Chapter 1/i })).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Следующая страница →' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Chapter 1/i })[0]).toHaveAttribute('href', '#fb2-section-1');
  });

  it('renders fallback full-text content when chunks are absent', async () => {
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
      chunks: [],
      total_chunks: 0,
      chunk_offset: 0,
      chunk_limit: 20,
      locator_seeds: [],
      chapters: [],
      personal_copy: {
        storage_scope: 'user-library',
        char_count: 29,
        prepared_segment_count: 0,
        stored_at: '2026-04-05T09:00:00Z',
        last_accessed_at: '2026-04-05T09:05:00Z',
        deletion_supported: true,
      },
      status_message: 'Используется личная текстовая копия материала из вашей области чтения.',
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(screen.getByText('Control what you can control.')).toBeInTheDocument();
    expect(screen.queryByText('Следующая страница →')).not.toBeInTheDocument();
  });

  it('renders empty chunk page state for past-the-end offsets', async () => {
    getContentItemReaderForSession.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_file_id: 'file-1',
      source_format: 'fb2',
      has_text: true,
      content_text_id: 'text-1',
      content: null,
      chunks: [],
      total_chunks: 40,
      chunk_offset: 99,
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
    });

    await renderReaderPage(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
        searchParams: Promise.resolve({ chunk_offset: '99', chunk_limit: '20' }),
      }),
    );

    expect(screen.getByText('На этой странице больше нет подготовленного текста.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Предыдущая страница' })).toHaveAttribute(
      'href',
      '/items/item-1/read?chunk_offset=79&chunk_limit=20',
    );
  });
});