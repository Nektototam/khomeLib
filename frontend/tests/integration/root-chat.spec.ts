import { createElement } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { chatConversational, deleteConversation, getConversation, listConversations, getCurrentUser } =
  vi.hoisted(() => ({
    chatConversational: vi.fn(),
    deleteConversation: vi.fn(),
    getConversation: vi.fn(),
    listConversations: vi.fn(),
    getCurrentUser: vi.fn(),
  }));

const { createNote } = vi.hoisted(() => ({ createNote: vi.fn() }));
const { addToSelection } = vi.hoisted(() => ({ addToSelection: vi.fn() }));

vi.mock('@/lib/api/ai', () => ({
  chatConversational,
  deleteConversation,
  getConversation,
  listConversations,
}));
vi.mock('@/lib/api/auth', () => ({ getCurrentUser }));
vi.mock('@/lib/api/notes', () => ({ createNote }));
vi.mock('@/lib/api/selections', () => ({ addToSelection }));

import HomePage from '@/app/page';

describe('root chat surface (D.1)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders the conversational surface at the root route', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1', username: 'reader' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });

    render(createElement(HomePage));

    expect(await screen.findByRole('heading', { name: 'Чат с Аристотелем' })).toBeInTheDocument();
  });

  it('exposes catalog and personal library as secondary navigation in the sidebar', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1', username: 'reader' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });

    render(createElement(HomePage));

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Каталог' })).toHaveAttribute('href', '/catalog');
    });
    expect(screen.getByRole('link', { name: 'Моё чтение' })).toHaveAttribute('href', '/me');
    expect(screen.getByRole('link', { name: 'Личный поиск' })).toHaveAttribute('href', '/me/search');
    expect(screen.getByRole('link', { name: 'Сценарии' })).toHaveAttribute('href', '/home');
    expect(screen.getByRole('link', { name: 'Лицей' })).toHaveAttribute('href', '/lyceum');
    expect(screen.queryByRole('link', { name: 'Обзор' })).not.toBeInTheDocument();
  });

  it('offers login and registration when the chat session is missing', async () => {
    getCurrentUser.mockResolvedValue(null);

    render(createElement(HomePage));

    expect(
      await screen.findByRole('heading', { name: 'Чтобы разговаривать с Аристотелем, войдите' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Войти' })).toHaveAttribute(
      'href',
      '/login?return_to=%2F',
    );
    expect(screen.getByRole('link', { name: 'Создать аккаунт' })).toHaveAttribute(
      'href',
      '/register?return_to=%2F',
    );
    expect(screen.queryByRole('button', { name: 'Отправить' })).not.toBeInTheDocument();
  });
});
