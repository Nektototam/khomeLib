import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listContentItems } = vi.hoisted(() => ({
  listContentItems: vi.fn(),
}));

const { getCurrentSessionUser } = vi.hoisted(() => ({
  getCurrentSessionUser: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  listContentItems,
}));

vi.mock('@/lib/server/session', () => ({
  getCurrentSessionUser,
}));

import HomePage from '@/app/home/page';

describe('home hub', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders hub entry points and routes users into catalog mode', async () => {
    getCurrentSessionUser.mockResolvedValue(null);
    listContentItems.mockResolvedValue({
      items: [],
      total: 4686,
      limit: 1,
      offset: 0,
    });

    render(await HomePage());

    expect(
      screen.getByRole('heading', { name: 'Домашняя библиотека без бесконечной ленты' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/4\D686 единиц хранения в библиотеке/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Главная помогает выбрать, что делать дальше: открыть общий каталог, искать по своей библиотеке или вернуться к своим книгам.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть общий каталог' })).toHaveAttribute(
      'href',
      '/catalog',
    );
    expect(screen.getByRole('link', { name: 'Открыть Ликей' })).toHaveAttribute('href', '/lyceum');
    expect(screen.getByRole('link', { name: 'Открыть рабочий режим' })).toHaveAttribute(
      'href',
      '/catalog?q=%D0%B0%D0%BD%D1%82%D0%B8%D1%83%D1%82%D0%BE%D0%BF%D0%B8%D1%8F+%D0%BF%D1%80%D0%BE+%D0%BA%D0%BE%D0%BD%D1%82%D1%80%D0%BE%D0%BB%D1%8C+%D0%B8+%D1%81%D1%82%D1%80%D0%B0%D1%85',
    );
  });

  it('shows direct entry points into personal reading for authenticated users', async () => {
    getCurrentSessionUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    listContentItems.mockResolvedValue({
      items: [],
      total: 4686,
      limit: 1,
      offset: 0,
    });

    render(await HomePage());

    expect(screen.getByRole('link', { name: 'Моё чтение' })).toHaveAttribute('href', '/me');
    expect(screen.getByRole('link', { name: 'Открыть личный контекст' })).toHaveAttribute(
      'href',
      '/me',
    );
    expect(screen.getByText('Вернуться к тому, что уже читаете')).toBeInTheDocument();
  });
});
