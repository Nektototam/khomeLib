'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useRouter } from 'next/navigation';

import { AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import { deletePersonalCopy, saveReaderState } from '@/lib/api/personalization';
import { getCatalogReturnHrefFromSearchParams } from '@/lib/formatters/catalog-navigation';
import { buildLyceumBookHref, buildLyceumPassageHref } from '@/lib/lyceum';
import type { ReaderPreferencesV1 } from '@/lib/types/personalization';
import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';

import {
  activateReaderSearchResult,
  annotateReaderParagraphElements,
  areReaderPreferencesEqual,
  areReaderSearchSessionsEquivalent,
  buildAdjacentReaderPositionMetrics,
  buildChapterReaderPositionMetrics,
  buildReaderSearchPresentationState,
  buildPreciseReaderLocator,
  buildReaderPositionMetrics,
  buildReaderProgressLabel,
  buildSearchableReaderBlocks,
  buildLocationSignature,
  buildReaderStatePayload,
  buildResumeTarget,
  buildSavedPlaceFromSelection,
  buildSavedPlaceId,
  createReaderSearchSession,
  createIdleReaderSearchSession,
  clearActiveReaderSearchResult,
  findReaderSearchBlockElement,
  findReaderParagraphByCharOffset,
  findReaderParagraphByIndex,
  findReaderSearchMatches,
  findVisibleReaderParagraph,
  formatReaderPageLabel,
  getChapterHint,
  getDefaultCurrentPlace,
  markActiveReaderSearchResult,
  mergeReaderPreferencesIntoViewPreferences,
  mergeSavedPlaces,
  mergePreciseReaderLocator,
  moveReaderSearchSelection,
  normalizeReaderSearchQuery,
  resolveEffectiveReaderPreferencesV1,
  scrollReaderTargetIntoView,
  sanitizeSavedPlaces,
  setReaderSearchVisibility,
  serializeSavedPlaces,
  splitPlainText,
  useHydrateReaderState,
  usePersistReaderProgress,
  useResumeAnchorScroll,
  useTrackHtmlActiveSection,
} from './reader-state';
import {
  clearBrowserSelection,
  clearZenFrontMatterMarks,
  copyTextToClipboard,
  markZenFrontMatter,
  readSelectionSnapshotFromElement,
  syncZenFrontMatterVisibility,
} from './reader-selection';
import type { ReaderSelectionSnapshot } from './reader-selection';
import type { ReaderSearchSession as ReaderSearchSessionState } from './reader-state';

type ReaderViewStateParams = {
  descriptor: ReaderDescriptor;
  basePath: string;
  preferenceSeed?: Partial<ReaderPreferencesV1> | null;
};

function isInteractiveReaderShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return Boolean(
    target.closest(
      'button, a, input, textarea, select, summary, [role="button"], [contenteditable="true"]',
    ),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function useReaderViewState({
  descriptor,
  basePath,
  preferenceSeed = null,
}: Readonly<ReaderViewStateParams>) {
  const router = useRouter();
  const [isDeleting, startDeleteTransition] = useTransition();
  const [isZenMode, setIsZenMode] = useState(false);
  const [isZenSavedPlacesOpen, setIsZenSavedPlacesOpen] = useState(false);
  const [readerPreferences, setReaderPreferences] = useState<ReaderPreferencesV1>(() =>
    resolveEffectiveReaderPreferencesV1({}, preferenceSeed),
  );
  const [hideZenFrontMatter, setHideZenFrontMatter] = useState(false);
  const [zenFrontMatterAvailable, setZenFrontMatterAvailable] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [copyRemoved, setCopyRemoved] = useState(false);
  const [isSavingPlace, setIsSavingPlace] = useState(false);
  const [selectionFeedback, setSelectionFeedback] = useState<string | null>(null);
  const [lyceumMessage, setLyceumMessage] = useState<string | null>(null);
  const [selectionPopover, setSelectionPopover] = useState<ReaderSelectionSnapshot | null>(null);
  const [activeSection, setActiveSection] = useState<ReaderCurrentPlace | null>(
    getDefaultCurrentPlace(descriptor),
  );
  const [liveReadingPosition, setLiveReadingPosition] = useState<ReturnType<
    typeof buildReaderPositionMetrics
  > | null>(null);
  const [sectionReadingPosition, setSectionReadingPosition] = useState<ReturnType<
    typeof buildReaderPositionMetrics
  > | null>(null);
  const [readerSearchSession, setReaderSearchSession] = useState(() =>
    createIdleReaderSearchSession('', false),
  );
  const pendingSelectionRef = useRef<ReaderSelectionSnapshot | null>(null);
  const isSelectionGestureActiveRef = useRef(false);
  const readerBodyRef = useRef<HTMLElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);
  const didSaveScrollTopRef = useRef<boolean>(false);
  const {
    persistedReaderState,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  } = useHydrateReaderState(descriptor.content_item_id, setActiveSection);

  const plainTextParagraphs = useMemo(
    () => splitPlainText(descriptor.content?.text ?? ''),
    [descriptor.content?.text],
  );
  const hasRenderableHtml =
    descriptor.content?.mime_type === 'text/html' && Boolean(descriptor.content?.html);
  const hasRenderableText =
    descriptor.content?.mime_type === 'text/plain' && plainTextParagraphs.length > 0;
  const defaultCurrentPlace = useMemo(() => getDefaultCurrentPlace(descriptor), [descriptor]);
  const currentPlace = activeSection ?? defaultCurrentPlace;
  const persistedReadingPosition = useMemo(
    () =>
      buildReaderPositionMetrics(
        descriptor,
        persistedReaderState?.current_locator,
        persistedReaderState?.progress_percent ?? null,
      ),
    [descriptor, persistedReaderState],
  );
  const readingPosition = liveReadingPosition ?? persistedReadingPosition;
  const defaultReadingPosition = useMemo(
    () => buildReaderPositionMetrics(descriptor, null, 0),
    [descriptor],
  );
  const defaultLocationSignature = useMemo(
    () => buildLocationSignature(defaultCurrentPlace, defaultReadingPosition),
    [defaultCurrentPlace, defaultReadingPosition],
  );
  const resumeTarget = useMemo(
    () => buildResumeTarget(basePath, descriptor, persistedReaderState),
    [basePath, descriptor, persistedReaderState],
  );
  const currentLocator = useMemo(
    () => buildPreciseReaderLocator(readingPosition),
    [readingPosition],
  );
  const currentLocationSignature = useMemo(
    () => buildLocationSignature(currentPlace, readingPosition),
    [currentPlace, readingPosition],
  );
  const currentSavedPlaceId = useMemo(
    () => (currentPlace ? buildSavedPlaceId(currentPlace) : null),
    [currentPlace],
  );
  const lyceumBookHref = useMemo(
    () =>
      buildLyceumBookHref({
        contentItemId: descriptor.content_item_id,
        title: descriptor.title,
      }),
    [descriptor.content_item_id, descriptor.title],
  );
  const persistedViewPreferences = useMemo(
    () =>
      isRecord(persistedReaderState?.view_preferences) ? persistedReaderState.view_preferences : {},
    [persistedReaderState],
  );
  const effectivePersistedReaderPreferences = useMemo(
    () => resolveEffectiveReaderPreferencesV1(persistedViewPreferences, preferenceSeed),
    [persistedViewPreferences, preferenceSeed],
  );
  const catalogReturnHref = useMemo(() => {
    const [, search = ''] = basePath.split('?');
    if (!search) {
      return null;
    }

    return getCatalogReturnHrefFromSearchParams(
      Object.fromEntries(new URLSearchParams(search).entries()),
    );
  }, [basePath]);
  const isAtSavedPlace = Boolean(
    resumeTarget?.anchorId &&
      currentPlace?.anchorId &&
      resumeTarget.anchorId === currentPlace.anchorId,
  );
  const currentPageLabel = useMemo(
    () => formatReaderPageLabel(readingPosition.pageNumber, readingPosition.totalPages),
    [readingPosition.pageNumber, readingPosition.totalPages],
  );
  const currentProgressLabel = useMemo(
    () => buildReaderProgressLabel(readingPosition),
    [readingPosition],
  );
  const hasSectionScopedProgress = useMemo(
    () =>
      Boolean(
        sectionReadingPosition &&
          (sectionReadingPosition.pageNumber !== readingPosition.pageNumber ||
            sectionReadingPosition.totalPages !== readingPosition.totalPages ||
            sectionReadingPosition.progressPercent !== readingPosition.progressPercent),
      ),
    [readingPosition.pageNumber, readingPosition.progressPercent, readingPosition.totalPages, sectionReadingPosition],
  );
  const normalModeProgressLabel = useMemo(() => {
    if (!hasSectionScopedProgress || !sectionReadingPosition) {
      return currentProgressLabel;
    }

    return `В разделе: ${buildReaderProgressLabel(sectionReadingPosition)}`;
  }, [currentProgressLabel, hasSectionScopedProgress, sectionReadingPosition]);
  const normalModeSecondaryProgressLabel = useMemo(
    () => (hasSectionScopedProgress ? `По книге: ${currentProgressLabel}` : null),
    [currentProgressLabel, hasSectionScopedProgress],
  );
  const canGoToPreviousPage = readingPosition.pageNumber > 1;
  const canGoToNextPage = readingPosition.pageNumber < readingPosition.totalPages;
  const readerSearchPresentation = useMemo(
    () => buildReaderSearchPresentationState(readerSearchSession),
    [readerSearchSession],
  );

  useEffect(() => {
    setReaderPreferences((currentValue) =>
      areReaderPreferencesEqual(currentValue, effectivePersistedReaderPreferences)
        ? currentValue
        : effectivePersistedReaderPreferences,
    );
  }, [effectivePersistedReaderPreferences]);

  useTrackHtmlActiveSection(descriptor, setActiveSection, isZenMode);
  useResumeAnchorScroll(readerStateHydrated, persistedReaderState?.current_locator, 'reader-surface');
  usePersistReaderProgress({
    catalogReturnHref,
    contentItemId: descriptor.content_item_id,
    currentLocator,
    currentLocationSignature,
    currentPlace,
    currentProgressPercent: readingPosition.progressPercent,
    defaultLocationSignature,
    descriptor,
    persistedReaderState,
    persistedViewPreferences,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  });

  useEffect(() => {
    setLiveReadingPosition(null);
    setReaderSearchSession(createIdleReaderSearchSession('', false));
  }, [descriptor.content_item_id]);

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

      if (
        currentValue?.paragraphIndex === nextSectionReadingPosition?.paragraphIndex &&
        nextSectionReadingPosition &&
        currentValue?.charOffset === nextSectionReadingPosition.charOffset &&
        currentValue?.chunkOffset === nextSectionReadingPosition.chunkOffset &&
        currentValue?.chunkLimit === nextSectionReadingPosition.chunkLimit &&
        currentValue?.pageNumber === nextSectionReadingPosition.pageNumber &&
        currentValue?.totalPages === nextSectionReadingPosition.totalPages &&
        currentValue?.progressPercent === nextSectionReadingPosition.progressPercent
      ) {
        return currentValue;
      }

      return nextSectionReadingPosition;
    });
  }, [currentPlace, descriptor, readingPosition]);

  useLayoutEffect(() => {
    const readerBodyElement = readerBodyRef.current;
    if (!readerBodyElement || !readerStateHydrated) {
      return;
    }

    const paragraphs = annotateReaderParagraphElements(readerBodyElement);
    if (paragraphs.length === 0) {
      return;
    }

    const updateReadingPosition = () => {
      const paragraph = findVisibleReaderParagraph(readerBodyElement, paragraphs);
      if (!paragraph) {
        return;
      }

      const nextReadingPosition = buildReaderPositionMetrics(
        descriptor,
        {
          paragraph_index: paragraph.paragraphIndex,
          char_offset: paragraph.charOffset,
          chunk_offset: paragraph.charOffset,
          chunk_limit: readingPosition.chunkLimit,
        },
        persistedReaderState?.progress_percent ?? null,
      );

      setLiveReadingPosition((currentValue) => {
        if (
          currentValue !== null &&
          currentValue.paragraphIndex === nextReadingPosition.paragraphIndex &&
          currentValue.charOffset === nextReadingPosition.charOffset &&
          currentValue.chunkOffset === nextReadingPosition.chunkOffset &&
          currentValue.chunkLimit === nextReadingPosition.chunkLimit &&
          currentValue.pageNumber === nextReadingPosition.pageNumber &&
          currentValue.totalPages === nextReadingPosition.totalPages &&
          currentValue.progressPercent === nextReadingPosition.progressPercent
        ) {
          return currentValue;
        }

        return nextReadingPosition;
      });
    };

    readerBodyElement.addEventListener('scroll', updateReadingPosition);

    return () => {
      readerBodyElement.removeEventListener('scroll', updateReadingPosition);
    };
  }, [
    descriptor,
    isZenMode,
    persistedReaderState?.progress_percent,
    readerPreferences.content_width,
    readerPreferences.font_family,
    readerPreferences.line_height,
    readerPreferences.text_scale,
    readerStateHydrated,
    readingPosition.chunkLimit,
  ]);

  const syncReaderSearchHighlights = useCallback(
    (results: ReaderSearchSessionState['results'], showHighlights: boolean) => {
      const readerBodyElement = readerBodyRef.current;
      if (!readerBodyElement) {
        return null;
      }

      clearActiveReaderSearchResult(readerBodyElement);

      const highlightedElements = Array.from(
        readerBodyElement.querySelectorAll<HTMLElement>('.reader-search-match, .reader-search-match-active'),
      );
      highlightedElements.forEach((element) => {
        element.classList.remove('reader-search-match', 'reader-search-match-active');
        delete element.dataset.readerSearchMatchState;
      });

      if (!showHighlights) {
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
    [],
  );

  useLayoutEffect(() => {
    syncReaderSearchHighlights(
      readerSearchSession.results,
      readerSearchSession.status === 'results' && readerSearchPresentation.showHighlights,
    );
  });

  const dismissSelectionPopover = useCallback((clearSelection = false) => {
    pendingSelectionRef.current = null;
    setSelectionPopover(null);
    setSelectionFeedback(null);

    if (clearSelection) {
      clearBrowserSelection();
    }
  }, []);

  const persistReaderPreferences = useCallback(
    (patch: Partial<ReaderPreferencesV1>) => {
      const nextPreferences = resolveEffectiveReaderPreferencesV1(
        {
          reader_preferences_v1: {
            ...readerPreferences,
            ...patch,
          },
        },
        preferenceSeed,
      );

      if (areReaderPreferencesEqual(readerPreferences, nextPreferences)) {
        return;
      }

      const previousPreferences = readerPreferences;
      const previousPersistedReaderState = persistedReaderState;
      const nextViewPreferences = mergeReaderPreferencesIntoViewPreferences(
        persistedViewPreferences,
        nextPreferences,
      );
      const payload = buildReaderStatePayload(
        descriptor,
        currentPlace,
        savedPlaces,
        nextViewPreferences,
        catalogReturnHref,
        currentLocator,
        readingPosition.progressPercent,
      );

      dismissSelectionPopover(true);
      setReaderPreferences(nextPreferences);
      if (previousPersistedReaderState) {
        setPersistedReaderState({
          ...previousPersistedReaderState,
          current_locator: mergePreciseReaderLocator(
            previousPersistedReaderState.current_locator,
            currentLocator,
          ),
          view_preferences: nextViewPreferences,
        });
      }

      void saveReaderState(descriptor.content_item_id, payload)
        .then((state) => {
          const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, savedPlaces);
          const normalizedViewPreferences = mergeReaderPreferencesIntoViewPreferences(
            {
              ...state.view_preferences,
              saved_places: serializeSavedPlaces(mergedSavedPlaces),
            },
            resolveEffectiveReaderPreferencesV1(state.view_preferences, nextPreferences),
          );

          setPersistedReaderState({
            ...state,
            current_locator: mergePreciseReaderLocator(state.current_locator, currentLocator),
            view_preferences: normalizedViewPreferences,
          });
          setSavedPlaces(mergedSavedPlaces);
          setReaderPreferences(
            resolveEffectiveReaderPreferencesV1(normalizedViewPreferences, preferenceSeed),
          );
        })
        .catch((error) => {
          setReaderPreferences(previousPreferences);
          if (previousPersistedReaderState) {
            setPersistedReaderState(previousPersistedReaderState);
          }

          if (error instanceof AuthRequiredError) {
            redirectToLogin(error.returnTo);
          }
        });
    },
    [
      catalogReturnHref,
      currentLocator,
      currentPlace,
      descriptor,
      dismissSelectionPopover,
      persistedReaderState,
      persistedViewPreferences,
      preferenceSeed,
      readerPreferences,
      readingPosition.progressPercent,
      savedPlaces,
      setPersistedReaderState,
      setSavedPlaces,
    ],
  );

  const handleReaderThemeChange = useCallback(
    (theme: ReaderPreferencesV1['theme']) => {
      persistReaderPreferences({ theme });
    },
    [persistReaderPreferences],
  );

  const handleReaderFontFamilyChange = useCallback(
    (fontFamily: ReaderPreferencesV1['font_family']) => {
      persistReaderPreferences({ font_family: fontFamily });
    },
    [persistReaderPreferences],
  );

  const handleReaderTextScaleChange = useCallback(
    (textScale: ReaderPreferencesV1['text_scale']) => {
      persistReaderPreferences({ text_scale: textScale });
    },
    [persistReaderPreferences],
  );

  const handleReaderLineHeightChange = useCallback(
    (lineHeight: ReaderPreferencesV1['line_height']) => {
      persistReaderPreferences({ line_height: lineHeight });
    },
    [persistReaderPreferences],
  );

  const handleReaderContentWidthChange = useCallback(
    (contentWidth: ReaderPreferencesV1['content_width']) => {
      persistReaderPreferences({ content_width: contentWidth });
    },
    [persistReaderPreferences],
  );

  const readPendingSelection = useCallback(
    () =>
      pendingSelectionRef.current ??
      selectionPopover ??
      readSelectionSnapshotFromElement(readerBodyRef.current),
    [selectionPopover],
  );

  const captureSelectionSnapshot = useCallback(() => {
    isSelectionGestureActiveRef.current = true;
    pendingSelectionRef.current = null;
    setSelectionPopover(null);
    setSelectionFeedback(null);
  }, []);

  const handleCloseSelectionPopover = useCallback(() => {
    dismissSelectionPopover(true);
  }, [dismissSelectionPopover]);

  const openZenMode = useCallback(() => {
    savedScrollTopRef.current = readerBodyRef.current?.scrollTop ?? 0;
    didSaveScrollTopRef.current = true;
    dismissSelectionPopover(true);
    setIsZenSavedPlacesOpen(false);
    setIsZenMode(true);
  }, [dismissSelectionPopover]);

  const closeZenMode = useCallback(() => {
    savedScrollTopRef.current = readerBodyRef.current?.scrollTop ?? 0;
    didSaveScrollTopRef.current = true;
    dismissSelectionPopover(true);
    setIsZenSavedPlacesOpen(false);
    setIsZenMode(false);
  }, [dismissSelectionPopover]);

  const toggleZenSavedPlaces = useCallback(() => {
    setIsZenSavedPlacesOpen((currentValue) => !currentValue);
  }, []);

  const toggleZenFrontMatter = useCallback(() => {
    setHideZenFrontMatter((currentValue) => !currentValue);
  }, []);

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
    [descriptor, dismissSelectionPopover, readingPosition],
  );

  const goToNextPage = useCallback(() => navigateReaderPage(1), [navigateReaderPage]);
  const goToPreviousPage = useCallback(() => navigateReaderPage(-1), [navigateReaderPage]);

  const activateReaderSearchMatch = useCallback(
    (session: ReaderSearchSessionState, resultId: string) => {
      const activeResult = session.results.find((result) => result.id === resultId);
      if (!activeResult) {
        return false;
      }

      const nextReadingPosition = buildReaderPositionMetrics(
        descriptor,
        {
          paragraph_index: activeResult.paragraphIndex ?? readingPosition.paragraphIndex,
          char_offset: activeResult.absoluteCharOffset,
          chunk_offset: activeResult.absoluteCharOffset,
          chunk_limit: readingPosition.chunkLimit,
        },
        persistedReaderState?.progress_percent ?? null,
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

      annotateReaderParagraphElements(readerBodyElement);

      const targetElement =
        findReaderParagraphByIndex(readerBodyElement, activeResult.paragraphIndex) ??
        findReaderSearchBlockElement(readerBodyElement, activeResult.blockId);

      const activeTargetElement = syncReaderSearchHighlights(
        session.results,
        session.isOpen && session.status === 'results',
      );

      const scrollTargetElement = activeTargetElement ?? targetElement;

      if (!scrollReaderTargetIntoView(readerBodyElement, scrollTargetElement, { center: isZenMode })) {
        if (scrollTargetElement && typeof scrollTargetElement.scrollIntoView === 'function') {
          scrollTargetElement.scrollIntoView({
            block: isZenMode ? 'center' : 'start',
            behavior: 'auto',
          });
        }
      }

      return true;
    },
    [currentPlace?.hint, currentPlace?.label, descriptor, dismissSelectionPopover, isZenMode, persistedReaderState?.progress_percent, readingPosition.chunkLimit, readingPosition.paragraphIndex, syncReaderSearchHighlights],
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
    [activateReaderSearchMatch, readerSearchSession],
  );

  const handleReaderSearchInputChange = useCallback((value: string) => {
    setReaderSearchSession((currentValue) => ({
      ...currentValue,
      isOpen: true,
      query: value,
    }));
  }, []);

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
    [readerSearchSession],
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
  }, [activateReaderSearchMatch, readerSearchSession.query]);

  const handleClearReaderSearch = useCallback(() => {
    setReaderSearchSession((currentValue) =>
      createIdleReaderSearchSession('', currentValue.isOpen),
    );
  }, []);

  const handleHideReaderSearch = useCallback(() => {
    setReaderSearchSession((currentValue) => setReaderSearchVisibility(currentValue, false));
  }, []);

  const handleShowReaderSearch = useCallback(() => {
    const nextSession = recomputeReaderSearchSession({ preserveVisibility: false });
    if (nextSession) {
      return;
    }

    setReaderSearchSession((currentValue) => setReaderSearchVisibility(currentValue, true));
  }, [recomputeReaderSearchSession]);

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
  }, [activateReaderSearchMatch, readerSearchSession]);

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
  }, [activateReaderSearchMatch, readerSearchSession]);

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
    readerSearchSession.status,
    readerSearchSession.submittedQuery,
    recomputeReaderSearchSession,
    readerPreferences.text_scale,
  ]);

  const handleDeleteCopy = useCallback(() => {
    setDeleteError(null);
    startDeleteTransition(async () => {
      try {
        await deletePersonalCopy(descriptor.content_item_id);
        setCopyRemoved(true);
        router.refresh();
      } catch (error) {
        setDeleteError(error instanceof Error ? error.message : 'Не удалось удалить личную копию.');
      }
    });
  }, [descriptor.content_item_id, router, startDeleteTransition]);

  const handleExplainSelectionInLyceum = useCallback(() => {
    const fragment = readPendingSelection()?.fragment ?? null;
    if (!fragment) {
      setLyceumMessage('Сначала выделите фрагмент в тексте, а потом отправьте его в Ликей.');
      return;
    }

    setLyceumMessage(null);
    dismissSelectionPopover(true);
    router.push(
      buildLyceumPassageHref({
        contentItemId: descriptor.content_item_id,
        title: descriptor.title,
        fragment,
        placeLabel: currentPlace?.label,
        placeHint: currentPlace?.hint,
      }),
    );
  }, [currentPlace?.hint, currentPlace?.label, descriptor.content_item_id, descriptor.title, dismissSelectionPopover, readPendingSelection, router]);

  const handleCopySelection = useCallback(() => {
    const selection = readPendingSelection();
    if (!selection) {
      setSelectionFeedback('Сначала выделите фрагмент, который хотите скопировать.');
      return;
    }

    void copyTextToClipboard(selection.fullText)
      .then(() => {
        setSelectionFeedback('Цитата скопирована.');
      })
      .catch(() => {
        setSelectionFeedback('Не удалось скопировать цитату.');
      });
  }, [readPendingSelection]);

  const persistSavedPlace = useCallback((selection: ReaderSelectionSnapshot | null) => {
    if (!currentPlace) {
      return;
    }

    const nextSavedPlaces = sanitizeSavedPlaces([
      ...savedPlaces,
      buildSavedPlaceFromSelection(currentPlace, selection),
    ]);
    const previousSavedPlaces = savedPlaces;
    const payload = buildReaderStatePayload(
      descriptor,
      currentPlace,
      nextSavedPlaces,
      persistedViewPreferences,
      catalogReturnHref,
      currentLocator,
      readingPosition.progressPercent,
    );

    setIsSavingPlace(true);
    setSavedPlaces(nextSavedPlaces);

    void saveReaderState(descriptor.content_item_id, payload)
      .then((state) => {
        const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, nextSavedPlaces);
        setPersistedReaderState({
          ...state,
          current_locator: mergePreciseReaderLocator(state.current_locator, currentLocator),
          view_preferences: {
            ...state.view_preferences,
            saved_places: serializeSavedPlaces(mergedSavedPlaces),
          },
        });
        setSavedPlaces(mergedSavedPlaces);
      })
      .catch((error) => {
        setSavedPlaces(previousSavedPlaces);

        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
        }
      })
      .finally(() => {
        setIsSavingPlace(false);
      });
  }, [catalogReturnHref, currentLocator, currentPlace, descriptor, persistedViewPreferences, readingPosition.progressPercent, savedPlaces, setPersistedReaderState, setSavedPlaces]);

  const handleSaveMarkedPlace = useCallback(() => {
    const selection = readPendingSelection();
    dismissSelectionPopover(true);
    persistSavedPlace(selection);
  }, [dismissSelectionPopover, persistSavedPlace, readPendingSelection]);

  const handleSaveCurrentPlace = useCallback(() => {
    dismissSelectionPopover(true);
    persistSavedPlace(null);
  }, [dismissSelectionPopover, persistSavedPlace]);

  useEffect(() => {
    if (globalThis.document === undefined) {
      return;
    }

    const commitSelectionSnapshot = () => {
      const nextSelection = readSelectionSnapshotFromElement(readerBodyRef.current);
      pendingSelectionRef.current = nextSelection;
      setSelectionPopover(nextSelection);
      setSelectionFeedback(null);
    };

    const handleSelectionChange = () => {
      pendingSelectionRef.current = readSelectionSnapshotFromElement(readerBodyRef.current);
      if (isSelectionGestureActiveRef.current) {
        return;
      }

      commitSelectionSnapshot();
    };

    const handleSelectionGestureEnd = () => {
      if (!isSelectionGestureActiveRef.current) {
        return;
      }

      isSelectionGestureActiveRef.current = false;
      if (typeof globalThis.queueMicrotask === 'function') {
        globalThis.queueMicrotask(commitSelectionSnapshot);
        return;
      }

      void Promise.resolve().then(commitSelectionSnapshot);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    globalThis.addEventListener('pointerup', handleSelectionGestureEnd, true);
    globalThis.addEventListener('mouseup', handleSelectionGestureEnd, true);

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      globalThis.removeEventListener('pointerup', handleSelectionGestureEnd, true);
      globalThis.removeEventListener('mouseup', handleSelectionGestureEnd, true);
    };
  }, []);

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
  }, [descriptor.content?.html, hasRenderableHtml, hideZenFrontMatter, isZenMode]);

  useEffect(() => {
    if (!selectionPopover) {
      return;
    }

    const readerBodyElement = readerBodyRef.current;

    globalThis.addEventListener('scroll', handleCloseSelectionPopover, true);
    globalThis.addEventListener('resize', handleCloseSelectionPopover);
    readerBodyElement?.addEventListener('scroll', handleCloseSelectionPopover);

    return () => {
      globalThis.removeEventListener('scroll', handleCloseSelectionPopover, true);
      globalThis.removeEventListener('resize', handleCloseSelectionPopover);
      readerBodyElement?.removeEventListener('scroll', handleCloseSelectionPopover);
    };
  }, [handleCloseSelectionPopover, selectionPopover]);

  useEffect(() => {
    if (!selectionPopover) {
      return;
    }

    setSelectionFeedback(null);
  }, [currentLocationSignature, selectionPopover]);

  useEffect(() => {
    if (globalThis.window === undefined) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }

      if (isInteractiveReaderShortcutTarget(event.target)) {
        return;
      }

      if (isZenMode && event.key === 'Escape') {
        event.preventDefault();
        closeZenMode();
        return;
      }

      const isSpaceKey = event.key === ' ' || event.key === 'Spacebar';
      const shouldGoBackward =
        event.key === 'ArrowLeft' ||
        event.key === 'PageUp' ||
        (isZenMode && isSpaceKey && event.shiftKey);
      const shouldGoForward =
        event.key === 'ArrowRight' ||
        event.key === 'PageDown' ||
        (isZenMode && isSpaceKey && !event.shiftKey);

      if (!shouldGoBackward && !shouldGoForward) {
        return;
      }

      event.preventDefault();
      if (shouldGoBackward) {
        goToPreviousPage();
        return;
      }

      goToNextPage();
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeZenMode, goToNextPage, goToPreviousPage, isZenMode]);

  useLayoutEffect(() => {
    if (!didSaveScrollTopRef.current) {
      return;
    }
    didSaveScrollTopRef.current = false;
    const body = readerBodyRef.current;
    if (!body) {
      return;
    }
    body.scrollTop = savedScrollTopRef.current;
  }, [isZenMode]);

  const personalCopy = copyRemoved ? null : descriptor.personal_copy;
  const currentProgress = readingPosition.progressPercent;

  return {
    closeZenMode,
    currentPlace,
    currentPageLabel,
    currentProgress,
    currentProgressLabel,
    normalModeProgressLabel,
    normalModeSecondaryProgressLabel,
    currentSavedPlaceId,
    canGoToNextPage,
    canGoToPreviousPage,
    deleteError,
    handleCloseSelectionPopover,
    handleCopySelection,
    handleDeleteCopy,
    handleExplainSelectionInLyceum,
    handleClearReaderSearch,
    handleGoToNextReaderSearchMatch,
    handleGoToPreviousReaderSearchMatch,
    handleHideReaderSearch,
    handleReaderSearchInputChange,
    handleSaveCurrentPlace,
    handleSaveMarkedPlace,
    handleSelectReaderSearchResult,
    handleShowReaderSearch,
    handleSubmitReaderSearch,
    goToNextPage,
    goToPreviousPage,
    hasRenderableHtml,
    hasRenderableText,
    hideZenFrontMatter,
    isAtSavedPlace,
    isDeleting,
    isSavingPlace,
    isZenMode,
    isZenSavedPlacesOpen,
    lastOpenedAt: persistedReaderState?.last_opened_at ?? null,
    lyceumBookHref,
    lyceumMessage,
    openZenMode,
    personalCopy,
    plainTextParagraphs,
    readerBodyRef,
    readerPreferences,
    readerSearchPresentation,
    readerSearchSession,
    readerStateHydrated,
    resumeTarget,
    savedPlaces,
    selectionFeedback,
    selectionPopover,
    setActiveSection,
    setZenFontScale: handleReaderTextScaleChange,
    handleReaderContentWidthChange,
    handleReaderFontFamilyChange,
    handleReaderLineHeightChange,
    handleReaderThemeChange,
    toggleZenFrontMatter,
    toggleZenSavedPlaces,
    zenFontScale: readerPreferences.text_scale,
    zenFrontMatterAvailable,
    captureSelectionSnapshot,
  };
}
