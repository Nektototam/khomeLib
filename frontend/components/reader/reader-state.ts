'use client';

export { useTrackHtmlActiveSection } from './reader-active-section';

export {
  areReaderPreferencesEqual,
  DEFAULT_READER_PREFERENCES_V1,
  mergeReaderPreferencesIntoViewPreferences,
  normalizeReaderPreferencesV1,
  resolveEffectiveReaderPreferencesV1,
} from './reader-preferences';
export {
  activateReaderSearchResult,
  annotateReaderParagraphElements,
  areReaderSearchSessionsEquivalent,
  buildReaderSearchPresentationState,
  buildSearchableReaderBlocks,
  clearActiveReaderSearchResult,
  createIdleReaderSearchSession,
  createReaderSearchSession,
  findReaderParagraphByIndex,
  findReaderSearchBlockElement,
  findReaderSearchMatches,
  markActiveReaderSearchResult,
  moveReaderSearchSelection,
  normalizeReaderSearchQuery,
  setReaderSearchVisibility,
  type MatchResult,
  type ReaderParagraphElement,
  type ReaderSearchBoundary,
  type ReaderSearchSession,
  type ReaderSearchStatus,
  type SearchPresentationState,
  type SearchableBlock,
} from './reader-search';
export {
  buildAdjacentReaderPositionMetrics,
  buildChapterReaderPositionMetrics,
  buildChunkOffset,
  buildLocationSignature,
  buildPreciseReaderLocator,
  buildReaderPositionMetricsForTotalChars,
  buildReaderPositionMetrics,
  buildReaderProgressLabel,
  findReaderParagraphByCharOffset,
  findVisibleReaderParagraph,
  formatReaderPageLabel,
  getChapterHint,
  getDefaultCurrentPlace,
  isReaderCharacterCountHint,
  mergePreciseReaderLocator,
  resolveReaderPlaceFromElement,
  STANDARD_READER_PAGE_CHAR_LIMIT,
  type ReaderPositionMetrics,
} from './reader-navigation';
export {
  buildReaderStatePayload,
  buildResumeTarget,
  buildSavedPlaceFromSelection,
  buildSavedPlaceHref,
  buildSavedPlaceId,
  computeProgressPercent,
  getStateCurrentPlace,
  mergeSavedPlaces,
  sanitizeSavedPlaces,
  serializeSavedPlaces,
} from './reader-persistence';
export {
  useHydrateReaderState,
  usePersistReaderProgress,
} from './reader-persistence-hooks';
export {
  getReaderScrollTop,
  getReaderViewportBounds,
  isElementInternallyScrollable,
  scrollReaderTargetIntoView,
  setReaderScrollTop,
  useResumeAnchorScroll,
} from './reader-scroll';

export function formatDateTime(value: string | null): string {
  if (!value) {
    return 'ещё нет активности';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function splitPlainText(text: string): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((segment) => segment.trim())
    .filter(Boolean);

  if (paragraphs.length > 0) {
    return paragraphs;
  }

  return text
    .split('\n')
    .map((segment) => segment.trim())
    .filter(Boolean);
}
