'use client';

import { useEffect } from 'react';

function isInteractiveReaderShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return Boolean(
    target.closest(
      'button, a, input, textarea, select, summary, [role="button"], [contenteditable="true"]',
    ),
  );
}

type UseReaderKeyboardShortcutsParams = {
  closeZenMode: () => void;
  goToNextPage: () => boolean;
  goToPreviousPage: () => boolean;
  isZenMode: boolean;
  openSearch: () => void;
};

export function useReaderKeyboardShortcuts({
  closeZenMode,
  goToNextPage,
  goToPreviousPage,
  isZenMode,
  openSearch,
}: Readonly<UseReaderKeyboardShortcutsParams>) {
  useEffect(() => {
    if (globalThis.window === undefined) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey) {
        return;
      }

      const isFindShortcut =
        (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'f';
      if (isFindShortcut) {
        event.preventDefault();
        openSearch();
        globalThis.window.setTimeout(() => {
          globalThis.document.getElementById('reader-search-input')?.focus();
        }, 0);
        return;
      }

      if (event.ctrlKey || event.metaKey) {
        return;
      }

      if (isInteractiveReaderShortcutTarget(event.target)) {
        return;
      }

      if (event.key === '/') {
        event.preventDefault();
        openSearch();
        globalThis.window.setTimeout(() => {
          globalThis.document.getElementById('reader-search-input')?.focus();
        }, 0);
        return;
      }

      if (isZenMode && event.key === 'Escape') {
        event.preventDefault();
        closeZenMode();
        return;
      }

      const isSpaceKey = event.key === ' ' || event.key === 'Spacebar';
      const shouldGoBackward =
        event.key === 'ArrowLeft' ||
        event.key === 'PageUp' ||
        (isZenMode && isSpaceKey && event.shiftKey);
      const shouldGoForward =
        event.key === 'ArrowRight' ||
        event.key === 'PageDown' ||
        (isZenMode && isSpaceKey && !event.shiftKey);

      if (!shouldGoBackward && !shouldGoForward) {
        return;
      }

      event.preventDefault();
      if (shouldGoBackward) {
        goToPreviousPage();
        return;
      }

      goToNextPage();
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeZenMode, goToNextPage, goToPreviousPage, isZenMode, openSearch]);
}
