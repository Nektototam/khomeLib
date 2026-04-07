import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { getCurrentSessionUser } = vi.hoisted(() => ({
  getCurrentSessionUser: vi.fn(),
}));

vi.mock('@/lib/server/session', () => ({
  getCurrentSessionUser,
}));

import LyceumPage from '@/app/lyceum/page';

describe('lyceum foundation page', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders the Likey shell, visible scope ladder, and clear boundaries', async () => {
    getCurrentSessionUser.mockResolvedValue(null);

    render(await LyceumPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole('heading', { name: 'Ликей' })).toBeInTheDocument();
    expect(screen.getByText('Каталог помогает найти. Reader помогает читать. Ликей помогает понимать: разбирать трудное место, удерживать нить книги и собирать линию автора внутри доступного корпуса.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Выберите точку входа' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Видимая лестница scope/i })).toBeInTheDocument();
    expect(screen.getByText('Фрагмент')).toBeInTheDocument();
    expect(screen.getByText('Книга')).toBeInTheDocument();
    expect(screen.getByText('Автор')).toBeInTheDocument();
    expect(screen.getByText('Личная библиотека')).toBeInTheDocument();
    expect(screen.getByText('Это не каталог и не общий whole-library чат: поиск помогает найти, чтение помогает читать, Ликей помогает понимать.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть каталог книг' })).toHaveAttribute('href', '/catalog');
    expect(screen.getAllByRole('link', { name: 'Войти и открыть личный поиск' }).length).toBeGreaterThan(0);
  });

  it('shows the personal-search CTA for authenticated readers', async () => {
    getCurrentSessionUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });

    render(await LyceumPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getAllByRole('link', { name: 'Открыть личный поиск' }).length).toBeGreaterThan(0);
  });

  it('renders active passage context when opened from reader selection', async () => {
    getCurrentSessionUser.mockResolvedValue(null);

    render(await LyceumPage({
      searchParams: Promise.resolve({
        mode: 'passage',
        contentItemId: 'item-1',
        title: 'Roadside Picnic',
        fragment: 'Счастье для всех, даром, и пусть никто не уйдёт обиженный.',
        placeLabel: 'Финал',
        placeHint: 'Последний диалог',
      }),
    }));

    expect(screen.getByRole('heading', { name: 'Разбор фрагмента' })).toBeInTheDocument();
    expect(screen.getAllByText('Roadside Picnic').length).toBeGreaterThan(0);
    expect(screen.getByText(/Счастье для всех, даром/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Разобрать фрагмент' })).toBeInTheDocument();
  });
});