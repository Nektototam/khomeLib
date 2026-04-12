import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { searchPersonalFullText, requireAuthenticatedUser } = vi.hoisted(() => ({
  searchPersonalFullText: vi.fn(),
  requireAuthenticatedUser: vi.fn(),
}));

vi.mock('@/lib/server/personalization', () => ({
  searchPersonalFullText,
}));

vi.mock('@/lib/server/session', () => ({
  requireAuthenticatedUser,
}));

import PersonalSearchPage from '@/app/me/search/page';

describe('personal library search page', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders personal full-text hits and scope markers', async () => {
    requireAuthenticatedUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    searchPersonalFullText.mockResolvedValue({
      query: 'quiet road',
      total: 1,
      limit: 20,
      offset: 0,
      search_scope: 'personal-full-text',
      items: [
        {
          content_item_id: 'item-1',
          content_item_title: 'Roadside Picnic',
          snippet: '…The quiet road to the Zone was empty…',
          match_count: 2,
          locator: { segmentIndex: 0 },
          storage_scope: 'user-library',
          source: 'personal-full-text',
          availability_status: 'ready',
        },
      ],
    });

    render(
      await PersonalSearchPage({
        searchParams: Promise.resolve({ q: 'quiet road' }),
      }),
    );

    expect(requireAuthenticatedUser).toHaveBeenCalledWith('/me/search');
    expect(searchPersonalFullText).toHaveBeenCalledWith({
      query: 'quiet road',
      limit: 20,
      offset: 0,
    });
    expect(
      screen.getByRole('heading', { name: 'Полнотекстовый поиск в личной библиотеке' }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 совпадений')).toBeInTheDocument();
    expect(screen.getByText('personal-full-text')).toBeInTheDocument();
    expect(screen.getByText('Roadside Picnic')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Читать' })).toHaveAttribute(
      'href',
      '/items/item-1/read',
    );
  });

  it('shows the handoff guidance before a query is entered', async () => {
    requireAuthenticatedUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });

    render(
      await PersonalSearchPage({
        searchParams: Promise.resolve({}),
      }),
    );

    expect(searchPersonalFullText).not.toHaveBeenCalled();
    expect(screen.getByText(/Сначала добавьте или откройте книгу/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Перейти в каталог' })).toHaveAttribute(
      'href',
      '/catalog',
    );
  });
});
