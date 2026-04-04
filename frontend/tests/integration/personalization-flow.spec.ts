import { act, render, screen } from '@testing-library/react';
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
});
