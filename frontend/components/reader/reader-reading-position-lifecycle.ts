'use client';

import { useLayoutEffect } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';

import {
  annotateReaderParagraphElements,
  buildChapterReaderPositionMetrics,
  buildChunkOffset,
  buildReaderPositionMetricsForTotalChars,
  findVisibleReaderParagraph,
  resolveReaderPlaceFromElement,
  type ReaderPositionMetrics,
} from './reader-state';

function getRenderedReaderCharCount(paragraphs: ReadonlyArray<{ charOffset: number; textLength: number }>): number {
  const lastParagraph = paragraphs.at(-1);
  if (!lastParagraph) {
    return 0;
  }

  return Math.max(0, lastParagraph.charOffset + lastParagraph.textLength);
}

type UseReaderReadingPositionLifecycleParams = {
  currentPlace: ReaderCurrentPlace | null;
  descriptor: ReaderDescriptor;
  isRestoringPositionRef?: { current: boolean };
  isZenMode: boolean;
  readerBodyRef: RefObject<HTMLElement | null>;
  readerScrollContainerRef: RefObject<HTMLElement | null>;
  readerPreferences: {
    content_width: string;
    font_family: string;
    line_height: string;
    text_scale: string;
  };
  readerStateHydrated: boolean;
  readingPosition: ReaderPositionMetrics;
  setActiveSection: Dispatch<SetStateAction<ReaderCurrentPlace | null>>;
  setLiveReadingPosition: Dispatch<SetStateAction<ReaderPositionMetrics | null>>;
  setSectionReadingPosition: Dispatch<SetStateAction<ReaderPositionMetrics | null>>;
};

export function useReaderReadingPositionLifecycle({
  currentPlace,
  descriptor,
  isRestoringPositionRef,
  isZenMode,
  readerBodyRef,
  readerScrollContainerRef,
  readerPreferences,
  readerStateHydrated,
  readingPosition,
  setActiveSection,
  setLiveReadingPosition,
  setSectionReadingPosition,
}: Readonly<UseReaderReadingPositionLifecycleParams>) {
  useLayoutEffect(() => {
    const readerBodyElement = readerBodyRef.current;
    if (!readerBodyElement) {
      setSectionReadingPosition(null);
      return;
    }

    const paragraphs = annotateReaderParagraphElements(readerBodyElement);
    const nextSectionReadingPosition = buildChapterReaderPositionMetrics(
      descriptor,
      currentPlace,
      readingPosition,
      readerBodyElement,
      paragraphs,
    );

    setSectionReadingPosition((currentValue) => {
      if (!currentValue && !nextSectionReadingPosition) {
        return currentValue;
      }

      if (areReaderPositionsEqual(currentValue, nextSectionReadingPosition)) {
        return currentValue;
      }

      return nextSectionReadingPosition;
    });
  }, [currentPlace, descriptor, readerBodyRef, readingPosition, setSectionReadingPosition]);

  useLayoutEffect(() => {
    const readerBodyElement = readerBodyRef.current;
    const readerScrollContainerElement = readerScrollContainerRef.current ?? readerBodyElement;
    if (!readerBodyElement || !readerScrollContainerElement || !readerStateHydrated) {
      return;
    }

    const paragraphs = annotateReaderParagraphElements(readerBodyElement);
    if (paragraphs.length === 0) {
      return;
    }

    const updateReadingPosition = () => {
      if (isRestoringPositionRef?.current) {
        return;
      }

      const visibleParagraphs = annotateReaderParagraphElements(readerBodyElement);
      const paragraph = findVisibleReaderParagraph(readerScrollContainerElement, visibleParagraphs);
      if (!paragraph) {
        return;
      }

      const nextPlace = resolveReaderPlaceFromElement(descriptor, paragraph.element);
      if (nextPlace) {
        setActiveSection((currentValue) => {
          if (
            currentValue?.anchorId === nextPlace.anchorId &&
            currentValue.label === nextPlace.label &&
            currentValue.hint === nextPlace.hint
          ) {
            return currentValue;
          }

          return nextPlace;
        });
      }

      const renderedCharCount = getRenderedReaderCharCount(visibleParagraphs);
      const totalChars = Math.max(descriptor.content?.char_count ?? 0, renderedCharCount);
      const nextReadingPosition = buildReaderPositionMetricsForTotalChars(
        totalChars,
        {
          paragraph_index: paragraph.paragraphIndex,
          char_offset: paragraph.charOffset,
          chunk_offset: buildChunkOffset(paragraph.charOffset, readingPosition.chunkLimit),
          chunk_limit: readingPosition.chunkLimit,
        },
        null,
      );

      setLiveReadingPosition((currentValue) => {
        if (areReaderPositionsEqual(currentValue, nextReadingPosition)) {
          return currentValue;
        }

        return nextReadingPosition;
      });
    };

    readerScrollContainerElement.addEventListener('scroll', updateReadingPosition, { passive: true });
    if (globalThis.window !== undefined && !isZenMode) {
      globalThis.window.addEventListener('scroll', updateReadingPosition, { passive: true });
    }

    return () => {
      readerScrollContainerElement.removeEventListener('scroll', updateReadingPosition);
      if (globalThis.window !== undefined && !isZenMode) {
        globalThis.window.removeEventListener('scroll', updateReadingPosition);
      }
    };
  }, [
    descriptor,
    isRestoringPositionRef,
    isZenMode,
    readerBodyRef,
    readerScrollContainerRef,
    readerPreferences.content_width,
    readerPreferences.font_family,
    readerPreferences.line_height,
    readerPreferences.text_scale,
    readerStateHydrated,
    readingPosition.chunkLimit,
    setActiveSection,
    setLiveReadingPosition,
  ]);
}

function areReaderPositionsEqual(
  currentValue: ReaderPositionMetrics | null,
  nextValue: ReaderPositionMetrics | null,
): boolean {
  if (!currentValue && !nextValue) {
    return true;
  }

  if (!currentValue || !nextValue) {
    return false;
  }

  return (
    currentValue.paragraphIndex === nextValue.paragraphIndex &&
    currentValue.charOffset === nextValue.charOffset &&
    currentValue.chunkOffset === nextValue.chunkOffset &&
    currentValue.chunkLimit === nextValue.chunkLimit &&
    currentValue.pageNumber === nextValue.pageNumber &&
    currentValue.totalPages === nextValue.totalPages &&
    currentValue.progressPercent === nextValue.progressPercent &&
    currentValue.totalChars === nextValue.totalChars
  );
}
