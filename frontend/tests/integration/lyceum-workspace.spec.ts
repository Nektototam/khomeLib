import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LyceumWorkspace } from '@/components/lyceum/lyceum-workspace';
import type { LyceumContext } from '@/lib/lyceum';

const { chatAboutContentItem, recordLyceumTrailEntry, saveLyceumTrailEntry } = vi.hoisted(() => ({
  chatAboutContentItem: vi.fn(),
  recordLyceumTrailEntry: vi.fn(),
  saveLyceumTrailEntry: vi.fn(),
}));

vi.mock('@/lib/api/ai', () => ({
  chatAboutContentItem,
}));

vi.mock('@/lib/api/personalization', () => ({
  recordLyceumTrailEntry,
  saveLyceumTrailEntry,
}));

function renderWorkspace(context: LyceumContext, isAuthenticated = false) {
  render(createElement(LyceumWorkspace, { context, isAuthenticated }));
}

describe('lyceum workspace modes', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('submits a book-scoped question to the content-item AI route', async () => {
    chatAboutContentItem.mockResolvedValue({
      session_id: 'session-1',
      message_id: 'message-1',
      content: 'Книга держится на конфликте между надеждой и зоной.',
      sources: [],
    });

    renderWorkspace({
      mode: 'book',
      contentItemId: 'item-1',
      title: 'Roadside Picnic',
      fragment: null,
      placeLabel: null,
      placeHint: null,
    });

    fireEvent.change(screen.getByLabelText('Вопрос к Ликею о книге'), {
      target: { value: 'В чём главный конфликт книги?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Спросить о книге' }));

    await waitFor(() => {
      expect(chatAboutContentItem).toHaveBeenCalledWith('item-1', {
        message: 'В чём главный конфликт книги?',
        session_id: null,
      });
    });

    expect(
      screen.getByText('Книга держится на конфликте между надеждой и зоной.'),
    ).toBeInTheDocument();
  });

  it('wraps passage questions with fragment and place context', async () => {
    chatAboutContentItem.mockResolvedValue({
      session_id: 'session-2',
      message_id: 'message-2',
      content: 'Фрагмент выражает предельную утопическую надежду героев.',
      sources: [],
    });

    renderWorkspace({
      mode: 'passage',
      contentItemId: 'item-1',
      title: 'Roadside Picnic',
      fragment: 'Счастье для всех, даром, и пусть никто не уйдёт обиженный.',
      placeLabel: 'Финал',
      placeHint: 'Последний диалог',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Разобрать фрагмент' }));

    await waitFor(() => {
      expect(chatAboutContentItem).toHaveBeenCalledTimes(1);
    });

    const [, payload] = chatAboutContentItem.mock.calls[0] as [
      string,
      { message: string; session_id: string | null },
    ];
    expect(payload.session_id).toBeNull();
    expect(payload.message).toContain('Книга: Roadside Picnic');
    expect(payload.message).toContain('Текущее место: Финал');
    expect(payload.message).toContain('Контекст места: Последний диалог');
    expect(payload.message).toContain(
      'Фрагмент: «Счастье для всех, даром, и пусть никто не уйдёт обиженный.»',
    );
    expect(
      screen.getByText('Фрагмент выражает предельную утопическую надежду героев.'),
    ).toBeInTheDocument();
  });

  it('records answers in the DB-backed trail and allows saving them', async () => {
    chatAboutContentItem.mockResolvedValue({
      session_id: 'session-3',
      message_id: 'message-3',
      content: 'Книга показывает, как надежда деформируется Зоной и человеческими желаниями.',
      sources: [
        {
          content_item_id: 'item-1',
          title: 'Roadside Picnic',
          source_file_id: 'file-1',
          semantic_score: 0.91,
          reason: 'Основной текст книги',
          snippet: 'Hope keeps colliding with the Zone.',
          locator: {},
        },
      ],
    });
    recordLyceumTrailEntry.mockResolvedValue({
      id: 'trail-1',
      mode: 'book',
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      fragment: null,
      place_label: null,
      place_hint: null,
      question: 'В чём главный тезис книги?',
      answer: 'Книга показывает, как надежда деформируется Зоной и человеческими желаниями.',
      source_titles: ['Roadside Picnic'],
      source_session_id: 'session-3',
      source_message_id: 'message-3',
      created_at: '2026-04-07T10:00:00Z',
      saved_at: null,
    });
    saveLyceumTrailEntry.mockResolvedValue({
      id: 'trail-1',
      mode: 'book',
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      fragment: null,
      place_label: null,
      place_hint: null,
      question: 'В чём главный тезис книги?',
      answer: 'Книга показывает, как надежда деформируется Зоной и человеческими желаниями.',
      source_titles: ['Roadside Picnic'],
      source_session_id: 'session-3',
      source_message_id: 'message-3',
      created_at: '2026-04-07T10:00:00Z',
      saved_at: '2026-04-07T10:05:00Z',
    });

    renderWorkspace(
      {
        mode: 'book',
        contentItemId: 'item-1',
        title: 'Roadside Picnic',
        fragment: null,
        placeLabel: null,
        placeHint: null,
      },
      true,
    );

    fireEvent.change(screen.getByLabelText('Вопрос к Ликею о книге'), {
      target: { value: 'В чём главный тезис книги?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Спросить о книге' }));

    await screen.findByText(
      'Книга показывает, как надежда деформируется Зоной и человеческими желаниями.',
    );

    await waitFor(() => {
      expect(recordLyceumTrailEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'book',
          content_item_id: 'item-1',
          question: 'В чём главный тезис книги?',
          answer: 'Книга показывает, как надежда деформируется Зоной и человеческими желаниями.',
          source_message_id: 'message-3',
        }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить в след' }));

    await waitFor(() => {
      expect(saveLyceumTrailEntry).toHaveBeenCalledWith('trail-1');
    });

    expect(screen.getByRole('button', { name: 'Сохранено в следе' })).toBeDisabled();
  });

  it('records repeated submissions with the matching latest answer', async () => {
    chatAboutContentItem
      .mockResolvedValueOnce({
        session_id: 'session-4',
        message_id: 'message-4a',
        content: 'Первый ответ Ликея о книге.',
        sources: [],
      })
      .mockResolvedValueOnce({
        session_id: 'session-4',
        message_id: 'message-4b',
        content: 'Второй ответ Ликея о книге.',
        sources: [],
      });
    recordLyceumTrailEntry
      .mockResolvedValueOnce({
        id: 'trail-4a',
        mode: 'book',
        content_item_id: 'item-1',
        title: 'Roadside Picnic',
        fragment: null,
        place_label: null,
        place_hint: null,
        question: 'Первый вопрос?',
        answer: 'Первый ответ Ликея о книге.',
        source_titles: [],
        source_session_id: 'session-4',
        source_message_id: 'message-4a',
        created_at: '2026-04-07T10:10:00Z',
        saved_at: null,
      })
      .mockResolvedValueOnce({
        id: 'trail-4b',
        mode: 'book',
        content_item_id: 'item-1',
        title: 'Roadside Picnic',
        fragment: null,
        place_label: null,
        place_hint: null,
        question: 'Второй вопрос?',
        answer: 'Второй ответ Ликея о книге.',
        source_titles: [],
        source_session_id: 'session-4',
        source_message_id: 'message-4b',
        created_at: '2026-04-07T10:11:00Z',
        saved_at: null,
      });

    renderWorkspace(
      {
        mode: 'book',
        contentItemId: 'item-1',
        title: 'Roadside Picnic',
        fragment: null,
        placeLabel: null,
        placeHint: null,
      },
      true,
    );

    fireEvent.change(screen.getByLabelText('Вопрос к Ликею о книге'), {
      target: { value: 'Первый вопрос?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Спросить о книге' }));

    await screen.findByText('Первый ответ Ликея о книге.');

    await waitFor(() => {
      expect(recordLyceumTrailEntry).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          question: 'Первый вопрос?',
          answer: 'Первый ответ Ликея о книге.',
          source_message_id: 'message-4a',
        }),
      );
    });

    fireEvent.change(screen.getByLabelText('Вопрос к Ликею о книге'), {
      target: { value: 'Второй вопрос?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Спросить о книге' }));

    await screen.findByText('Второй ответ Ликея о книге.');

    await waitFor(() => {
      expect(recordLyceumTrailEntry).toHaveBeenCalledTimes(2);
      expect(recordLyceumTrailEntry).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          question: 'Второй вопрос?',
          answer: 'Второй ответ Ликея о книге.',
          source_message_id: 'message-4b',
        }),
      );
    });
  });
});
