import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRouter } from 'next/navigation';

import {
  CommandPalette,
  OPEN_COMMAND_PALETTE_EVENT,
} from '@/components/app/command-palette';

const push = vi.fn();

beforeEach(() => {
  vi.mocked(useRouter).mockReturnValue({
    push,
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
  } as unknown as ReturnType<typeof useRouter>);
});

afterEach(() => {
  vi.clearAllMocks();
});

function openPalette() {
  act(() => {
    globalThis.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT));
  });
}

describe('command palette (E.3)', () => {
  it('stays closed until requested', () => {
    render(React.createElement(CommandPalette, { isAuthenticated: false }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens via the global event and the Ctrl+K shortcut', () => {
    render(React.createElement(CommandPalette, { isAuthenticated: false }));

    openPalette();
    expect(screen.getByRole('dialog', { name: 'Быстрый поиск и команды' })).toBeInTheDocument();

    // Esc closes, Ctrl+K reopens.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => {
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('routes a typed query straight to the catalog (fast path, bypasses chat)', () => {
    render(React.createElement(CommandPalette, { isAuthenticated: false }));
    openPalette();

    const input = screen.getByLabelText('Запрос для быстрого поиска');
    fireEvent.change(input, { target: { value: 'Ницше' } });

    fireEvent.click(screen.getByText('Искать в каталоге: «Ницше»'));

    expect(push).toHaveBeenCalledWith('/catalog?q=%D0%9D%D0%B8%D1%86%D1%88%D0%B5');
  });

  it('offers personal search only to authenticated users', () => {
    const { rerender } = render(
      React.createElement(CommandPalette, { isAuthenticated: false }),
    );
    openPalette();
    fireEvent.change(screen.getByLabelText('Запрос для быстрого поиска'), {
      target: { value: 'стоики' },
    });
    expect(screen.queryByText('Личный поиск: «стоики»')).not.toBeInTheDocument();

    rerender(React.createElement(CommandPalette, { isAuthenticated: true }));
    fireEvent.change(screen.getByLabelText('Запрос для быстрого поиска'), {
      target: { value: 'стоики' },
    });
    expect(screen.getByText('Личный поиск: «стоики»')).toBeInTheDocument();
  });
});
