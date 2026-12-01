import { afterEach, describe, expect, it, vi } from 'vitest';

const { redirectMock, startScanMock, updateUserAccountMock, revalidatePathMock, requireAdminUserMock } =
  vi.hoisted(() => ({
    redirectMock: vi.fn((target: string) => {
      throw new Error(`REDIRECT:${target}`);
    }),
    startScanMock: vi.fn(),
    updateUserAccountMock: vi.fn(),
    revalidatePathMock: vi.fn(),
    requireAdminUserMock: vi.fn().mockResolvedValue({
      id: 'admin-1',
      username: 'admin',
      is_admin: true,
      is_active: true,
      last_login_at: null,
    }),
  }));

vi.mock('next/navigation', () => ({
  redirect: redirectMock,
}));

vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock('@/lib/server/session', () => ({
  requireAdminUser: requireAdminUserMock,
}));

vi.mock('@/lib/server/admin', () => ({
  archiveTerminalScanJobs: vi.fn(),
  cancelScanJob: vi.fn(),
  createStorageRoot: vi.fn(),
  deleteScanJob: vi.fn(),
  pauseScanJob: vi.fn(),
  resumeScanJob: vi.fn(),
  startScan: startScanMock,
  updateUserAccount: updateUserAccountMock,
  updateStorageRoot: vi.fn(),
}));

vi.mock('@/lib/server/logger', () => ({
  logServerError: vi.fn(),
  logServerInfo: vi.fn(),
}));

import {
  startAllEnabledScanAction,
  startScanAction,
  updateAdminUserAction,
} from '@/app/admin/actions';
import { ApiError } from '@/lib/api/client';

function scanForm(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe('admin scan actions', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('redirects to the queued scan job after a successful start', async () => {
    startScanMock.mockResolvedValue({ job_id: 'job-1' });

    await expect(
      startScanAction(
        scanForm({
          storage_root_id: 'root-1',
          mode: 'full',
          return_path: '/admin/storage-roots',
        }),
      ),
    ).rejects.toThrow('REDIRECT:/admin/scan-jobs/job-1?queued=1');

    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/scan-jobs/job-1');
  });

  it('keeps the API error when a single scan cannot be enqueued', async () => {
    startScanMock.mockRejectedValue(new ApiError(409, 'Уже есть активный scan.'));

    await expect(
      startScanAction(
        scanForm({
          storage_root_id: 'root-1',
          return_path: '/admin/storage-roots',
        }),
      ),
    ).rejects.toThrow(
      `REDIRECT:/admin/storage-roots?${new URLSearchParams({ error: 'Уже есть активный scan.' }).toString()}`,
    );
  });

  it('redirects to the queued scan job after starting all enabled sources', async () => {
    startScanMock.mockResolvedValue({ job_id: 'job-2' });

    await expect(
      startAllEnabledScanAction(
        scanForm({
          mode: 'incremental',
          return_path: '/admin',
        }),
      ),
    ).rejects.toThrow('REDIRECT:/admin/scan-jobs/job-2?queued=1');
  });

  it('keeps a generic error when starting all enabled sources fails unexpectedly', async () => {
    startScanMock.mockRejectedValue(new Error('redis down'));

    await expect(
      startAllEnabledScanAction(scanForm({ return_path: '/admin' })),
    ).rejects.toThrow(
      `REDIRECT:/admin?${new URLSearchParams({ error: 'Не удалось запустить scan для всех enabled sources.' }).toString()}`,
    );
  });

  it('requires admin session before executing server actions', async () => {
    requireAdminUserMock.mockRejectedValueOnce(new Error('REDIRECT:/login?return_to=%2Fadmin'));

    await expect(
      updateAdminUserAction(
        scanForm({
          user_id: 'user-1',
          field: 'is_admin',
          value: 'true',
          return_path: '/admin/users',
        }),
      ),
    ).rejects.toThrow('REDIRECT:/login?return_to=%2Fadmin');

    expect(updateUserAccountMock).not.toHaveBeenCalled();
  });

  it('rejects external and non-admin return_path values and preserves query strings on error', async () => {
    startScanMock.mockRejectedValue(new ApiError(409, 'Конфликт'));

    await expect(
      startScanAction(
        scanForm({
          storage_root_id: 'root-1',
          return_path: 'https://evil.example/phish',
        }),
      ),
    ).rejects.toThrow(
      `REDIRECT:/admin/storage-roots?error=${encodeURIComponent('Конфликт')}`,
    );

    await expect(
      startScanAction(
        scanForm({
          storage_root_id: 'root-1',
          return_path: '//evil.example',
        }),
      ),
    ).rejects.toThrow(
      `REDIRECT:/admin/storage-roots?error=${encodeURIComponent('Конфликт')}`,
    );

    await expect(
      startScanAction(
        scanForm({
          storage_root_id: 'root-1',
          return_path: '/catalog',
        }),
      ),
    ).rejects.toThrow(
      `REDIRECT:/admin/storage-roots?error=${encodeURIComponent('Конфликт')}`,
    );

    await expect(
      startScanAction(
        scanForm({
          storage_root_id: 'root-1',
          return_path: '/admin/scan-jobs?status=running',
        }),
      ),
    ).rejects.toThrow(
      `REDIRECT:/admin/scan-jobs?status=running&error=${encodeURIComponent('Конфликт')}`,
    );
  });
});
