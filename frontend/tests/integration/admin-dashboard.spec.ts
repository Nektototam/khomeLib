import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listStorageRoots, listScanJobs, listIngestEvents } = vi.hoisted(() => ({
  listStorageRoots: vi.fn(),
  listScanJobs: vi.fn(),
  listIngestEvents: vi.fn(),
}));

vi.mock('@/lib/server/admin', () => ({
  listStorageRoots,
  listScanJobs,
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

vi.mock('@/app/admin/actions', () => ({
  startAllEnabledScanAction: vi.fn(),
}));

import AdminIndexPage from '@/app/admin/page';

describe('admin dashboard flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders summary cards and recent operator activity', async () => {
    listStorageRoots.mockResolvedValue({
      items: [
        {
          id: 'root-1',
          name: 'Main NAS Library',
          source_type: 'nas',
          root_path: 'Z:\\fb2.Flibusta.Net\\',
          is_enabled: true,
          scan_mode: 'manual',
          trust_level: 'high',
          priority: 100,
          last_scan_at: '2026-04-02T10:00:00Z',
        },
        {
          id: 'root-2',
          name: 'Docs',
          source_type: 'documents',
          root_path: 'D:\\Docs\\',
          is_enabled: false,
          scan_mode: 'scheduled',
          trust_level: 'normal',
          priority: 200,
          last_scan_at: null,
        },
      ],
      total: 2,
      limit: 100,
      offset: 0,
    });
    listScanJobs.mockResolvedValue({
      items: [
        {
          id: 'job-1',
          storage_root_id: 'root-1',
          job_type: 'scan',
          mode: 'incremental',
          status: 'running',
          started_at: '2026-04-02T10:00:00Z',
          finished_at: null,
          stats: {},
        },
      ],
      total: 1,
      limit: 5,
      offset: 0,
    });
    listIngestEvents.mockResolvedValue({
      items: [
        {
          id: 'event-1',
          content_file_id: 'file-1',
          event_type: 'parse',
          status: 'error',
          payload_json: { reason: 'bad zip member' },
          created_at: '2026-04-02T10:05:00Z',
        },
      ],
      total: 1,
      limit: 5,
      offset: 0,
    });

    render(await AdminIndexPage());

    expect(screen.getByRole('heading', { name: 'Быстрые действия оператора' })).toBeInTheDocument();
    expect(screen.getByText('Автообновление')).toBeInTheDocument();
    expect(screen.getByText('Оператору нужно внимание')).toBeInTheDocument();
    expect(screen.getByText('источников 2')).toBeInTheDocument();
    expect(screen.getByText('включено 1')).toBeInTheDocument();
    expect(screen.getByText('активных заданий 1')).toBeInTheDocument();
    expect(screen.getByText('ошибок журнала 1')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Досканировать все источники' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Полное сканирование всех источников' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Журнал' })).toHaveAttribute(
      'href',
      '/admin/ingest-events',
    );
  });
});
