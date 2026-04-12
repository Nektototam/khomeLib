import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { chatAboutContentItem } = vi.hoisted(() => ({
  chatAboutContentItem: vi.fn(),
}));

vi.mock('@/lib/api/ai', () => ({
  chatAboutContentItem,
}));

import { ContentItemAiPanel } from '@/components/catalog/content-item-ai-panel';

describe('content item AI panel', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('sends a question to the content-item AI endpoint and renders the answer', async () => {
    chatAboutContentItem.mockResolvedValue({
      session_id: 'session-1',
      message_id: 'message-1',
      role: 'assistant',
      content: 'Главный тезис — контакт с Зоной меняет человека.',
      sources: [
        {
          content_item_id: 'item-1',
          title: 'Roadside Picnic',
          source_file_id: null,
          semantic_score: null,
          reason: 'Matched library filters and available catalog metadata',
          snippet: 'Путешествия в Зону меняют человека.',
          locator: { contentType: 'book' },
        },
      ],
    });

    render(
      React.createElement(ContentItemAiPanel, {
        contentItemId: 'item-1',
        title: 'Roadside Picnic',
      }),
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Вопрос к Ликею о материале' }), {
      target: { value: 'В чём главный тезис?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Спросить Ликея' }));

    await waitFor(() => {
      expect(chatAboutContentItem).toHaveBeenCalledWith('item-1', {
        message: 'В чём главный тезис?',
        session_id: null,
      });
    });

    expect(
      screen.getByText('Главный тезис — контакт с Зоной меняет человека.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Roadside Picnic')).toBeInTheDocument();
    expect(screen.getByText('Путешествия в Зону меняют человека.')).toBeInTheDocument();
  });

  it('shows a friendly error when the AI request fails', async () => {
    chatAboutContentItem.mockRejectedValue(new Error('Jetson временно занят.'));

    render(
      React.createElement(ContentItemAiPanel, {
        contentItemId: 'item-2',
        title: 'Solaris',
      }),
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Вопрос к Ликею о материале' }), {
      target: { value: 'Сделай краткое summary.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Спросить Ликея' }));

    await waitFor(() => {
      expect(screen.getByText('Jetson временно занят.')).toBeInTheDocument();
    });
  });
});
