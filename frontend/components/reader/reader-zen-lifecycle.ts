'use client';

import { useEffect, useLayoutEffect } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import {
  clearZenFrontMatterMarks,
  markZenFrontMatter,
  syncZenFrontMatterVisibility,
} from './reader-selection';

type UseReaderZenLifecycleParams = {
  contentHtml: string | null | undefined;
  didSaveScrollTopRef: { current: boolean };
  hasRenderableHtml: boolean;
  hideZenFrontMatter: boolean;
  isZenMode: boolean;
  readerBodyRef: RefObject<HTMLElement | null>;
  readerScrollContainerRef: RefObject<HTMLElement | null>;
  savedScrollTopRef: { current: number };
  setHideZenFrontMatter: Dispatch<SetStateAction<boolean>>;
  setZenFrontMatterAvailable: Dispatch<SetStateAction<boolean>>;
};

export function useReaderZenLifecycle({
  contentHtml,
  didSaveScrollTopRef,
  hasRenderableHtml,
  hideZenFrontMatter,
  isZenMode,
  readerBodyRef,
  readerScrollContainerRef,
  savedScrollTopRef,
  setHideZenFrontMatter,
  setZenFrontMatterAvailable,
}: Readonly<UseReaderZenLifecycleParams>) {
  useEffect(() => {
    if (globalThis.document === undefined) {
      return;
    }

    const previousOverflow = document.body.style.overflow;

    if (isZenMode) {
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isZenMode]);

  useLayoutEffect(() => {
    const readerBodyElement = readerBodyRef.current;

    if (!isZenMode || !hasRenderableHtml) {
      setZenFrontMatterAvailable(false);
      setHideZenFrontMatter(false);
      clearZenFrontMatterMarks(readerBodyElement);
      return;
    }

    const hasFrontMatter = markZenFrontMatter(readerBodyElement);
    syncZenFrontMatterVisibility(readerBodyElement, hasFrontMatter && hideZenFrontMatter);
    setZenFrontMatterAvailable(hasFrontMatter);

    if (!hasFrontMatter) {
      setHideZenFrontMatter(false);
    }

    return () => {
      clearZenFrontMatterMarks(readerBodyElement);
    };
  }, [
    contentHtml,
    hasRenderableHtml,
    hideZenFrontMatter,
    isZenMode,
    readerBodyRef,
    setHideZenFrontMatter,
    setZenFrontMatterAvailable,
  ]);

  useLayoutEffect(() => {
    if (!didSaveScrollTopRef.current) {
      return;
    }

    didSaveScrollTopRef.current = false;
    const scrollContainer = readerScrollContainerRef.current ?? readerBodyRef.current;
    if (!scrollContainer) {
      return;
    }

    scrollContainer.scrollTop = savedScrollTopRef.current;
  }, [didSaveScrollTopRef, isZenMode, readerBodyRef, readerScrollContainerRef, savedScrollTopRef]);
}
