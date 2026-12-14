import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AppShell } from '@/components/app/app-shell';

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

describe('app shell', () => {
  it('renders a full-viewport companion chrome on the chat route', () => {
    usePathnameMock.mockReturnValue('/');

    render(
      <AppShell currentUser={null} appVersionLabel="v1.0.0-beta">
        <div>chat</div>
      </AppShell>,
    );

    expect(document.querySelector('[data-shell="companion"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'К содержимому' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(document.getElementById('main-content')).not.toBeNull();
    expect(screen.getByText('v1.0.0-beta')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Основная навигация' })).not.toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  });

  it('renders a quiet library chrome without Lyceum or Overview', () => {
    usePathnameMock.mockReturnValue('/catalog');

    render(
      <AppShell currentUser={null} appVersionLabel="v1.0.0-beta">
        <div>catalog</div>
      </AppShell>,
    );

    expect(document.querySelector('[data-shell="library"]')).not.toBeNull();

    const primaryNav = screen.getByRole('navigation', { name: 'Основная навигация' });
    expect(within(primaryNav).getByRole('link', { name: 'Чат' })).toHaveAttribute('href', '/');
    expect(within(primaryNav).getByRole('link', { name: 'Каталог' })).toHaveAttribute(
      'href',
      '/catalog',
    );
    expect(within(primaryNav).queryByRole('link', { name: 'Ликей' })).not.toBeInTheDocument();
    expect(within(primaryNav).queryByRole('link', { name: 'Обзор' })).not.toBeInTheDocument();
    expect(within(primaryNav).queryByRole('link', { name: 'Личный поиск' })).not.toBeInTheDocument();

    const footer = screen.getByRole('contentinfo', { name: 'Подвал библиотеки' });
    expect(within(footer).getByRole('link', { name: 'Каталог' })).toHaveAttribute('href', '/catalog');
    expect(within(footer).getByRole('link', { name: 'Личный поиск' })).toHaveAttribute(
      'href',
      '/me/search',
    );
    expect(within(footer).getByRole('link', { name: 'Чат' })).toHaveAttribute('href', '/');
  });

  it('collapses library destinations on the reader route', () => {
    usePathnameMock.mockReturnValue('/items/book-1/read');

    render(
      <AppShell currentUser={null} appVersionLabel="v1.0.0-beta">
        <div>reader</div>
      </AppShell>,
    );

    expect(document.querySelector('[data-shell="reader"]')).not.toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Основная навигация' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Каталог' })).not.toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Аристотель — на главную' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('hides the library footer on auth pages', () => {
    usePathnameMock.mockReturnValue('/login');

    render(
      <AppShell currentUser={null} appVersionLabel="v1.0.0-beta">
        <div>login</div>
      </AppShell>,
    );

    expect(document.querySelector('[data-shell="library"]')).not.toBeNull();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  });

  it('renders a dense operator chrome with Russian destinations', () => {
    usePathnameMock.mockReturnValue('/admin/scan-jobs');

    render(
      <AppShell
        currentUser={{
          id: 'admin-1',
          username: 'owner',
          is_admin: true,
          is_active: true,
          last_login_at: null,
        }}
        appVersionLabel="v1.0.0-beta"
      >
        <div>jobs</div>
      </AppShell>,
    );

    expect(document.querySelector('[data-shell="operator"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Задания' })).toHaveAttribute(
      'href',
      '/admin/scan-jobs',
    );
    expect(screen.getByRole('link', { name: 'Аристотель — операторская консоль' })).toHaveAttribute(
      'href',
      '/admin',
    );

    const footer = screen.getByRole('contentinfo', { name: 'Подвал операторской консоли' });
    expect(footer).toHaveTextContent('v1.0.0-beta');
    expect(screen.getByRole('link', { name: 'К чату' })).toHaveAttribute('href', '/');
  });
});
