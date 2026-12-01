import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listStorageRoots } = vi.hoisted(() => ({
  listStorageRoots: vi.fn(),
}));

vi.mock('@/lib/server/admin', () => ({
  listStorageRoots,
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
  startAllEnabledScanAction: vi.fn(),
  createStorageRootAction: vi.fn(),
  toggleStorageRootEnabledAction: vi.fn(),
}));

import AdminStorageRootsPage from '@/app/admin/storage-roots/page';
import AdminStorageRootNewPage from '@/app/admin/storage-roots/new/page';

describe('admin storage roots flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders storage roots with scan actions and history links', async () => {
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

    render(
      await AdminStorageRootsPage({
        searchParams: Promise.resolve({ created: '1' }),
      }),
    );

    expect(screen.getByText('Источник успешно создан')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Источники и точки сканирования' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Досканировать все источники' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Полное сканирование всех источников' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Подключённые источники' })).toBeInTheDocument();
    expect(screen.getByText('Main NAS Library')).toBeInTheDocument();
    expect(screen.getByText('Z:\\fb2.Flibusta.Net\\')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Досканировать' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Полное сканирование' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выключить' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'История заданий' })).toHaveAttribute(
      'href',
      '/admin/scan-jobs?storage_root_id=root-1',
    );
    expect(screen.getByRole('link', { name: 'Детали' })).toHaveAttribute(
      'href',
      '/admin/storage-roots/root-1',
    );
  });

  it('renders new storage root form with expected fields', async () => {
    const { container } = render(
      await AdminStorageRootNewPage({
        searchParams: Promise.resolve({}),
      }),
    );

    expect(
      screen.getByRole('heading', { name: 'Подключить новый источник', level: 1 }),
    ).toBeInTheDocument();
    expect(container.querySelector('input[name="name"]')).not.toBeNull();
    expect(container.querySelector('select[name="source_type"]')).not.toBeNull();
    expect(container.querySelector('input[name="root_path"]')).not.toBeNull();
    expect(container.querySelector('select[name="scan_mode"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Создать источник' })).toBeInTheDocument();
  });
});
