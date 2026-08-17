import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChatMarkdown } from '@/components/app/chat-markdown';

describe('ChatMarkdown', () => {
  it('renders markdown emphasis and lists', () => {
    render(
      React.createElement(ChatMarkdown, {
        children: '**жирный** ответ\n\n- первый пункт',
      }),
    );

    expect(screen.getByText('жирный').tagName).toBe('STRONG');
    expect(screen.getByText('первый пункт').tagName).toBe('LI');
  });

  it('does not render raw HTML as markup', () => {
    render(
      React.createElement(ChatMarkdown, {
        children: 'Безопасно <em>не тег</em>',
      }),
    );

    expect(document.querySelector('em')).toBeNull();
    expect(screen.getByText(/Безопасно/)).toBeInTheDocument();
  });
});
