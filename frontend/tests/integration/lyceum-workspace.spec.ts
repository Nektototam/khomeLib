import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LyceumWorkspace } from '@/components/lyceum/lyceum-workspace';
import type { LyceumContext } from '@/lib/lyceum';

const { chatAboutContentItem } = vi.hoisted(() => ({
  chatAboutContentItem: vi.fn(),
}));

vi.mock('@/lib/api/ai', () => ({
  chatAboutContentItem,
}));

function renderWorkspace(context: LyceumContext) {
  render(createElement(LyceumWorkspace, { context }));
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

    expect(screen.getByText('Книга держится на конфликте между надеждой и зоной.')).toBeInTheDocument();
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

    const [, payload] = chatAboutContentItem.mock.calls[0] as [string, { message: string; session_id: string | null }];
    expect(payload.session_id).toBeNull();
    expect(payload.message).toContain('Книга: Roadside Picnic');
    expect(payload.message).toContain('Текущее место: Финал');
    expect(payload.message).toContain('Контекст места: Последний диалог');
    expect(payload.message).toContain('Фрагмент: «Счастье для всех, даром, и пусть никто не уйдёт обиженный.»');
    expect(screen.getByText('Фрагмент выражает предельную утопическую надежду героев.')).toBeInTheDocument();
  });
});
