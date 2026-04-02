import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listScanJobs, listStorageRoots, getScanJob } = vi.hoisted(() => ({
  listScanJobs: vi.fn(),
  listStorageRoots: vi.fn(),
  getScanJob: vi.fn(),
}));

vi.mock('@/lib/api/admin', () => ({
  listScanJobs,
  listStorageRoots,
  getScanJob,
}));

import AdminScanJobsPage from '@/app/admin/scan-jobs/page';
import AdminScanJobDetailPage from '@/app/admin/scan-jobs/[id]/page';

describe('admin scan jobs flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders scan jobs list with filters and detail links', async () => {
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
      ],
      total: 1,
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
          status: 'completed',
          started_at: '2026-04-02T10:00:00Z',
          finished_at: '2026-04-02T10:03:00Z',
          stats: {
            filesDiscovered: 12,
            contentItemsCreated: 4,
            textsExtracted: 3,
          },
        },
      ],
      total: 2,
      limit: 1,
      offset: 0,
    });

    render(
      await AdminScanJobsPage({
        searchParams: Promise.resolve({ status: 'completed', storage_root_id: 'root-1' }),
      }),
    );

    expect(screen.getByRole('heading', { name: 'Фильтры scan jobs' })).toBeInTheDocument();
    expect(screen.getByText('Live scan jobs')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'История scan jobs' })).toBeInTheDocument();
    expect(screen.getAllByText('Main NAS Library')).toHaveLength(2);
    expect(screen.getByText('files: 12 · items: 4 · texts: 3')).toBeInTheDocument();
    expect(screen.getByText('Страница 1 из 2 · всего 2 записей')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Дальше' })).toHaveAttribute(
      'href',
      '/admin/scan-jobs?status=completed&storage_root_id=root-1&offset=1&limit=1',
    );
    expect(screen.getByRole('link', { name: 'job-1' })).toHaveAttribute(
      'href',
      '/admin/scan-jobs/job-1',
    );
  });

  it('renders scan job detail stats and queued notice', async () => {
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
      ],
      total: 1,
      limit: 100,
      offset: 0,
    });
    getScanJob.mockResolvedValue({
      id: 'job-1',
      storage_root_id: 'root-1',
      job_type: 'scan',
      mode: 'incremental',
      status: 'running',
      started_at: '2026-04-02T10:00:00Z',
      finished_at: null,
      stats: {
        requestedStorageRoots: 1,
        filesDiscovered: 5,
        contentItemsCreated: 2,
      },
    });

    render(
      await AdminScanJobDetailPage({
        params: Promise.resolve({ id: 'job-1' }),
        searchParams: Promise.resolve({ queued: '1' }),
      }),
    );

    expect(screen.getByText('Scan job поставлен в очередь')).toBeInTheDocument();
  expect(screen.getByText('Live scan job')).toBeInTheDocument();
  expect(screen.getByText('Job ещё выполняется')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'job-1' })).toBeInTheDocument();
    expect(screen.getByText('Main NAS Library')).toBeInTheDocument();
    const statsSection = screen.getByRole('heading', { name: 'Статистика выполнения' }).closest('section');
    expect(statsSection).not.toBeNull();
    expect(within(statsSection as HTMLElement).getByText('filesDiscovered')).toBeInTheDocument();
    expect(within(statsSection as HTMLElement).getByText('5')).toBeInTheDocument();
  });
});