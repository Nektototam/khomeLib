import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useReaderKeyboardShortcuts } from '@/components/reader/reader-keyboard-shortcuts';

function dispatchKeyDown(init: KeyboardEventInit) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  globalThis.dispatchEvent(event);
  return event;
}

describe('useReaderKeyboardShortcuts', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('opens in-reader search on Ctrl+F even when focus is in an input', () => {
    const openSearch = vi.fn();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    renderHook(() =>
      useReaderKeyboardShortcuts({
        closeZenMode: vi.fn(),
        goToNextPage: vi.fn(() => true),
        goToPreviousPage: vi.fn(() => true),
        isZenMode: false,
        openSearch,
      }),
    );

    const event = new KeyboardEvent('keydown', {
      key: 'f',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(openSearch).toHaveBeenCalledTimes(1);
  });

  it('opens in-reader search on / when the target is not interactive', () => {
    const openSearch = vi.fn();

    renderHook(() =>
      useReaderKeyboardShortcuts({
        closeZenMode: vi.fn(),
        goToNextPage: vi.fn(() => true),
        goToPreviousPage: vi.fn(() => true),
        isZenMode: false,
        openSearch,
      }),
    );

    const event = dispatchKeyDown({ key: '/' });

    expect(event.defaultPrevented).toBe(true);
    expect(openSearch).toHaveBeenCalledTimes(1);
  });

  it('does not steal / when typing in an input', () => {
    const openSearch = vi.fn();
    const input = document.createElement('input');
    document.body.appendChild(input);

    renderHook(() =>
      useReaderKeyboardShortcuts({
        closeZenMode: vi.fn(),
        goToNextPage: vi.fn(() => true),
        goToPreviousPage: vi.fn(() => true),
        isZenMode: false,
        openSearch,
      }),
    );

    input.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));

    expect(openSearch).not.toHaveBeenCalled();
  });

  it('focuses the reader search input after Ctrl+F', () => {
    vi.useFakeTimers();
    const openSearch = vi.fn();
    const searchInput = document.createElement('input');
    searchInput.id = 'reader-search-input';
    document.body.appendChild(searchInput);

    renderHook(() =>
      useReaderKeyboardShortcuts({
        closeZenMode: vi.fn(),
        goToNextPage: vi.fn(() => true),
        goToPreviousPage: vi.fn(() => true),
        isZenMode: false,
        openSearch,
      }),
    );

    dispatchKeyDown({ key: 'f', metaKey: true });
    act(() => {
      vi.runAllTimers();
    });

    expect(document.activeElement).toBe(searchInput);
  });
});
