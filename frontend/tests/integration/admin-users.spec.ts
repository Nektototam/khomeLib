import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listUsers } = vi.hoisted(() => ({
  listUsers: vi.fn(),
}));

const { requireAdminUser } = vi.hoisted(() => ({
  requireAdminUser: vi.fn(),
}));

vi.mock('@/lib/server/admin', () => ({
  listUsers,
}));

vi.mock('@/lib/server/session', () => ({
  requireAdminUser,
}));

vi.mock('@/app/admin/actions', () => ({
  updateAdminUserAction: vi.fn(),
}));

import AdminUsersPage from '@/app/admin/users/page';

describe('admin users flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders user-management table with role and state actions', async () => {
    requireAdminUser.mockResolvedValue({
      id: 'owner-1',
      username: 'owner',
      is_admin: true,
      is_active: true,
      last_login_at: null,
    });
    listUsers.mockResolvedValue({
      items: [
        {
          id: 'owner-1',
          username: 'owner',
          is_admin: true,
          is_active: true,
          last_login_at: '2026-04-05T08:00:00Z',
        },
        {
          id: 'reader-1',
          username: 'reader',
          is_admin: false,
          is_active: true,
          last_login_at: null,
        },
      ],
      total: 2,
      limit: 100,
      offset: 0,
    });

    render(
      await AdminUsersPage({
        searchParams: Promise.resolve({ updated: '1' }),
      }),
    );

    expect(screen.getByText('Пользователь обновлён')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Управление аккаунтами' })).toBeInTheDocument();
    expect(screen.getByText('owner')).toBeInTheDocument();
    expect(screen.getAllByText('reader').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Снять admin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сделать admin' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Отключить' }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Отключить' })[1]);
    expect(screen.getByRole('heading', { name: 'Отключить reader?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отмена' })).toBeInTheDocument();
  });

  it('redirects to login when the admin session is no longer valid', async () => {
    requireAdminUser.mockRejectedValue(new Error('REDIRECT:/login?return_to=%2Fadmin%2Fusers'));

    await expect(
      AdminUsersPage({
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow('REDIRECT:/login?return_to=%2Fadmin%2Fusers');

    expect(listUsers).not.toHaveBeenCalled();
  });
});
