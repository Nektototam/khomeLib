import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { getStorageRoot, getStorageRootStats } = vi.hoisted(() => ({
  getStorageRoot: vi.fn(),
  getStorageRootStats: vi.fn(),
}));

vi.mock('@/lib/server/admin', () => ({
  getStorageRoot,
  getStorageRootStats,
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
  startScanAction: vi.fn(),
  updateStorageRootAction: vi.fn(),
}));

import AdminStorageRootDetailPage from '@/app/admin/storage-roots/[id]/page';

describe('admin storage root detail flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders storage root summary, stats and edit form', async () => {
    getStorageRoot.mockResolvedValue({
      id: 'root-1',
      name: 'Main NAS Library',
      source_type: 'nas',
      root_path: 'Z:\\fb2.Flibusta.Net\\',
      is_enabled: true,
      scan_mode: 'manual',
      trust_level: 'high',
      priority: 100,
      last_scan_at: '2026-04-02T10:00:00Z',
    });
    getStorageRootStats.mockResolvedValue({
      storage_root_id: 'root-1',
      files_count: 0,
      books_count: 152,
      documents_count: 7,
      parse_errors_count: 2,
      last_scan_at: '2026-04-02T10:00:00Z',
    });

    const { container } = render(
      await AdminStorageRootDetailPage({
        params: Promise.resolve({ id: 'root-1' }),
        searchParams: Promise.resolve({ updated: '1' }),
      }),
    );

    expect(screen.getByText('Настройки сохранены')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Main NAS Library' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Сводка по источнику' })).toBeInTheDocument();
    expect(screen.getByText('152')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить настройки' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Запустить досканирование' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Запустить полное сканирование' })).toBeInTheDocument();
    const rootPathInput = container.querySelector('input[name="root_path"]');
    expect(rootPathInput).not.toBeNull();
    expect(rootPathInput).toHaveValue('Z:\\fb2.Flibusta.Net\\');
    expect(rootPathInput).not.toHaveAttribute('readonly');
  });
});
