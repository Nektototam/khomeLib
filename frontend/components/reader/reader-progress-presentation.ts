import {
  buildReaderProgressLabel,
  formatReaderPageLabel,
  type ReaderPositionMetrics,
} from './reader-state';

const SECTION_PROGRESS_PREFIX = 'В разделе: ';
const GENERIC_READER_LOCATION_LABELS = new Set([
  'Полный текст',
  'Продолжить чтение',
  'Последнее место',
  'Текущее место',
]);

type BuildReaderProgressPresentationParams = {
  readingPosition: ReaderPositionMetrics;
  sectionReadingPosition: ReaderPositionMetrics | null;
};

export function getReaderLocationLabel(label: string | null | undefined): string | null {
  const trimmed = label?.trim() ?? '';
  if (!trimmed || GENERIC_READER_LOCATION_LABELS.has(trimmed)) {
    return null;
  }

  return trimmed;
}

export function buildZenToolbarProgress(
  locationLabel: string | null,
  normalModeProgressLabel: string,
): { locationLabel: string | null; pageLabel: string } {
  if (!locationLabel) {
    return { locationLabel: null, pageLabel: normalModeProgressLabel };
  }

  return {
    locationLabel,
    pageLabel: normalModeProgressLabel.startsWith(SECTION_PROGRESS_PREFIX)
      ? normalModeProgressLabel.slice(SECTION_PROGRESS_PREFIX.length)
      : normalModeProgressLabel,
  };
}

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
