import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { chatConversational, deleteConversation, getConversation, listConversations, getCurrentUser } =
  vi.hoisted(() => ({
    chatConversational: vi.fn(),
    deleteConversation: vi.fn(),
    getConversation: vi.fn(),
    listConversations: vi.fn(),
    getCurrentUser: vi.fn(),
  }));

vi.mock('@/lib/api/ai', () => ({
  chatConversational,
  deleteConversation,
  getConversation,
  listConversations,
}));

vi.mock('@/lib/api/auth', () => ({
  getCurrentUser,
}));

import ChatPage from '@/app/chat/page';

function makeSummary(overrides: Record<string, unknown> = {}) {
  return {
    id: 'thread-1',
    title: 'Разговор о Ницше',
    content_item_id: null,
    turn_count: 4,
    created_at: '2026-06-01T10:00:00Z',
    updated_at: '2026-06-01T10:30:00Z',
    last_activity_at: '2026-06-01T10:30:00Z',
    ...overrides,
  };
}

describe('chat page sidebar', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders past threads from the server after login', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({
      items: [makeSummary(), makeSummary({ id: 'thread-2', title: 'О стоиках', turn_count: 2 })],
      total: 2,
      limit: 50,
      offset: 0,
    });

    render(React.createElement(ChatPage));

    await waitFor(() => {
      expect(listConversations).toHaveBeenCalledWith({ limit: 50 });
    });
    expect(await screen.findByText('Разговор о Ницше')).toBeInTheDocument();
    expect(screen.getByText('О стоиках')).toBeInTheDocument();
  });

  it('loads a thread history when a sidebar item is clicked', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({
      items: [makeSummary()],
      total: 1,
      limit: 50,
      offset: 0,
    });
    getConversation.mockResolvedValue({
      id: 'thread-1',
      title: 'Разговор о Ницше',
      content_item_id: null,
      created_at: '2026-06-01T10:00:00Z',
      updated_at: '2026-06-01T10:30:00Z',
      last_activity_at: '2026-06-01T10:30:00Z',
      turns: [
        { id: 't1', role: 'user', content: 'Расскажи про сверхчеловека', sources: null, created_at: '2026-06-01T10:00:00Z' },
        { id: 't2', role: 'assistant', content: 'Übermensch — это идеал самопреодоления.', sources: null, created_at: '2026-06-01T10:00:05Z' },
      ],
      total_turns: 2,
      limit: 100,
      offset: 0,
    });

    render(React.createElement(ChatPage));

    const threadButton = await screen.findByTitle('Разговор о Ницше');
    fireEvent.click(threadButton);

    await waitFor(() => {
      expect(getConversation).toHaveBeenCalledWith('thread-1');
    });
    expect(await screen.findByText('Übermensch — это идеал самопреодоления.')).toBeInTheDocument();
  });

  it('removes a thread from the sidebar when deleted', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({
      items: [makeSummary()],
      total: 1,
      limit: 50,
      offset: 0,
    });
    deleteConversation.mockResolvedValue(undefined);

    render(React.createElement(ChatPage));

    expect(await screen.findByText('Разговор о Ницше')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить диалог' }));

    await waitFor(() => {
      expect(deleteConversation).toHaveBeenCalledWith('thread-1');
    });
    await waitFor(() => {
      expect(screen.queryByText('Разговор о Ницше')).not.toBeInTheDocument();
    });
  });

  it('shows a polyphony indicator when the answer synthesizes across books (E.2)', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    chatConversational.mockResolvedValue({
      conversation_id: 'thread-9',
      user_message: 'Сравни взгляды на свободу',
      assistant_response: 'Заратустра и Карамазовы расходятся в понимании свободы.',
      sources: [],
      suggested_actions: [],
      retrieval_trace: {
        cost_estimate: 'low',
        polyphony: { voice_count: 2, cross_book: true, content_item_ids: ['a', 'b'] },
      },
    });

    render(React.createElement(ChatPage));

    const textbox = await screen.findByRole('textbox');
    fireEvent.change(textbox, { target: { value: 'Сравни взгляды на свободу' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText(/Полифония: 2 голосов/)).toBeInTheDocument();
  });

  it('does not show a polyphony indicator for a single-voice answer', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    chatConversational.mockResolvedValue({
      conversation_id: 'thread-10',
      user_message: 'Расскажи о книге',
      assistant_response: 'Вот что я нашёл.',
      sources: [],
      suggested_actions: [],
      retrieval_trace: {
        cost_estimate: 'low',
        polyphony: { voice_count: 1, cross_book: false, content_item_ids: ['a'] },
      },
    });

    render(React.createElement(ChatPage));

    const textbox = await screen.findByRole('textbox');
    fireEvent.change(textbox, { target: { value: 'Расскажи о книге' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Вот что я нашёл.')).toBeInTheDocument();
    expect(screen.queryByText(/Полифония/)).not.toBeInTheDocument();
  });
});
