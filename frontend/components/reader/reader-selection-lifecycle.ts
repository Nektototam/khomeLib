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
    globalThis.addEventListener('mouseup', handleSelectionGestureEnd, true);

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      globalThis.removeEventListener('pointerup', handleSelectionGestureEnd, true);
      globalThis.removeEventListener('mouseup', handleSelectionGestureEnd, true);
    };
  }, [isSelectionGestureActiveRef, pendingSelectionRef, readerBodyRef, setSelectionFeedback, setSelectionPopover]);

  useEffect(() => {
    if (!selectionPopover) {
      return;
    }

    const readerBodyElement = readerBodyRef.current;

    globalThis.addEventListener('scroll', handleCloseSelectionPopover, true);
    globalThis.addEventListener('resize', handleCloseSelectionPopover);
    readerBodyElement?.addEventListener('scroll', handleCloseSelectionPopover);

    return () => {
      globalThis.removeEventListener('scroll', handleCloseSelectionPopover, true);
      globalThis.removeEventListener('resize', handleCloseSelectionPopover);
      readerBodyElement?.removeEventListener('scroll', handleCloseSelectionPopover);
    };
  }, [handleCloseSelectionPopover, readerBodyRef, selectionPopover]);

  useEffect(() => {
    if (!selectionPopover) {
      return;
    }

    setSelectionFeedback(null);
  }, [currentLocationSignature, selectionPopover, setSelectionFeedback]);
}
