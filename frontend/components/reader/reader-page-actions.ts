'use client';

import { useCallback } from 'react';

import type { ReaderDescriptor } from '@/lib/types/reader';

import {
  annotateReaderParagraphElements,
  buildAdjacentReaderPositionMetrics,
  findReaderParagraphByCharOffset,
  scrollReaderTargetIntoView,
  type ReaderPositionMetrics,
} from './reader-state';

type UseReaderPageActionsParams = {
  descriptor: ReaderDescriptor;
  dismissSelectionPopover: (clearSelection?: boolean) => void;
  readerBodyRef: React.RefObject<HTMLElement | null>;
  readingPosition: ReaderPositionMetrics;
  setLiveReadingPosition: React.Dispatch<React.SetStateAction<ReaderPositionMetrics | null>>;
};

export function useReaderPageActions({
  descriptor,
  dismissSelectionPopover,
  readerBodyRef,
  readingPosition,
  setLiveReadingPosition,
}: Readonly<UseReaderPageActionsParams>) {
  const navigateReaderPage = useCallback(
    (direction: -1 | 1) => {
      const readerBodyElement = readerBodyRef.current;
      if (!readerBodyElement) {
        return false;
      }

      const paragraphs = annotateReaderParagraphElements(readerBodyElement);
      if (paragraphs.length === 0) {
        return false;
      }

      const targetParagraph = findReaderParagraphByCharOffset(
        paragraphs,
        readingPosition.chunkOffset + direction * readingPosition.chunkLimit,
      );
      const nextReadingPosition = buildAdjacentReaderPositionMetrics(
        descriptor,
        readingPosition,
        direction,
        targetParagraph,
      );

      if (!nextReadingPosition) {
        return false;
      }

      dismissSelectionPopover(true);
      setLiveReadingPosition(nextReadingPosition);

      if (!scrollReaderTargetIntoView(readerBodyElement, targetParagraph?.element)) {
        readerBodyElement.scrollTop = nextReadingPosition.chunkOffset;
      }

      return true;
    },
    [descriptor, dismissSelectionPopover, readerBodyRef, readingPosition, setLiveReadingPosition],
  );

  const goToNextPage = useCallback(() => navigateReaderPage(1), [navigateReaderPage]);
  const goToPreviousPage = useCallback(() => navigateReaderPage(-1), [navigateReaderPage]);

  return {
    goToNextPage,
    goToPreviousPage,
    navigateReaderPage,
  };
}
