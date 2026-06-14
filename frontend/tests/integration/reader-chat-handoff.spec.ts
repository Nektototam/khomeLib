import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSearchParams } from 'next/navigation';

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

const COMPOSER = /Спроси о связях в библиотеке/;

describe('reader → chat handoff (D.2)', () => {
  beforeEach(() => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.mocked(useSearchParams).mockReturnValue(
      new URLSearchParams() as unknown as ReturnType<typeof useSearchParams>,
    );
  });

  it('prefills the composer with the book title from a reader handoff', async () => {
    vi.mocked(useSearchParams).mockReturnValue(
      new URLSearchParams(
        'from_reader=1&content_item_id=book-7&title=Так говорил Заратустра',
      ) as unknown as ReturnType<typeof useSearchParams>,
    );

    render(React.createElement(ChatPage));

    await waitFor(() => {
      const composer = screen.getByPlaceholderText(COMPOSER) as HTMLTextAreaElement;
      expect(composer.value).toContain('«Так говорил Заратустра»');
    });
  });

  it('does not prefill when the reader handoff is absent', async () => {
    render(React.createElement(ChatPage));

    await waitFor(() => {
      expect(screen.getByText('Чат с Аристотелем')).toBeInTheDocument();
    });
    const composer = screen.getByPlaceholderText(COMPOSER) as HTMLTextAreaElement;
    expect(composer.value).toBe('');
  });
});
