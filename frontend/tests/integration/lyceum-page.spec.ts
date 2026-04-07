import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LYCEUM_TRAIL_STORAGE_KEY } from '@/lib/lyceum-trail';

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
    globalThis.localStorage.clear();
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

  it('renders recent and saved intellectual trail entries from local storage', async () => {
    getCurrentSessionUser.mockResolvedValue(null);
    globalThis.localStorage.setItem(LYCEUM_TRAIL_STORAGE_KEY, JSON.stringify({
      recent: [
        {
          id: 'message-recent',
          mode: 'passage',
          contentItemId: 'item-1',
          title: 'Roadside Picnic',
          fragment: 'Счастье для всех, даром, и пусть никто не уйдёт обиженный.',
          placeLabel: 'Финал',
          placeHint: 'Последний диалог',
          question: 'Что здесь происходит?',
          answer: 'Это кульминация надежды, почти невозможной внутри логики книги.',
          sourceTitles: ['Roadside Picnic'],
          createdAt: '2026-04-06T14:00:00Z',
          sessionId: 'session-recent',
          messageId: 'message-recent',
        },
      ],
      saved: [
        {
          id: 'message-saved',
          mode: 'book',
          contentItemId: 'item-2',
          title: 'Monday Starts on Saturday',
          fragment: null,
          placeLabel: null,
          placeHint: null,
          question: 'Какой у книги тон?',
          answer: 'Это сатирическая интеллектуальная игра с научным оптимизмом и бюрократическим абсурдом.',
          sourceTitles: ['Monday Starts on Saturday'],
          createdAt: '2026-04-06T15:00:00Z',
          sessionId: 'session-saved',
          messageId: 'message-saved',
        },
      ],
    }));

    render(await LyceumPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole('heading', { name: 'Недавние разборы и сохранённые следы' })).toBeInTheDocument();
    expect(await screen.findByText('Что здесь происходит?')).toBeInTheDocument();
    expect(screen.getByText('Какой у книги тон?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить в след' }));

    await waitFor(() => {
      const storedValue = globalThis.localStorage.getItem(LYCEUM_TRAIL_STORAGE_KEY);
      const parsed = JSON.parse(storedValue ?? '{}') as {
        saved?: Array<{ question: string }>;
      };
      expect(parsed.saved?.map((entry) => entry.question)).toContain('Что здесь происходит?');
    });

    const savedQuestionCard = screen.getByText('Какой у книги тон?').closest('article');
    expect(savedQuestionCard).not.toBeNull();
    fireEvent.click(within(savedQuestionCard as HTMLElement).getByRole('button', { name: 'Удалить след' }));

    await waitFor(() => {
      const storedValue = globalThis.localStorage.getItem(LYCEUM_TRAIL_STORAGE_KEY);
      const parsed = JSON.parse(storedValue ?? '{}') as {
        saved?: Array<{ question: string }>;
      };
      expect(parsed.saved?.map((entry) => entry.question)).not.toContain('Какой у книги тон?');
    });
  });
});