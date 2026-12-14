'use client';

import { useCallback } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';

import {
  annotateReaderParagraphElements,
  buildChunkOffset,
  buildReaderPositionMetricsForTotalChars,
  findVisibleReaderParagraph,
  getReaderScrollTop,
  getReaderViewportBounds,
  resolveReaderPlaceFromElement,
  type ReaderPositionMetrics,
} from './reader-state';
import type { ReaderViewportAnchor } from './reader-view-local-state';

type UseReaderZenActionsParams = {
  currentPlace: ReaderCurrentPlace | null;
  descriptor: ReaderDescriptor;
  didSaveScrollTopRef: { current: boolean };
  dismissSelectionPopover: (clearSelection?: boolean) => void;
  isRestoringPositionRef: { current: boolean };
  readerBodyRef: RefObject<HTMLElement | null>;
  readerScrollContainerRef: RefObject<HTMLElement | null>;
  readingPosition: ReaderPositionMetrics;
  savedScrollTopRef: { current: number };
  savedViewportAnchorRef: { current: ReaderViewportAnchor | null };
  setActiveSection: Dispatch<SetStateAction<ReaderCurrentPlace | null>>;
  setHideZenFrontMatter: Dispatch<SetStateAction<boolean>>;
  setIsZenMode: Dispatch<SetStateAction<boolean>>;
  setIsZenSavedPlacesOpen: Dispatch<SetStateAction<boolean>>;
  setLiveReadingPosition: Dispatch<SetStateAction<ReaderPositionMetrics | null>>;
};

export function useReaderZenActions({
  currentPlace,
  descriptor,
  didSaveScrollTopRef,
  dismissSelectionPopover,
  isRestoringPositionRef,
  readerBodyRef,
  readerScrollContainerRef,
  readingPosition,
  savedScrollTopRef,
  savedViewportAnchorRef,
  setActiveSection,
  setHideZenFrontMatter,
  setIsZenMode,
  setIsZenSavedPlacesOpen,
  setLiveReadingPosition,
}: Readonly<UseReaderZenActionsParams>) {
  const captureCurrentViewportAnchor = useCallback(() => {
    const readerBodyElement = readerBodyRef.current;
    const scrollContainer = readerScrollContainerRef.current ?? readerBodyElement;
    const fallbackScrollTop = getReaderScrollTop(scrollContainer);
    savedScrollTopRef.current = fallbackScrollTop;

    if (!readerBodyElement || !scrollContainer) {
      savedViewportAnchorRef.current = {
        paragraphIndex: readingPosition.paragraphIndex,
        charOffset: readingPosition.charOffset,
        anchorId: currentPlace?.anchorId ?? null,
        viewportOffsetPx: 0,
        fallbackScrollTop,
      };
      return;
    }

    const paragraphs = annotateReaderParagraphElements(readerBodyElement);
    const hasMeasurableParagraphs = paragraphs.some(({ element }) => {
      const rect = element.getBoundingClientRect();
      return rect.height > 0 || rect.width > 0;
    });
    const visibleParagraph = hasMeasurableParagraphs
      ? findVisibleReaderParagraph(scrollContainer, paragraphs)
      : null;

    if (!visibleParagraph) {
      savedViewportAnchorRef.current = {
        paragraphIndex: readingPosition.paragraphIndex,
        charOffset: readingPosition.charOffset,
        anchorId: currentPlace?.anchorId ?? null,
        viewportOffsetPx: 0,
        fallbackScrollTop,
      };
      return;
    }

    const viewport = getReaderViewportBounds(scrollContainer);
    const paragraphRect = visibleParagraph.element.getBoundingClientRect();
    const rawOffset = Number.isFinite(paragraphRect.top) ? paragraphRect.top - viewport.top : 0;
    const maxOffset = Math.max(0, Math.round(viewport.height * 0.45));
    const minOffset = -Math.max(0, Math.round(paragraphRect.height * 0.85));
    const viewportOffsetPx = Math.max(minOffset, Math.min(maxOffset, Math.round(rawOffset)));

    const resolvedPlace = resolveReaderPlaceFromElement(descriptor, visibleParagraph.element);
    if (resolvedPlace) {
      setActiveSection(resolvedPlace);
    }

    const lastParagraph = paragraphs.at(-1);
    const renderedCharCount = lastParagraph
      ? Math.max(0, lastParagraph.charOffset + lastParagraph.textLength)
      : 0;
    const totalChars = Math.max(descriptor.content?.char_count ?? 0, renderedCharCount);
    setLiveReadingPosition(
      buildReaderPositionMetricsForTotalChars(
        totalChars,
        {
          paragraph_index: visibleParagraph.paragraphIndex,
          char_offset: visibleParagraph.charOffset,
          chunk_offset: buildChunkOffset(visibleParagraph.charOffset, readingPosition.chunkLimit),
          chunk_limit: readingPosition.chunkLimit,
        },
        null,
      ),
    );

    savedViewportAnchorRef.current = {
      paragraphIndex: visibleParagraph.paragraphIndex,
      charOffset: visibleParagraph.charOffset,
      anchorId: resolvedPlace?.anchorId ?? currentPlace?.anchorId ?? null,
      viewportOffsetPx,
      fallbackScrollTop,
    };
  }, [
    currentPlace?.anchorId,
    descriptor,
    readerBodyRef,
    readerScrollContainerRef,
    readingPosition.charOffset,
    readingPosition.chunkLimit,
    readingPosition.paragraphIndex,
    savedScrollTopRef,
    savedViewportAnchorRef,
    setActiveSection,
    setLiveReadingPosition,
  ]);

  const openZenMode = useCallback(() => {
    captureCurrentViewportAnchor();
    didSaveScrollTopRef.current = true;
    isRestoringPositionRef.current = true;
    dismissSelectionPopover(true);
    setIsZenSavedPlacesOpen(false);
    setIsZenMode(true);
  }, [
    captureCurrentViewportAnchor,
    didSaveScrollTopRef,
    dismissSelectionPopover,
    isRestoringPositionRef,
    setIsZenMode,
    setIsZenSavedPlacesOpen,
  ]);

  const closeZenMode = useCallback(() => {
    captureCurrentViewportAnchor();
    didSaveScrollTopRef.current = true;
    isRestoringPositionRef.current = true;
    dismissSelectionPopover(true);
    setIsZenSavedPlacesOpen(false);
    setIsZenMode(false);
  }, [
    captureCurrentViewportAnchor,
    didSaveScrollTopRef,
    dismissSelectionPopover,
    isRestoringPositionRef,
    setIsZenMode,
    setIsZenSavedPlacesOpen,
  ]);

  const toggleZenSavedPlaces = useCallback(() => {
    setIsZenSavedPlacesOpen((currentValue) => !currentValue);
  }, [setIsZenSavedPlacesOpen]);

  const toggleZenFrontMatter = useCallback(() => {
    setHideZenFrontMatter((currentValue) => !currentValue);
  }, [setHideZenFrontMatter]);

  return {
    closeZenMode,
    openZenMode,
    toggleZenFrontMatter,
    toggleZenSavedPlaces,
  };
}
