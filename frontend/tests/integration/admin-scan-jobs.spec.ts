import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { listScanJobs, listStorageRoots, getScanJob, getStorageRootStats } = vi.hoisted(() => ({
  listScanJobs: vi.fn(),
  listStorageRoots: vi.fn(),
  getScanJob: vi.fn(),
  getStorageRootStats: vi.fn(),
}));

vi.mock('@/lib/server/admin', () => ({
  listScanJobs,
  listStorageRoots,
  getScanJob,
  getStorageRootStats,
}));

import AdminScanJobsPage from '@/app/admin/scan-jobs/page';
import AdminScanJobDetailPage from '@/app/admin/scan-jobs/[id]/page';

describe('admin scan jobs flow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-03T14:01:00Z'));
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('renders scan jobs list with filters, persistent catalog summary, and detail links', async () => {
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
          requested_action: null,
          requested_action_at: null,
        },
      ],
      total: 2,
      limit: 1,
      offset: 0,
    });
    getStorageRootStats.mockResolvedValue({
      storage_root_id: 'root-1',
      files_count: 0,
      books_count: 11134,
      documents_count: 12,
      parse_errors_count: 0,
      last_scan_at: '2026-04-03T12:45:00Z',
    });

    render(
      await AdminScanJobsPage({
        searchParams: Promise.resolve({ status: 'completed', storage_root_id: 'root-1' }),
      }),
    );

    expect(screen.getByRole('heading', { name: 'Корпус и persistent ingest' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Единиц хранения в каталоге по текущему scope. Это persistent-метрика, а не сумма по истории job.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/11\s*146/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Прогресс по видимым job' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'История scan jobs' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Фильтры scan jobs' })).toBeInTheDocument();
    expect(screen.getByText('Live scan jobs')).toBeInTheDocument();
    expect(screen.getAllByText('Main NAS Library')).toHaveLength(2);
    expect(screen.getByText('файлы 12 · карточки 4 · тексты 3')).toBeInTheDocument();
    expect(screen.getByText('Страница 1 из 2 · всего 2 задания')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Дальше' })).toHaveAttribute(
      'href',
      '/admin/scan-jobs?status=completed&storage_root_id=root-1&offset=1&limit=1',
    );
    expect(screen.getByRole('link', { name: 'job-1' })).toHaveAttribute(
      'href',
      '/admin/scan-jobs/job-1',
    );
    expect(screen.getByRole('button', { name: 'Удалить' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Очистить terminal history' })).toBeInTheDocument();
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
        contentFilesCreated: 2,
        contentFilesUpdated: 1,
        contentFilesSkipped: 7,
        contentFilesMarkedMissing: 1,
        contentItemsMarkedDeleted: 1,
        contentItemsRestored: 1,
      },
      requested_action: null,
      requested_action_at: null,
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
    expect(screen.getByRole('heading', { name: 'Прогресс scan и парсинга' })).toBeInTheDocument();
    expect(screen.getAllByText('Main NAS Library').length).toBeGreaterThan(0);
    expect(
      screen
        .getAllByRole('button', { name: 'Пауза' })
        .some((button) => button.getAttribute('type') === 'submit'),
    ).toBe(true);
    expect(screen.getByRole('button', { name: 'Отменить' })).toBeInTheDocument();
    expect(screen.getByText('Файлов обработано')).toBeInTheDocument();
    expect(screen.getByText('Текстов извлечено')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Что произошло в этом проходе' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Пропущено без изменений')).toBeInTheDocument();
    expect(screen.getByText('Файлов помечено missing')).toBeInTheDocument();
    expect(screen.getByText('Карточек восстановлено')).toBeInTheDocument();
    const statsSection = screen
      .getByRole('heading', { name: 'Статистика выполнения' })
      .closest('section');
    expect(statsSection).not.toBeNull();
    expect(within(statsSection as HTMLElement).getByText('filesDiscovered')).toBeInTheDocument();
    expect(within(statsSection as HTMLElement).getByText('5')).toBeInTheDocument();
    expect(screen.getByText('ждём первый checkpoint')).toBeInTheDocument();
  });

  it('shows worker health diagnostics and warns that visible job progress is not corpus size', async () => {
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
          id: 'job-2',
          storage_root_id: 'root-1',
          job_type: 'scan',
          mode: 'incremental',
          status: 'running',
          started_at: '2026-04-03T14:00:00Z',
          finished_at: null,
          stats: {
            filesDiscovered: 12,
            textsExtracted: 3,
            contentFilesCreated: 2,
            contentFilesUpdated: 1,
            contentFilesSkipped: 8,
            contentFilesMarkedMissing: 1,
            contentItemsMarkedDeleted: 1,
            contentItemsRestored: 1,
            lastProgressAtTs: Math.floor(new Date('2026-04-03T14:00:50Z').getTime() / 1000),
          },
          requested_action: null,
          requested_action_at: null,
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    });
    getStorageRootStats.mockResolvedValue({
      storage_root_id: 'root-1',
      files_count: 0,
      books_count: 24,
      documents_count: 2,
      parse_errors_count: 0,
      last_scan_at: '2026-04-03T13:59:00Z',
    });

    render(
      await AdminScanJobsPage({
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getAllByText('worker активен').length).toBeGreaterThan(0);
    expect(screen.getByText('У 1 running job недавно был свежий checkpoint.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Итог incremental-прохода' })).toBeInTheDocument();
    expect(screen.getByText('Пропущено без изменений')).toBeInTheDocument();
    expect(screen.getByText('Файлов помечено missing')).toBeInTheDocument();
    expect(screen.getByText('Карточек скрыто из корпуса')).toBeInTheDocument();
    expect(screen.getByText('Карточек восстановлено')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Блок показывает только сумму счётчиков по job из текущей видимой выборки. После archive/delete terminal history эти цифры могут уменьшаться, даже если persistent корпус уже сохранён.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/worker активен/i).length).toBeGreaterThan(1);
    expect(screen.getByText(/new 2/i)).toBeInTheDocument();
    expect(screen.getByText(/updated 1/i)).toBeInTheDocument();
  });

  it('renders failure context for errored scan job detail', async () => {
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
      id: 'job-error-1',
      storage_root_id: 'root-1',
      job_type: 'scan',
      mode: 'incremental',
      status: 'error',
      started_at: '2026-04-02T10:00:00Z',
      finished_at: '2026-04-02T10:09:00Z',
      stats: {
        filesDiscovered: 9100,
        lastProgressAtTs: Math.floor(new Date('2026-04-02T10:08:15Z').getTime() / 1000),
        errorReason: 'staleHeartbeatExpired',
        errorStage: 'admin-health-reconcile',
        errorMessage: 'Worker stopped refreshing scan job checkpoints within the stale window.',
        lastCompletedRelativePath: 'batch-042/sample.fb2',
      },
      requested_action: null,
      requested_action_at: null,
    });

    render(
      await AdminScanJobDetailPage({
        params: Promise.resolve({ id: 'job-error-1' }),
        searchParams: Promise.resolve({}),
      }),
    );

    const failureSection = screen
      .getByRole('heading', { name: 'Причина ошибки' })
      .closest('section');
    expect(failureSection).not.toBeNull();
    expect(
      within(failureSection as HTMLElement).getByText('worker перестал обновлять checkpoint'),
    ).toBeInTheDocument();
    expect(
      within(failureSection as HTMLElement).getByText('admin-health-reconcile'),
    ).toBeInTheDocument();
    expect(
      within(failureSection as HTMLElement).getByText(
        'Worker stopped refreshing scan job checkpoints within the stale window.',
      ),
    ).toBeInTheDocument();
    expect(
      within(failureSection as HTMLElement).getByText('batch-042/sample.fb2'),
    ).toBeInTheDocument();
  });
});
