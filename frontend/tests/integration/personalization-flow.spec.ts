import { act, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { requireAuthenticatedUser } = vi.hoisted(() => ({
  requireAuthenticatedUser: vi.fn(),
}));

const { getPersonalContext } = vi.hoisted(() => ({
  getPersonalContext: vi.fn(),
}));

const { saveReaderState, deletePersonalCopy } = vi.hoisted(() => ({
  saveReaderState: vi.fn(),
  deletePersonalCopy: vi.fn(),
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

  it('syncs a generic locator to the personalization API for authenticated users', async () => {
    saveReaderState.mockResolvedValue({
      content_item_id: 'book-1',
      content_item_title: 'Roadside Picnic',
      progress_percent: 0,
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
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

    expect(saveReaderState).toHaveBeenCalledWith(
      'book-1',
      expect.objectContaining({
        current_locator: expect.objectContaining({
          anchor_id: 'fb2-section-1',
          navigation_mode: 'chapters',
        }),
      }),
    );
  });
});
