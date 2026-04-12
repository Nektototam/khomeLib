import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AppNav } from '@/components/app/app-nav';

const { usePathnameMock } = vi.hoisted(() => ({
  usePathnameMock: vi.fn(),
}));

vi.mock('next/navigation', async () => {
  const actual = await vi.importActual<typeof import('next/navigation')>('next/navigation');
  return {
    ...actual,
    usePathname: usePathnameMock,
    useRouter: vi.fn(() => ({
      refresh: vi.fn(),
      push: vi.fn(),
      replace: vi.fn(),
      prefetch: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
    })),
  };
});

describe('app nav', () => {
  it('shows anonymous account entry and opens auth actions in the dropdown', () => {
    usePathnameMock.mockReturnValue('/register');

    render(<AppNav currentUser={null} />);

    expect(screen.getByRole('link', { name: 'Ликей' })).toHaveAttribute('href', '/lyceum');
    expect(screen.getByRole('link', { name: 'Аноним' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('link', { name: 'Войти' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню аккаунта' }));

    expect(screen.getByRole('link', { name: 'Войти' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Создать аккаунт' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.queryByRole('button', { name: 'Выйти' })).not.toBeInTheDocument();
  });

  it('shows authenticated account entry and logout in the dropdown', () => {
    usePathnameMock.mockReturnValue('/me');

    render(
      <AppNav
        currentUser={{
          id: 'user-1',
          username: 'reader',
          is_admin: false,
          is_active: true,
          last_login_at: null,
        }}
      />,
    );

    expect(screen.getByRole('link', { name: 'reader' })).toHaveAttribute('href', '/me');
    expect(screen.getByRole('link', { name: 'Личный поиск' })).toHaveAttribute(
      'href',
      '/me/search',
    );
    expect(screen.queryByRole('link', { name: 'Личный кабинет' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню аккаунта' }));

    expect(screen.getByRole('link', { name: 'Личный кабинет' })).toHaveAttribute('href', '/me');
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Создать аккаунт' })).not.toBeInTheDocument();
  });

  it('shows the operator entry only for admins inside the account menu', () => {
    usePathnameMock.mockReturnValue('/admin/storage-roots');

    render(
      <AppNav
        currentUser={{
          id: 'user-1',
          username: 'owner',
          is_admin: true,
          is_active: true,
          last_login_at: null,
        }}
      />,
    );

    expect(screen.getByRole('link', { name: 'owner · admin' })).toHaveAttribute('href', '/me');

    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню аккаунта' }));

    expect(screen.getByRole('link', { name: 'Операторская консоль' })).toHaveAttribute(
      'href',
      '/admin/storage-roots',
    );
  });

  it('marks the Lyceum section as active on the dedicated route', () => {
    usePathnameMock.mockReturnValue('/lyceum');

    render(<AppNav currentUser={null} />);

    expect(screen.getByRole('link', { name: 'Ликей' })).toHaveAttribute('aria-current', 'page');
  });
});
