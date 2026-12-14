'use client';

import { useLayoutEffect } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import {
  clearZenFrontMatterMarks,
  markZenFrontMatter,
  syncZenFrontMatterVisibility,
} from './reader-selection';
import {
  annotateReaderParagraphElements,
  findReaderParagraphByCharOffset,
  findReaderParagraphByIndex,
  scrollReaderTargetIntoView,
  setReaderScrollTop,
} from './reader-state';
import type { ReaderViewportAnchor } from './reader-view-local-state';

type UseReaderZenLifecycleParams = {
  contentHtml: string | null | undefined;
  didSaveScrollTopRef: { current: boolean };
  hasRenderableHtml: boolean;
  hideZenFrontMatter: boolean;
  isRestoringPositionRef: { current: boolean };
  isZenMode: boolean;
  readerBodyRef: RefObject<HTMLElement | null>;
  readerScrollContainerRef: RefObject<HTMLElement | null>;
  savedScrollTopRef: { current: number };
  savedViewportAnchorRef: { current: ReaderViewportAnchor | null };
  setHideZenFrontMatter: Dispatch<SetStateAction<boolean>>;
  setZenFrontMatterAvailable: Dispatch<SetStateAction<boolean>>;
};

export function useReaderZenLifecycle({
  contentHtml,
  didSaveScrollTopRef,
  hasRenderableHtml,
  hideZenFrontMatter,
  isRestoringPositionRef,
  isZenMode,
  readerBodyRef,
  readerScrollContainerRef,
  savedScrollTopRef,
  savedViewportAnchorRef,
  setHideZenFrontMatter,
  setZenFrontMatterAvailable,
}: Readonly<UseReaderZenLifecycleParams>) {
  useLayoutEffect(() => {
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
    const readerBodyElement = readerBodyRef.current;
    const scrollContainer = readerScrollContainerRef.current ?? readerBodyElement;
    const anchor = savedViewportAnchorRef.current;
    savedViewportAnchorRef.current = null;

    const releaseRestorationGuard = () => {
      isRestoringPositionRef.current = false;
    };

    if (!scrollContainer) {
      releaseRestorationGuard();
      return;
    }

    let targetElement: HTMLElement | null = null;
    if (readerBodyElement && anchor) {
      const paragraphs = annotateReaderParagraphElements(readerBodyElement);
      if (anchor.paragraphIndex !== null && anchor.paragraphIndex >= 0) {
        targetElement = findReaderParagraphByIndex(readerBodyElement, anchor.paragraphIndex);
      }
      if (!targetElement && anchor.charOffset !== null && anchor.charOffset > 0) {
        targetElement = findReaderParagraphByCharOffset(paragraphs, anchor.charOffset)?.element ?? null;
      }
      if (!targetElement && anchor.anchorId) {
        targetElement = document.getElementById(anchor.anchorId);
      }
    }

    const targetRect = targetElement?.getBoundingClientRect();
    const targetHasRect = Boolean(
      targetRect && (targetRect.height > 0 || targetRect.width > 0 || targetRect.top !== 0),
    );

    if (targetElement && anchor && (targetHasRect || anchor.fallbackScrollTop === 0)) {
      scrollReaderTargetIntoView(scrollContainer, targetElement, {
        offsetPx: anchor.viewportOffsetPx,
      });
    } else {
      setReaderScrollTop(scrollContainer, anchor?.fallbackScrollTop ?? savedScrollTopRef.current);
    }

    releaseRestorationGuard();
  }, [
    didSaveScrollTopRef,
    isRestoringPositionRef,
    isZenMode,
    readerBodyRef,
    readerScrollContainerRef,
    savedScrollTopRef,
    savedViewportAnchorRef,
  ]);
}
