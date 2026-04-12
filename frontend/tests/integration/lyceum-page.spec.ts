import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { getCurrentSessionUser, getLyceumTrail, saveLyceumTrailEntry, unsaveLyceumTrailEntry } =
  vi.hoisted(() => ({
    getCurrentSessionUser: vi.fn(),
    getLyceumTrail: vi.fn(),
    saveLyceumTrailEntry: vi.fn(),
    unsaveLyceumTrailEntry: vi.fn(),
  }));

vi.mock('@/lib/server/session', () => ({
  getCurrentSessionUser,
}));

vi.mock('@/lib/server/personalization', () => ({
  getLyceumTrail,
}));

vi.mock('@/lib/api/personalization', () => ({
  getLyceumTrail: vi.fn(),
  saveLyceumTrailEntry,
  unsaveLyceumTrailEntry,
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
    expect(
      screen.getByText(
        'Каталог помогает найти. Reader помогает читать. Ликей помогает понимать: разбирать трудное место, удерживать нить книги и собирать линию автора внутри доступного корпуса.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Выберите точку входа' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Видимая лестница scope/i })).toBeInTheDocument();
    expect(screen.getByText('Фрагмент')).toBeInTheDocument();
    expect(screen.getByText('Книга')).toBeInTheDocument();
    expect(screen.getByText('Автор')).toBeInTheDocument();
    expect(screen.getByText('Личная библиотека')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Это не каталог и не общий whole-library чат: поиск помогает найти, чтение помогает читать, Ликей помогает понимать.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть каталог книг' })).toHaveAttribute(
      'href',
      '/catalog',
    );
    expect(
      screen.getAllByRole('link', { name: 'Войти и открыть личный поиск' }).length,
    ).toBeGreaterThan(0);
  });

  it('shows the personal-search CTA for authenticated readers', async () => {
    getCurrentSessionUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    getLyceumTrail.mockResolvedValue({ recent: [], saved: [] });

    render(await LyceumPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getAllByRole('link', { name: 'Открыть личный поиск' }).length).toBeGreaterThan(0);
  });

  it('renders active passage context when opened from reader selection', async () => {
    getCurrentSessionUser.mockResolvedValue(null);

    render(
      await LyceumPage({
        searchParams: Promise.resolve({
          mode: 'passage',
          contentItemId: 'item-1',
          title: 'Roadside Picnic',
          fragment: 'Счастье для всех, даром, и пусть никто не уйдёт обиженный.',
          placeLabel: 'Финал',
          placeHint: 'Последний диалог',
        }),
      }),
    );

    expect(screen.getByRole('heading', { name: 'Разбор фрагмента' })).toBeInTheDocument();
    expect(screen.getAllByText('Roadside Picnic').length).toBeGreaterThan(0);
    expect(screen.getByText(/Счастье для всех, даром/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Разобрать фрагмент' })).toBeInTheDocument();
  });

  it('renders and updates DB-backed intellectual trail entries for authenticated readers', async () => {
    getCurrentSessionUser.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });
    getLyceumTrail.mockResolvedValue({
      recent: [
        {
          id: 'message-recent',
          mode: 'passage',
          content_item_id: 'item-1',
          title: 'Roadside Picnic',
          fragment: 'Счастье для всех, даром, и пусть никто не уйдёт обиженный.',
          place_label: 'Финал',
          place_hint: 'Последний диалог',
          question: 'Что здесь происходит?',
          answer: 'Это кульминация надежды, почти невозможной внутри логики книги.',
          source_titles: ['Roadside Picnic'],
          created_at: '2026-04-06T14:00:00Z',
          source_session_id: 'session-recent',
          source_message_id: 'message-recent',
          saved_at: null,
        },
      ],
      saved: [
        {
          id: 'message-saved',
          mode: 'book',
          content_item_id: 'item-2',
          title: 'Monday Starts on Saturday',
          fragment: null,
          place_label: null,
          place_hint: null,
          question: 'Какой у книги тон?',
          answer:
            'Это сатирическая интеллектуальная игра с научным оптимизмом и бюрократическим абсурдом.',
          source_titles: ['Monday Starts on Saturday'],
          created_at: '2026-04-06T15:00:00Z',
          source_session_id: 'session-saved',
          source_message_id: 'message-saved',
          saved_at: '2026-04-06T15:02:00Z',
        },
      ],
    });
    saveLyceumTrailEntry.mockResolvedValue({
      id: 'message-recent',
      mode: 'passage',
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      fragment: 'Счастье для всех, даром, и пусть никто не уйдёт обиженный.',
      place_label: 'Финал',
      place_hint: 'Последний диалог',
      question: 'Что здесь происходит?',
      answer: 'Это кульминация надежды, почти невозможной внутри логики книги.',
      source_titles: ['Roadside Picnic'],
      created_at: '2026-04-06T14:00:00Z',
      source_session_id: 'session-recent',
      source_message_id: 'message-recent',
      saved_at: '2026-04-06T14:05:00Z',
    });
    unsaveLyceumTrailEntry.mockResolvedValue(undefined);

    render(await LyceumPage({ searchParams: Promise.resolve({}) }));

    expect(
      screen.getByRole('heading', { name: 'Недавние разборы и сохранённые следы' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Что здесь происходит?')).toBeInTheDocument();
    expect(screen.getByText('Какой у книги тон?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить в след' }));

    await waitFor(() => {
      expect(saveLyceumTrailEntry).toHaveBeenCalledWith('message-recent');
    });

    const savedQuestionCard = screen.getByText('Какой у книги тон?').closest('article');
    if (!savedQuestionCard) {
      throw new Error('Saved trail card was not rendered.');
    }
    fireEvent.click(within(savedQuestionCard).getByRole('button', { name: 'Удалить след' }));

    await waitFor(() => {
      expect(unsaveLyceumTrailEntry).toHaveBeenCalledWith('message-saved');
    });
  });
});
