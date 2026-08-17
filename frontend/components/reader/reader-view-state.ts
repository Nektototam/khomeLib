'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';

import { listNotes } from '@/lib/api/notes';
import type { ReaderPreferencesV1 } from '@/lib/types/personalization';
import type { ReaderDescriptor } from '@/lib/types/reader';

import {
  buildReaderSearchPresentationState,
  buildReaderPositionMetrics,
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
import { type ReaderViewStateResult } from './reader-view-result';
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
    isZenMode,
    readerBodyRef,
    readerScrollContainerRef,
    savedScrollTopRef,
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
      didSaveScrollTopRef,
      dismissSelectionPopover,
      readerBodyRef,
      readerScrollContainerRef,
      savedScrollTopRef,
      setHideZenFrontMatter,
      setIsZenMode,
      setIsZenSavedPlacesOpen,
    });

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
