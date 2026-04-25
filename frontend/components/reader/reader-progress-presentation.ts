import {
  buildReaderProgressLabel,
  formatReaderPageLabel,
  type ReaderPositionMetrics,
} from './reader-state';

type BuildReaderProgressPresentationParams = {
  readingPosition: ReaderPositionMetrics;
  sectionReadingPosition: ReaderPositionMetrics | null;
};

export function buildReaderProgressPresentation({
  readingPosition,
  sectionReadingPosition,
}: Readonly<BuildReaderProgressPresentationParams>) {
  const currentPageLabel = formatReaderPageLabel(
    readingPosition.pageNumber,
    readingPosition.totalPages,
  );
  const currentProgressLabel = buildReaderProgressLabel(readingPosition);
  const hasSectionScopedProgress = Boolean(
    sectionReadingPosition &&
      (sectionReadingPosition.pageNumber !== readingPosition.pageNumber ||
        sectionReadingPosition.totalPages !== readingPosition.totalPages ||
        sectionReadingPosition.progressPercent !== readingPosition.progressPercent),
  );

  const normalModeProgressLabel =
    hasSectionScopedProgress && sectionReadingPosition
      ? `В разделе: ${buildReaderProgressLabel(sectionReadingPosition)}`
      : currentProgressLabel;

  return {
    canGoToNextPage: readingPosition.pageNumber < readingPosition.totalPages,
    canGoToPreviousPage: readingPosition.pageNumber > 1,
    currentPageLabel,
    currentProgressLabel,
    hasSectionScopedProgress,
    normalModeProgressLabel,
    normalModeSecondaryProgressLabel: hasSectionScopedProgress
      ? `По книге: ${currentProgressLabel}`
      : null,
  };
}
