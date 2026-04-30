'use client';

import { useLayoutEffect } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import type { ReaderState } from '@/lib/types/personalization';
import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';

import {
  annotateReaderParagraphElements,
  buildChapterReaderPositionMetrics,
  buildReaderPositionMetricsForTotalChars,
  findVisibleReaderParagraph,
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
  isZenMode: boolean;
  persistedReaderState: ReaderState | null;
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
  setLiveReadingPosition: Dispatch<SetStateAction<ReaderPositionMetrics | null>>;
  setSectionReadingPosition: Dispatch<SetStateAction<ReaderPositionMetrics | null>>;
};

export function useReaderReadingPositionLifecycle({
  currentPlace,
  descriptor,
  isZenMode,
  persistedReaderState,
  readerBodyRef,
  readerScrollContainerRef,
  readerPreferences,
  readerStateHydrated,
  readingPosition,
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

    const renderedCharCount = getRenderedReaderCharCount(paragraphs);

    const updateReadingPosition = () => {
      const paragraph = findVisibleReaderParagraph(readerScrollContainerElement, paragraphs);
      if (!paragraph) {
        return;
      }

      const nextReadingPosition = buildReaderPositionMetricsForTotalChars(
        renderedCharCount,
        {
          paragraph_index: paragraph.paragraphIndex,
          char_offset: paragraph.charOffset,
          chunk_offset: paragraph.charOffset,
          chunk_limit: readingPosition.chunkLimit,
        },
        persistedReaderState?.progress_percent ?? null,
      );

      setLiveReadingPosition((currentValue) => {
        if (areReaderPositionsEqual(currentValue, nextReadingPosition)) {
          return currentValue;
        }

        return nextReadingPosition;
      });
    };

    readerScrollContainerElement.addEventListener('scroll', updateReadingPosition);

    return () => {
      readerScrollContainerElement.removeEventListener('scroll', updateReadingPosition);
    };
  }, [
    descriptor,
    isZenMode,
    persistedReaderState?.progress_percent,
    readerBodyRef,
    readerScrollContainerRef,
    readerPreferences.content_width,
    readerPreferences.font_family,
    readerPreferences.line_height,
    readerPreferences.text_scale,
    readerStateHydrated,
    readingPosition.chunkLimit,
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
    currentValue.progressPercent === nextValue.progressPercent
  );
}
