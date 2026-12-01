import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listIngestEvents } = vi.hoisted(() => ({
  listIngestEvents: vi.fn(),
}));

vi.mock('@/lib/server/admin', () => ({
  listIngestEvents,
}));

vi.mock('@/lib/server/session', () => ({
  requireAdminUser: vi.fn().mockResolvedValue({
    id: 'admin-1',
    username: 'admin',
    is_admin: true,
    is_active: true,
    last_login_at: null,
  }),
}));

import AdminIngestEventsPage from '@/app/admin/ingest-events/page';

describe('admin ingest events flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders ingest events filters and payload preview', async () => {
    listIngestEvents.mockResolvedValue({
      items: [
        {
          id: 'event-1',
          content_file_id: 'file-1',
          event_type: 'parse',
          status: 'error',
          payload_json: { reason: 'bad zip member', retryable: false },
          created_at: '2026-04-02T10:05:00Z',
        },
      ],
      total: 2,
      limit: 1,
      offset: 0,
    });

    render(
      await AdminIngestEventsPage({
        searchParams: Promise.resolve({ status: 'error', content_file_id: 'file-1' }),
      }),
    );

    expect(screen.getByRole('heading', { name: 'Фильтры ingest events' })).toBeInTheDocument();
    expect(screen.getByText('Автообновление')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'История ingest events' })).toBeInTheDocument();
    expect(screen.getByText('parse')).toBeInTheDocument();
    expect(screen.getByText(/bad zip member/)).toBeInTheDocument();
    expect(screen.getByText('Страница 1 из 2 · всего 2 события')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Дальше' })).toHaveAttribute(
      'href',
      '/admin/ingest-events?status=error&content_file_id=file-1&offset=1&limit=1',
    );
    expect(screen.getByDisplayValue('file-1')).toBeInTheDocument();
  });
});
