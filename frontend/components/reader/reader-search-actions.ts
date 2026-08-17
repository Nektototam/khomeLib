'use client';

import { useCallback, useLayoutEffect } from 'react';

import type { ReaderPreferencesV1 } from '@/lib/types/personalization';
import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';

import {
  buildChunkOffset,
  buildReaderPositionMetricsForTotalChars,
  getChapterHint,
  type ReaderPositionMetrics,
} from './reader-navigation';
import {
  activateReaderSearchResult,
  annotateReaderParagraphElements,
  areReaderSearchSessionsEquivalent,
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
  type ReaderSearchSession,
} from './reader-search';
import { scrollReaderTargetIntoView } from './reader-scroll';

type UseReaderSearchActionsParams = {
  currentPlace: ReaderCurrentPlace | null;
  descriptor: ReaderDescriptor;
  dismissSelectionPopover: (clearSelection?: boolean) => void;
  hideZenFrontMatter: boolean;
  isZenMode: boolean;
  persistedProgressPercent: number | null | undefined;
  readerBodyRef: React.RefObject<HTMLElement | null>;
  readerScrollContainerRef: React.RefObject<HTMLElement | null>;
  readerPreferences: ReaderPreferencesV1;
  readerSearchSession: ReaderSearchSession;
  readingPosition: ReaderPositionMetrics;
  setActiveSection: React.Dispatch<React.SetStateAction<ReaderCurrentPlace | null>>;
  setLiveReadingPosition: React.Dispatch<React.SetStateAction<ReaderPositionMetrics | null>>;
  setReaderSearchSession: React.Dispatch<React.SetStateAction<ReaderSearchSession>>;
  showSearchHighlights: boolean;
};

export function useReaderSearchActions({
  currentPlace,
  descriptor,
  dismissSelectionPopover,
  hideZenFrontMatter,
  isZenMode,
  persistedProgressPercent,
  readerBodyRef,
  readerScrollContainerRef,
  readerPreferences,
  readerSearchSession,
  readingPosition,
  setActiveSection,
  setLiveReadingPosition,
  setReaderSearchSession,
  showSearchHighlights,
}: Readonly<UseReaderSearchActionsParams>) {
  const syncReaderSearchHighlights = useCallback(
    (results: ReaderSearchSession['results'], shouldShowHighlights: boolean) => {
      const readerBodyElement = readerBodyRef.current;
      if (!readerBodyElement) {
        return null;
      }

      clearActiveReaderSearchResult(readerBodyElement);

      const highlightedElements = Array.from(
        readerBodyElement.querySelectorAll<HTMLElement>(
          '.reader-search-match, .reader-search-match-active',
        ),
      );
      highlightedElements.forEach((element) => {
        element.classList.remove('reader-search-match', 'reader-search-match-active');
        delete element.dataset.readerSearchMatchState;
      });

      if (!shouldShowHighlights) {
        return null;
      }

      annotateReaderParagraphElements(readerBodyElement);
      const activeResult = results.find((result) => result.isActive) ?? null;

      for (const result of results) {
        const matchElement =
          findReaderParagraphByIndex(readerBodyElement, result.paragraphIndex) ??
          findReaderSearchBlockElement(readerBodyElement, result.blockId);
        if (!matchElement) {
          continue;
        }

        matchElement.classList.add('reader-search-match');
        matchElement.dataset.readerSearchMatchState = result.isActive ? 'active' : 'match';
        if (result.isActive) {
          matchElement.classList.add('reader-search-match-active');
        }
      }

      return markActiveReaderSearchResult(readerBodyElement, activeResult);
    },
    [readerBodyRef],
  );

  useLayoutEffect(() => {
    syncReaderSearchHighlights(readerSearchSession.results, showSearchHighlights);
  });

  const activateReaderSearchMatch = useCallback(
    (session: ReaderSearchSession, resultId: string) => {
      const activeResult = session.results.find((result) => result.id === resultId);
      if (!activeResult) {
        return false;
      }

      const nextReadingPosition = buildReaderPositionMetricsForTotalChars(
        Math.max(readingPosition.totalChars, descriptor.content?.char_count ?? 0),
        {
          paragraph_index: activeResult.paragraphIndex ?? readingPosition.paragraphIndex,
          char_offset: activeResult.absoluteCharOffset,
          chunk_offset: buildChunkOffset(activeResult.absoluteCharOffset, readingPosition.chunkLimit),
          chunk_limit: readingPosition.chunkLimit,
        },
        persistedProgressPercent ?? null,
      );

      dismissSelectionPopover(true);
      setLiveReadingPosition(nextReadingPosition);

      const chapter = activeResult.anchorId
        ? descriptor.chapters.find((item) => item.id === activeResult.anchorId)
        : null;
      const chapterHint = activeResult.anchorId
        ? getChapterHint(descriptor, activeResult.anchorId)
        : currentPlace?.hint ?? null;

      if (activeResult.anchorId) {
        setActiveSection({
          label: chapter?.title ?? currentPlace?.label ?? 'Текущее место',
          hint: chapterHint,
          anchorId: activeResult.anchorId,
        });
      }

      const readerBodyElement = readerBodyRef.current;
      if (!readerBodyElement) {
        return true;
      }
      const readerScrollContainerElement = readerScrollContainerRef.current ?? readerBodyElement;

      annotateReaderParagraphElements(readerBodyElement);

      const targetElement =
        findReaderParagraphByIndex(readerBodyElement, activeResult.paragraphIndex) ??
        findReaderSearchBlockElement(readerBodyElement, activeResult.blockId);

      const activeTargetElement = syncReaderSearchHighlights(
        session.results,
        session.isOpen && session.status === 'results',
      );

      const scrollTargetElement = activeTargetElement ?? targetElement;

      if (
        !scrollReaderTargetIntoView(readerScrollContainerElement, scrollTargetElement, {
          center: isZenMode,
        })
      ) {
        if (scrollTargetElement && typeof scrollTargetElement.scrollIntoView === 'function') {
          scrollTargetElement.scrollIntoView({
            block: isZenMode ? 'center' : 'start',
            behavior: 'auto',
          });
        }
      }

      return true;
    },
    [
      currentPlace?.hint,
      currentPlace?.label,
      descriptor,
      dismissSelectionPopover,
      isZenMode,
      persistedProgressPercent,
      readerBodyRef,
      readerScrollContainerRef,
      readingPosition.chunkLimit,
      readingPosition.paragraphIndex,
      setActiveSection,
      setLiveReadingPosition,
      syncReaderSearchHighlights,
    ],
  );

  const setActiveReaderSearchIndex = useCallback(
    (nextIndex: number) => {
      if (readerSearchSession.status !== 'results') {
        return false;
      }

      const nextSession = activateReaderSearchResult(readerSearchSession, nextIndex);
      const activeResult = nextSession.results[nextSession.activeMatchIndex];
      if (!activeResult) {
        return false;
      }

      setReaderSearchSession(nextSession);
      return activateReaderSearchMatch(nextSession, activeResult.id);
    },
    [activateReaderSearchMatch, readerSearchSession, setReaderSearchSession],
  );

  const handleReaderSearchInputChange = useCallback(
    (value: string) => {
      setReaderSearchSession((currentValue) => ({
        ...currentValue,
        isOpen: true,
        query: value,
      }));
    },
    [setReaderSearchSession],
  );

  const recomputeReaderSearchSession = useCallback(
    (options?: { preserveVisibility?: boolean }) => {
      if (!readerSearchSession.submittedQuery) {
        return null;
      }

      const results = findReaderSearchMatches(
        buildSearchableReaderBlocks(readerBodyRef.current),
        readerSearchSession.submittedQuery,
      );
      const nextSession = createReaderSearchSession(readerSearchSession.submittedQuery, results, {
        activeMatchIndex: readerSearchSession.activeMatchIndex,
        isOpen: options?.preserveVisibility === false ? true : readerSearchSession.isOpen,
        normalizedQuery: readerSearchSession.normalizedQuery,
      });

      if (areReaderSearchSessionsEquivalent(readerSearchSession, nextSession)) {
        return readerSearchSession;
      }

      setReaderSearchSession(nextSession);
      return nextSession;
    },
    [readerBodyRef, readerSearchSession, setReaderSearchSession],
  );

  const handleSubmitReaderSearch = useCallback(() => {
    const readerBodyElement = readerBodyRef.current;
    const query = readerSearchSession.query;
    const normalizedQuery = normalizeReaderSearchQuery(query);

    if (!normalizedQuery) {
      setReaderSearchSession(createIdleReaderSearchSession(query, true));
      return;
    }

    const nextSession = createReaderSearchSession(
      query,
      findReaderSearchMatches(buildSearchableReaderBlocks(readerBodyElement), query),
      {
        isOpen: true,
        normalizedQuery,
      },
    );
    setReaderSearchSession(nextSession);

    if (nextSession.status !== 'results' || !nextSession.activeMatchId) {
      return;
    }

    activateReaderSearchMatch(nextSession, nextSession.activeMatchId);
  }, [activateReaderSearchMatch, readerBodyRef, readerSearchSession.query, setReaderSearchSession]);

  const handleClearReaderSearch = useCallback(() => {
    setReaderSearchSession((currentValue) => createIdleReaderSearchSession('', currentValue.isOpen));
  }, [setReaderSearchSession]);

  const handleHideReaderSearch = useCallback(() => {
    setReaderSearchSession((currentValue) => setReaderSearchVisibility(currentValue, false));
  }, [setReaderSearchSession]);

  const handleShowReaderSearch = useCallback(() => {
    const nextSession = recomputeReaderSearchSession({ preserveVisibility: false });
    if (nextSession) {
      return;
    }

    setReaderSearchSession((currentValue) => setReaderSearchVisibility(currentValue, true));
  }, [recomputeReaderSearchSession, setReaderSearchSession]);

  const handleGoToNextReaderSearchMatch = useCallback(() => {
    if (readerSearchSession.status !== 'results') {
      return false;
    }

    const nextSession = moveReaderSearchSelection(readerSearchSession, 1);
    setReaderSearchSession(nextSession);

    if (nextSession.activeMatchId === readerSearchSession.activeMatchId) {
      return false;
    }

    return activateReaderSearchMatch(nextSession, nextSession.activeMatchId ?? '');
  }, [activateReaderSearchMatch, readerSearchSession, setReaderSearchSession]);

  const handleGoToPreviousReaderSearchMatch = useCallback(() => {
    if (readerSearchSession.status !== 'results') {
      return false;
    }

    const nextSession = moveReaderSearchSelection(readerSearchSession, -1);
    setReaderSearchSession(nextSession);

    if (nextSession.activeMatchId === readerSearchSession.activeMatchId) {
      return false;
    }

    return activateReaderSearchMatch(nextSession, nextSession.activeMatchId ?? '');
  }, [activateReaderSearchMatch, readerSearchSession, setReaderSearchSession]);

  const handleSelectReaderSearchResult = useCallback(
    (resultId: string) => {
      const nextIndex = readerSearchSession.results.findIndex((result) => result.id === resultId);
      if (nextIndex < 0) {
        return false;
      }

      return setActiveReaderSearchIndex(nextIndex);
    },
    [readerSearchSession.results, setActiveReaderSearchIndex],
  );

  useLayoutEffect(() => {
    if (readerSearchSession.status === 'idle' || !readerSearchSession.submittedQuery) {
      return;
    }

    recomputeReaderSearchSession();
  }, [
    descriptor.content?.html,
    hideZenFrontMatter,
    isZenMode,
    readerPreferences.content_width,
    readerPreferences.font_family,
    readerPreferences.line_height,
    readerPreferences.text_scale,
    readerSearchSession.status,
    readerSearchSession.submittedQuery,
    recomputeReaderSearchSession,
  ]);

  return {
    handleClearReaderSearch,
    handleGoToNextReaderSearchMatch,
    handleGoToPreviousReaderSearchMatch,
    handleHideReaderSearch,
    handleReaderSearchInputChange,
    handleSelectReaderSearchResult,
    handleShowReaderSearch,
    handleSubmitReaderSearch,
  };
}
