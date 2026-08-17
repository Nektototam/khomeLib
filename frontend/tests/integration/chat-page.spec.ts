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

const { createNote } = vi.hoisted(() => ({
  createNote: vi.fn(),
}));

const { addToSelection } = vi.hoisted(() => ({
  addToSelection: vi.fn(),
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

vi.mock('@/lib/api/notes', () => ({
  createNote,
}));

vi.mock('@/lib/api/selections', () => ({
  addToSelection,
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
    expect(screen.getByRole('button', { name: 'Диалоги' })).toBeInTheDocument();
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

  it('renders attributed voice cards with titles and open-passage actions (E.2)', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    chatConversational.mockResolvedValue({
      conversation_id: 'thread-14',
      user_message: 'Сравни взгляды на свободу',
      assistant_response: 'Где авторы расходятся: они по-разному понимают свободу.',
      sources: [
        {
          content_item_id: 'a',
          title: 'Так говорил Заратустра',
          knowledge_level: 'personal_read',
          locator: { segmentIndex: 3 },
        },
        {
          content_item_id: 'b',
          title: 'Братья Карамазовы',
          knowledge_level: 'metadata_only',
          locator: { segmentIndex: 7 },
        },
      ],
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
    expect(screen.getByRole('link', { name: 'Так говорил Заратустра' })).toHaveAttribute(
      'href',
      `/items/a/read?locator=${encodeURIComponent(JSON.stringify({ segmentIndex: 3 }))}`,
    );
    expect(screen.getByRole('link', { name: 'Братья Карамазовы' })).toHaveAttribute(
      'href',
      `/items/b/read?locator=${encodeURIComponent(JSON.stringify({ segmentIndex: 7 }))}`,
    );
    expect(screen.getAllByText('Братья Карамазовы').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Голос 1:')).toBeInTheDocument();
    expect(screen.getByText('Голос 2:')).toBeInTheDocument();
    const openButtons = screen.getAllByRole('button', { name: /Открыть отрывок/ });
    expect(openButtons).toHaveLength(2);
    openButtons.forEach((b) => expect(b).toBeEnabled());
  });

  it('renders a navigable suggested action with a localized label (A.2)', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    chatConversational.mockResolvedValue({
      conversation_id: 'thread-11',
      user_message: 'Открой отрывок',
      assistant_response: 'Вот подходящий отрывок.',
      sources: [],
      suggested_actions: [
        {
          type: 'open_passage',
          content_item_id: 'book-1',
          locator: { segmentIndex: 5 },
          reason: 'релевантный фрагмент',
          conversation_context: 'продолжаем',
        },
      ],
      retrieval_trace: { cost_estimate: 'low' },
    });

    render(React.createElement(ChatPage));

    const textbox = await screen.findByRole('textbox');
    fireEvent.change(textbox, { target: { value: 'Открой отрывок' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    const actionButton = await screen.findByRole('button', { name: /Открыть отрывок/ });
    expect(actionButton).toBeEnabled();
    expect(actionButton).not.toHaveTextContent('скоро');
  });

  it('persists a note suggested action via the notes API (A.2/Level 0)', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    createNote.mockResolvedValue({ id: 'note-1' });
    chatConversational.mockResolvedValue({
      conversation_id: 'thread-12',
      user_message: 'Сохрани заметку',
      assistant_response: 'Могу предложить заметку.',
      sources: [],
      suggested_actions: [
        {
          type: 'create_note',
          content_item_id: 'book-1',
          text_snippet: 'важная мысль',
          reason: 'стоит сохранить',
        },
      ],
      retrieval_trace: { cost_estimate: 'low' },
    });

    render(React.createElement(ChatPage));

    const textbox = await screen.findByRole('textbox');
    fireEvent.change(textbox, { target: { value: 'Сохрани заметку' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    const actionButton = await screen.findByRole('button', { name: /Сохранить заметку/ });
    expect(actionButton).toBeEnabled();
    expect(actionButton).not.toHaveTextContent('скоро');

    fireEvent.click(actionButton);

    await waitFor(() => {
      expect(createNote).toHaveBeenCalledWith({
        content_item_id: 'book-1',
        kind: 'note',
        body: 'важная мысль',
        locator: null,
        source: 'chat',
      });
    });
    expect(await screen.findByText(/сохранено/)).toBeInTheDocument();
  });

  it('saves an add_to_selection action via the selection API (A.2)', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    addToSelection.mockResolvedValue({ id: 'sel-1' });
    chatConversational.mockResolvedValue({
      conversation_id: 'thread-13',
      user_message: 'Добавь в подборку',
      assistant_response: 'Могу предложить подборку.',
      sources: [],
      suggested_actions: [
        {
          type: 'add_to_selection',
          content_item_id: 'book-1',
          reason: 'тематически близко',
        },
      ],
      retrieval_trace: { cost_estimate: 'low' },
    });

    render(React.createElement(ChatPage));

    const textbox = await screen.findByRole('textbox');
    fireEvent.change(textbox, { target: { value: 'Добавь в подборку' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    const actionButton = await screen.findByRole('button', { name: /В подборку/ });
    expect(actionButton).toBeEnabled();
    expect(actionButton).not.toHaveTextContent('скоро');

    fireEvent.click(actionButton);

    await waitFor(() => {
      expect(addToSelection).toHaveBeenCalledWith({
        content_item_id: 'book-1',
        note: 'тематически близко',
        source: 'chat',
      });
    });
    expect(await screen.findByText(/сохранено/)).toBeInTheDocument();
  });

  it('sends the current draft when Enter is pressed without Shift', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    chatConversational.mockResolvedValue({
      conversation_id: 'thread-15',
      user_message: 'Короткий вопрос',
      assistant_response: 'Короткий ответ.',
      sources: [],
      suggested_actions: [],
      retrieval_trace: { cost_estimate: 'low' },
    });

    render(React.createElement(ChatPage));

    const textbox = await screen.findByRole('textbox');
    fireEvent.change(textbox, { target: { value: 'Короткий вопрос' } });
    fireEvent.keyDown(textbox, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(chatConversational).toHaveBeenCalledWith(
        {
          message: 'Короткий вопрос',
          conversation_id: null,
        },
        expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      );
    });
  });

  it('regenerates the last assistant turn without appending the user again', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    chatConversational
      .mockResolvedValueOnce({
        conversation_id: 'thread-regen',
        user_message: 'Первый вопрос',
        assistant_response: 'Первый ответ.',
        sources: [],
        suggested_actions: [],
        retrieval_trace: { cost_estimate: 'low' },
      })
      .mockResolvedValueOnce({
        conversation_id: 'thread-regen',
        user_message: 'Первый вопрос',
        assistant_response: 'Другой ответ.',
        sources: [],
        suggested_actions: [],
        retrieval_trace: { cost_estimate: 'low' },
      });

    render(React.createElement(ChatPage));

    const textbox = await screen.findByRole('textbox');
    fireEvent.change(textbox, { target: { value: 'Первый вопрос' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Первый ответ.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ещё раз' }));

    await waitFor(() => {
      expect(chatConversational).toHaveBeenCalledTimes(2);
      expect(chatConversational).toHaveBeenLastCalledWith(
        {
          message: 'Первый вопрос',
          conversation_id: 'thread-regen',
          replace: 'assistant',
        },
        expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      );
    });
    expect(await screen.findByText('Другой ответ.')).toBeInTheDocument();
  });

  it('edits the last question and sends it as a replaced exchange', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
    listConversations.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
    chatConversational
      .mockResolvedValueOnce({
        conversation_id: 'thread-edit',
        user_message: 'Старый вопрос',
        assistant_response: 'Старый ответ.',
        sources: [],
        suggested_actions: [],
        retrieval_trace: { cost_estimate: 'low' },
      })
      .mockResolvedValueOnce({
        conversation_id: 'thread-edit',
        user_message: 'Новый вопрос',
        assistant_response: 'Новый ответ.',
        sources: [],
        suggested_actions: [],
        retrieval_trace: { cost_estimate: 'low' },
      });

    render(React.createElement(ChatPage));

    const textbox = await screen.findByRole('textbox');
    fireEvent.change(textbox, { target: { value: 'Старый вопрос' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Старый ответ.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));

    expect(textbox).toHaveValue('Старый вопрос');
    expect(screen.getByText('Редактирование последнего вопроса')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByText('Редактирование последнего вопроса')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    fireEvent.change(textbox, { target: { value: 'Новый вопрос' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    await waitFor(() => {
      expect(chatConversational).toHaveBeenLastCalledWith(
        {
          message: 'Новый вопрос',
          conversation_id: 'thread-edit',
          replace: 'exchange',
        },
        expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      );
    });
    expect(await screen.findByText('Новый ответ.')).toBeInTheDocument();
    expect(screen.queryByText('Старый вопрос')).not.toBeInTheDocument();
  });
});
