'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';

import { listNotes } from '@/lib/api/notes';
import type { ReaderPreferencesV1 } from '@/lib/types/personalization';
import type { ReaderDescriptor } from '@/lib/types/reader';

import {
  annotateReaderParagraphElements,
  buildChunkOffset,
  buildReaderSearchPresentationState,
  buildReaderPositionMetrics,
  buildReaderPositionMetricsForTotalChars,
  findReaderParagraphByCharOffset,
  findReaderParagraphByIndex,
  resolveReaderPlaceFromElement,
  scrollReaderTargetIntoView,
  useHydrateReaderState,
  usePersistReaderProgress,
  useResumeAnchorScroll,
  useTrackHtmlActiveSection,
} from './reader-state';
import { useReaderPreferenceActions } from './reader-preference-actions';
import { useReaderKeyboardShortcuts } from './reader-keyboard-shortcuts';
import { buildReaderContentPresentation } from './reader-content-presentation';
import { useReaderPageActions } from './reader-page-actions';
import { useReaderPersonalCopyActions } from './reader-personal-copy-actions';
import { buildReaderProgressPresentation } from './reader-progress-presentation';
import { useReaderReadingPositionLifecycle } from './reader-reading-position-lifecycle';
import { useReaderSearchActions } from './reader-search-actions';
import { useReaderSelectionActions } from './reader-selection-actions';
import { useReaderSelectionLifecycle } from './reader-selection-lifecycle';
import {
  useReaderPreferenceActionInputs,
  useReaderSearchActionInputs,
  useReaderSelectionActionInputs,
} from './reader-view-hook-inputs';
import { useReaderViewLocalState } from './reader-view-local-state';
import { type ReaderNavigationTarget, type ReaderViewStateResult } from './reader-view-result';
import { buildReaderViewDerivations } from './reader-view-derivations';
import { useReaderViewSync } from './reader-view-sync';
import { useReaderZenActions } from './reader-zen-actions';
import { useReaderZenLifecycle } from './reader-zen-lifecycle';

type ReaderViewStateParams = {
  descriptor: ReaderDescriptor;
  basePath: string;
  preferenceSeed?: Partial<ReaderPreferencesV1> | null;
};

export function useReaderViewState({
  descriptor,
  basePath,
  preferenceSeed = null,
}: Readonly<ReaderViewStateParams>): ReaderViewStateResult {
  const router = useRouter();
  const {
    activeSection,
    didSaveScrollTopRef,
    hideZenFrontMatter,
    isRestoringPositionRef,
    isSavingPlace,
    isSelectionGestureActiveRef,
    isZenMode,
    isZenSavedPlacesOpen,
    liveReadingPosition,
    lyceumMessage,
    notes,
    pendingSelectionRef,
    readerBodyRef,
    readerScrollContainerRef,
    readerPreferences,
    readerSearchSession,
    savedScrollTopRef,
    savedViewportAnchorRef,
    sectionReadingPosition,
    selectionFeedback,
    selectionPopover,
    setActiveSection,
    setHideZenFrontMatter,
    setIsSavingPlace,
    setIsZenMode,
    setIsZenSavedPlacesOpen,
    setLiveReadingPosition,
    setLyceumMessage,
    setNotes,
    setReaderPreferences,
    setReaderSearchSession,
    setSectionReadingPosition,
    setSelectionFeedback,
    setSelectionPopover,
    setZenFrontMatterAvailable,
    zenFrontMatterAvailable,
  } = useReaderViewLocalState({
    descriptor,
    preferenceSeed,
  });
  const {
    persistedReaderState,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  } = useHydrateReaderState(descriptor.content_item_id, setActiveSection);

  useEffect(() => {
    let cancelled = false;
    listNotes(descriptor.content_item_id)
      .then((response) => {
        if (!cancelled) {
          setNotes(response.items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNotes([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [descriptor.content_item_id, setNotes]);

  const { hasRenderableHtml, hasRenderableText, plainTextParagraphs } = useMemo(
    () => buildReaderContentPresentation(descriptor),
    [descriptor],
  );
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
  const {
    catalogReturnHref,
    currentLocationSignature,
    currentLocator,
    currentPlace,
    currentSavedPlaceId,
    defaultLocationSignature,
    effectivePersistedReaderPreferences,
    isAtSavedPlace,
    lyceumBookHref,
    persistedViewPreferences,
    resumeTarget,
  } = useMemo(
    () =>
      buildReaderViewDerivations({
        activeSection,
        basePath,
        descriptor,
        persistedReaderState,
        preferenceSeed,
        readingPosition,
      }),
    [activeSection, basePath, descriptor, persistedReaderState, preferenceSeed, readingPosition],
  );
  const {
    canGoToNextPage,
    canGoToPreviousPage,
    currentProgressLabel,
    normalModeProgressLabel,
    normalModeSecondaryProgressLabel,
  } = useMemo(
    () =>
      buildReaderProgressPresentation({
        readingPosition,
        sectionReadingPosition,
      }),
    [readingPosition, sectionReadingPosition],
  );
  const readerSearchPresentation = useMemo(
    () => buildReaderSearchPresentationState(readerSearchSession),
    [readerSearchSession],
  );

  useTrackHtmlActiveSection(descriptor, setActiveSection, isZenMode, readerScrollContainerRef);
  useResumeAnchorScroll(
    readerStateHydrated,
    persistedReaderState?.has_meaningful_progress ? persistedReaderState.current_locator : null,
    `reader-surface:${descriptor.content_item_id}`,
    readerScrollContainerRef,
  );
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
  useReaderViewSync({
    contentItemId: descriptor.content_item_id,
    effectivePersistedReaderPreferences,
    setLiveReadingPosition,
    setReaderPreferences,
    setReaderSearchSession,
  });

  useReaderReadingPositionLifecycle({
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
  });

  const selectionActionInputs = useReaderSelectionActionInputs({
    catalogReturnHref,
    currentLocator,
    currentPlace,
    descriptor,
    navigateTo: (href) => {
      router.push(href);
    },
    pendingSelectionRef,
    persistedViewPreferences,
    readerBodyRef,
    readingProgressPercent: readingPosition.progressPercent,
    savedPlaces,
    selectionPopover,
    setIsSavingPlace,
    setLyceumMessage,
    setNotes,
    setPersistedReaderState,
    setSavedPlaces,
    setSelectionFeedback,
    setSelectionPopover,
  });

  const {
    captureSelectionSnapshot: resetSelectionSnapshot,
    dismissSelectionPopover,
    handleClearSavedPlaces,
    handleCloseSelectionPopover,
    handleCopySelection,
    handleDeleteNote,
    handleExplainSelectionInLyceum,
    handleSaveCurrentPlace,
    handleSaveHighlight,
    handleSaveMarkedPlace,
    handleSaveNote,
    preserveSelectionSnapshot,
  } = useReaderSelectionActions(selectionActionInputs);

  useReaderSelectionLifecycle({
    currentLocationSignature,
    handleCloseSelectionPopover,
    isSelectionGestureActiveRef,
    pendingSelectionRef,
    readerBodyRef,
    selectionPopover,
    setSelectionFeedback,
    setSelectionPopover,
  });

  useReaderZenLifecycle({
    contentHtml: descriptor.content?.html,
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
  });

  const preferenceActionInputs = useReaderPreferenceActionInputs({
    catalogReturnHref,
    currentLocator,
    currentPlace,
    descriptor,
    dismissSelectionPopover,
    persistedReaderState,
    persistedViewPreferences,
    preferenceSeed,
    readerPreferences,
    readingProgressPercent: readingPosition.progressPercent,
    savedPlaces,
    setPersistedReaderState,
    setReaderPreferences,
    setSavedPlaces,
  });

  const {
    handleReaderContentWidthChange,
    handleReaderFontFamilyChange,
    handleReaderLineHeightChange,
    handleReaderTextScaleChange,
    handleReaderThemeChange,
  } = useReaderPreferenceActions(preferenceActionInputs);

  const captureSelectionSnapshot = useCallback(() => {
    isSelectionGestureActiveRef.current = true;
    resetSelectionSnapshot();
  }, [isSelectionGestureActiveRef, resetSelectionSnapshot]);

  const { closeZenMode, openZenMode, toggleZenFrontMatter, toggleZenSavedPlaces } =
    useReaderZenActions({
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
    });

  const navigateToTarget = useCallback(
    (target: ReaderNavigationTarget) => {
      const readerBodyElement = readerBodyRef.current;
      const scrollContainer = readerScrollContainerRef.current ?? readerBodyElement;
      if (!readerBodyElement) {
        if (target.place) {
          setActiveSection(target.place);
        }
        return;
      }

      const paragraphs = annotateReaderParagraphElements(readerBodyElement);
      let targetParagraph =
        typeof target.paragraphIndex === 'number' && target.paragraphIndex >= 0
          ? paragraphs.find((item) => item.paragraphIndex === target.paragraphIndex) ?? null
          : null;

      if (!targetParagraph && typeof target.charOffset === 'number' && target.charOffset >= 0) {
        targetParagraph = findReaderParagraphByCharOffset(paragraphs, target.charOffset);
      }

      let scrollElement: HTMLElement | null =
        targetParagraph?.element ??
        (typeof target.paragraphIndex === 'number' && target.paragraphIndex >= 0
          ? findReaderParagraphByIndex(readerBodyElement, target.paragraphIndex)
          : null);

      const anchorElement = target.anchorId ? document.getElementById(target.anchorId) : null;
      if (!scrollElement && anchorElement) {
        scrollElement = anchorElement;
        targetParagraph =
          paragraphs.find(
            ({ element }) =>
              anchorElement === element ||
              anchorElement.contains(element) ||
              Boolean(
                anchorElement.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING,
              ),
          ) ?? null;
      }

      dismissSelectionPopover(true);
      if (isZenMode) {
        setIsZenSavedPlacesOpen(false);
      }

      if (scrollElement) {
        scrollReaderTargetIntoView(scrollContainer, scrollElement);
      }

      const resolvedPlace =
        target.place ??
        (scrollElement ? resolveReaderPlaceFromElement(descriptor, scrollElement) : null);
      if (resolvedPlace) {
        setActiveSection(resolvedPlace);
      }

      if (targetParagraph) {
        const lastParagraph = paragraphs.at(-1);
        const renderedCharCount = lastParagraph
          ? Math.max(0, lastParagraph.charOffset + lastParagraph.textLength)
          : 0;
        const totalChars = Math.max(descriptor.content?.char_count ?? 0, renderedCharCount);
        setLiveReadingPosition(
          buildReaderPositionMetricsForTotalChars(
            totalChars,
            {
              paragraph_index: targetParagraph.paragraphIndex,
              char_offset: targetParagraph.charOffset,
              chunk_offset: buildChunkOffset(
                targetParagraph.charOffset,
                readingPosition.chunkLimit,
              ),
              chunk_limit: readingPosition.chunkLimit,
            },
            null,
          ),
        );
      }
    },
    [
      descriptor,
      dismissSelectionPopover,
      isZenMode,
      readerBodyRef,
      readerScrollContainerRef,
      readingPosition.chunkLimit,
      setActiveSection,
      setIsZenSavedPlacesOpen,
      setLiveReadingPosition,
    ],
  );

  const { goToNextPage, goToPreviousPage } = useReaderPageActions({
    descriptor,
    dismissSelectionPopover,
    readerBodyRef,
    readerScrollContainerRef,
    readingPosition,
    setLiveReadingPosition,
  });
  const { deleteError, handleDeleteCopy, isDeleting, personalCopy } =
    useReaderPersonalCopyActions({
      descriptor,
      refresh: () => {
        router.refresh();
      },
    });

  const searchActionInputs = useReaderSearchActionInputs({
    currentPlace,
    descriptor,
    dismissSelectionPopover,
    hideZenFrontMatter,
    isZenMode,
    persistedProgressPercent: persistedReaderState?.progress_percent,
    readerBodyRef,
    readerScrollContainerRef,
    readerPreferences,
    readerSearchSession,
    readingPosition,
    setActiveSection,
    setLiveReadingPosition,
    setReaderSearchSession,
    showSearchHighlights:
      readerSearchSession.status === 'results' && readerSearchPresentation.showHighlights,
  });

  const {
    handleClearReaderSearch,
    handleGoToNextReaderSearchMatch,
    handleGoToPreviousReaderSearchMatch,
    handleHideReaderSearch,
    handleReaderSearchInputChange,
    handleSelectReaderSearchResult,
    handleShowReaderSearch,
    handleSubmitReaderSearch,
  } = useReaderSearchActions(searchActionInputs);

  useReaderKeyboardShortcuts({
    closeZenMode,
    goToNextPage,
    goToPreviousPage,
    isZenMode,
    openSearch: handleShowReaderSearch,
  });

  return {
    content: {
      currentPlace,
      hasRenderableHtml,
      hasRenderableText,
      plainTextParagraphs,
      readerBodyRef,
      readerScrollContainerRef,
      readerStateHydrated,
    },
    navigation: {
      canGoToNextPage,
      canGoToPreviousPage,
      currentProgressLabel,
      currentSavedPlaceId,
      goToNextPage,
      goToPreviousPage,
      isAtSavedPlace,
      lastOpenedAt: persistedReaderState?.last_opened_at ?? null,
      navigateToTarget,
      normalModeProgressLabel,
      normalModeSecondaryProgressLabel,
      resumeTarget,
      setActiveSection,
    },
    personalCopy: {
      deleteError,
      isDeleting,
      onDeleteCopy: handleDeleteCopy,
      personalCopy,
    },
    preferences: {
      onContentWidthChange: handleReaderContentWidthChange,
      onFontFamilyChange: handleReaderFontFamilyChange,
      onLineHeightChange: handleReaderLineHeightChange,
      onTextScaleChange: handleReaderTextScaleChange,
      onThemeChange: handleReaderThemeChange,
      values: readerPreferences,
    },
    search: {
      onClear: handleClearReaderSearch,
      onGoToNextMatch: handleGoToNextReaderSearchMatch,
      onGoToPreviousMatch: handleGoToPreviousReaderSearchMatch,
      onHide: handleHideReaderSearch,
      onQueryChange: handleReaderSearchInputChange,
      onSelectResult: handleSelectReaderSearchResult,
      onShow: handleShowReaderSearch,
      onSubmit: handleSubmitReaderSearch,
      presentation: readerSearchPresentation,
      session: readerSearchSession,
    },
    selection: {
      captureSelectionSnapshot,
      currentSavedPlaceId,
      feedback: selectionFeedback,
      isSavingPlace,
      lyceumBookHref,
      lyceumMessage,
      notes,
      onClearSavedPlaces: handleClearSavedPlaces,
      onClosePopover: handleCloseSelectionPopover,
      onCopySelection: handleCopySelection,
      onDeleteNote: handleDeleteNote,
      onExplainSelection: handleExplainSelectionInLyceum,
      onSaveCurrentPlace: handleSaveCurrentPlace,
      onSaveHighlight: handleSaveHighlight,
      onSaveMarkedPlace: handleSaveMarkedPlace,
      onSaveNote: handleSaveNote,
      popover: selectionPopover,
      preserveSelectionSnapshot,
      savedPlaces,
    },
    zen: {
      close: closeZenMode,
      fontScale: readerPreferences.text_scale,
      frontMatterAvailable: zenFrontMatterAvailable,
      hideFrontMatter: hideZenFrontMatter,
      isActive: isZenMode,
      isSavedPlacesOpen: isZenSavedPlacesOpen,
      open: openZenMode,
      toggleFrontMatter: toggleZenFrontMatter,
      toggleSavedPlaces: toggleZenSavedPlaces,
    },
  };
}
