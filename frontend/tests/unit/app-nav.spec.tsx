import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

async function openAccountMenu() {
  const trigger = screen.getByRole('button', { name: 'Открыть меню аккаунта' });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  await waitFor(() => {
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });
}

describe('app nav', () => {
  it('shows a quiet library nav and opens auth actions in the account menu', async () => {
    usePathnameMock.mockReturnValue('/register');

    render(<AppNav currentUser={null} variant="library" />);

    expect(screen.getByRole('link', { name: 'Чат' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Каталог' })).toHaveAttribute('href', '/catalog');
    expect(screen.queryByRole('link', { name: 'Ликей' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Обзор' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Войти' })).not.toBeInTheDocument();

    await openAccountMenu();

    expect(screen.getByRole('menuitem', { name: 'Войти' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('menuitem', { name: 'Создать аккаунт' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.queryByRole('menuitem', { name: 'Выйти' })).not.toBeInTheDocument();
  });

  it('shows Моё for authenticated readers and logout in the account menu', async () => {
    usePathnameMock.mockReturnValue('/me');

    render(
      <AppNav
        variant="library"
        currentUser={{
          id: 'user-1',
          username: 'reader',
          is_admin: false,
          is_active: true,
          last_login_at: null,
        }}
      />,
    );

    expect(screen.getByRole('link', { name: 'Моё' })).toHaveAttribute('href', '/me');
    expect(screen.queryByRole('link', { name: 'Личный поиск' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Личный кабинет' })).not.toBeInTheDocument();

    await openAccountMenu();

    expect(screen.getByRole('menuitem', { name: 'Личный кабинет' })).toHaveAttribute('href', '/me');
    expect(screen.getByRole('menuitem', { name: 'Личный поиск' })).toHaveAttribute(
      'href',
      '/me/search',
    );
    expect(screen.getByRole('menuitem', { name: 'Лицей' })).toHaveAttribute('href', '/lyceum');
    expect(screen.getByRole('menuitem', { name: 'Выйти' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Создать аккаунт' })).not.toBeInTheDocument();
  });

  it('shows the operator entry only for admins inside the account menu', async () => {
    usePathnameMock.mockReturnValue('/admin/storage-roots');

    render(
      <AppNav
        variant="operator"
        currentUser={{
          id: 'user-1',
          username: 'owner',
          is_admin: true,
          is_active: true,
          last_login_at: null,
        }}
      />,
    );

    expect(screen.getByRole('link', { name: 'Источники' })).toHaveAttribute(
      'href',
      '/admin/storage-roots',
    );
    expect(screen.queryByRole('link', { name: 'Каталог' })).not.toBeInTheDocument();

    await openAccountMenu();

    expect(screen.getByRole('menuitem', { name: 'Операторская консоль' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(screen.getByRole('menuitem', { name: 'Оценка качества' })).toHaveAttribute(
      'href',
      '/admin/eval',
    );
  });

  it('marks the catalog section as active on catalog and item routes', () => {
    usePathnameMock.mockReturnValue('/items/book-1');

    render(<AppNav currentUser={null} variant="library" />);

    expect(screen.getByRole('link', { name: 'Каталог' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps companion and reader chrome to search and account only', () => {
    usePathnameMock.mockReturnValue('/');

    render(<AppNav currentUser={null} variant="companion" />);

    expect(screen.queryByRole('navigation', { name: 'Основная навигация' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Открыть быстрый поиск (Ctrl+K)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Открыть меню аккаунта' })).toBeInTheDocument();
  });
});
