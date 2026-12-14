'use client';

import { useEffect } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import { readSelectionSnapshotFromElement, type ReaderSelectionSnapshot } from './reader-selection';

type UseReaderSelectionLifecycleParams = {
  currentLocationSignature: string | null;
  handleCloseSelectionPopover: () => void;
  isSelectionGestureActiveRef: { current: boolean };
  pendingSelectionRef: { current: ReaderSelectionSnapshot | null };
  readerBodyRef: RefObject<HTMLElement | null>;
  selectionPopover: ReaderSelectionSnapshot | null;
  setSelectionFeedback: Dispatch<SetStateAction<string | null>>;
  setSelectionPopover: Dispatch<SetStateAction<ReaderSelectionSnapshot | null>>;
};

export function useReaderSelectionLifecycle({
  currentLocationSignature,
  handleCloseSelectionPopover,
  isSelectionGestureActiveRef,
  pendingSelectionRef,
  readerBodyRef,
  selectionPopover,
  setSelectionFeedback,
  setSelectionPopover,
}: Readonly<UseReaderSelectionLifecycleParams>) {
  useEffect(() => {
    if (globalThis.document === undefined) {
      return;
    }

    const commitSelectionSnapshot = () => {
      const nextSelection = readSelectionSnapshotFromElement(readerBodyRef.current);
      pendingSelectionRef.current = nextSelection;
      setSelectionPopover(nextSelection);
      setSelectionFeedback(null);
    };

    const handleSelectionChange = () => {
      pendingSelectionRef.current = readSelectionSnapshotFromElement(readerBodyRef.current);
      if (isSelectionGestureActiveRef.current) {
        return;
      }

      commitSelectionSnapshot();
    };

    const handleSelectionGestureEnd = () => {
      if (!isSelectionGestureActiveRef.current) {
        return;
      }

      isSelectionGestureActiveRef.current = false;
      if (typeof globalThis.queueMicrotask === 'function') {
        globalThis.queueMicrotask(commitSelectionSnapshot);
        return;
      }

      Promise.resolve().then(commitSelectionSnapshot);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    globalThis.addEventListener('pointerup', handleSelectionGestureEnd, true);
    globalThis.addEventListener('pointercancel', handleSelectionGestureEnd, true);
    globalThis.addEventListener('mouseup', handleSelectionGestureEnd, true);
    globalThis.addEventListener('touchend', handleSelectionGestureEnd, true);

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      globalThis.removeEventListener('pointerup', handleSelectionGestureEnd, true);
      globalThis.removeEventListener('pointercancel', handleSelectionGestureEnd, true);
      globalThis.removeEventListener('mouseup', handleSelectionGestureEnd, true);
      globalThis.removeEventListener('touchend', handleSelectionGestureEnd, true);
    };
  }, [isSelectionGestureActiveRef, pendingSelectionRef, readerBodyRef, setSelectionFeedback, setSelectionPopover]);

  useEffect(() => {
    if (!selectionPopover) {
      return;
    }

    const readerBodyElement = readerBodyRef.current;
    const initialWindowScrollY = globalThis.window?.scrollY ?? 0;
    const initialBodyScrollTop = readerBodyElement?.scrollTop ?? 0;
    const initialWindowWidth = globalThis.window?.innerWidth ?? 0;

    const isCoarsePointer =
      typeof globalThis.window?.matchMedia === 'function' &&
      globalThis.window.matchMedia('(pointer: coarse)').matches;

    const handleScrollDismiss = () => {
      if (isCoarsePointer) {
        const windowDelta = Math.abs((globalThis.window?.scrollY ?? 0) - initialWindowScrollY);
        const bodyDelta = Math.abs((readerBodyElement?.scrollTop ?? 0) - initialBodyScrollTop);
        if (windowDelta < 24 && bodyDelta < 24) {
          return;
        }
      }

      setSelectionPopover(null);
      setSelectionFeedback(null);
    };

    const handleResizeDismiss = () => {
      const nextWidth = globalThis.window?.innerWidth ?? 0;
      // Ignore vertical-only viewport resizes caused by mobile/tablet address bars.
      if (Math.abs(nextWidth - initialWindowWidth) < 2) {
        return;
      }

      handleCloseSelectionPopover();
    };

    globalThis.addEventListener('scroll', handleScrollDismiss, true);
    globalThis.addEventListener('resize', handleResizeDismiss);
    readerBodyElement?.addEventListener('scroll', handleScrollDismiss);

    return () => {
      globalThis.removeEventListener('scroll', handleScrollDismiss, true);
      globalThis.removeEventListener('resize', handleResizeDismiss);
      readerBodyElement?.removeEventListener('scroll', handleScrollDismiss);
    };
  }, [
    handleCloseSelectionPopover,
    readerBodyRef,
    selectionPopover,
    setSelectionFeedback,
    setSelectionPopover,
  ]);

  useEffect(() => {
    if (!selectionPopover) {
      return;
    }

    setSelectionFeedback(null);
  }, [currentLocationSignature, selectionPopover, setSelectionFeedback]);
}
