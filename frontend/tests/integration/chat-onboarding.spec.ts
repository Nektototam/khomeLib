import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import ChatPage from '@/app/chat/page';

describe('chat onboarding (D.3)', () => {
  beforeEach(() => {
    getCurrentUser.mockResolvedValue({ id: 'user-1', username: 'reader' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    globalThis.localStorage?.clear();
  });

  afterEach(() => {
    vi.clearAllMocks();
    globalThis.localStorage?.clear();
  });

  it('shows the first-screen explainer on a fresh thread', async () => {
    render(React.createElement(ChatPage));

    expect(
      await screen.findByText('Спросите библиотеку своими словами'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Знакомство с чатом' }),
    ).toBeInTheDocument();
  });

  it('collapses the explainer when dismissed and remembers it', async () => {
    render(React.createElement(ChatPage));

    const dismiss = await screen.findByRole('button', {
      name: 'Понятно, скрыть подсказку',
    });
    fireEvent.click(dismiss);

    await waitFor(() => {
      expect(
        screen.queryByText('Спросите библиотеку своими словами'),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText('С чего начать:')).toBeInTheDocument();
    expect(globalThis.localStorage?.getItem('aristotle_chat_onboarding_dismissed')).toBe('1');
  });
});
