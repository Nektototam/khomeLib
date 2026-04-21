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
import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';

import {
  buildLocationSignature,
  buildReaderStatePayload,
  buildResumeTarget,
  buildSavedPlaceFromSelection,
  buildSavedPlaceId,
  computeProgressPercent,
  getDefaultCurrentPlace,
  mergeSavedPlaces,
  sanitizeSavedPlaces,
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
import type { ReaderSelectionSnapshot, ZenFontScale } from './reader-selection';

type ReaderViewStateParams = {
  descriptor: ReaderDescriptor;
  basePath: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function useReaderViewState({
  descriptor,
  basePath,
}: Readonly<ReaderViewStateParams>) {
  const router = useRouter();
  const [isDeleting, startDeleteTransition] = useTransition();
  const [isZenMode, setIsZenMode] = useState(false);
  const [isZenSavedPlacesOpen, setIsZenSavedPlacesOpen] = useState(false);
  const [zenFontScale, setZenFontScale] = useState<ZenFontScale>('default');
  const [hideZenFrontMatter, setHideZenFrontMatter] = useState(false);
  const [zenFrontMatterAvailable, setZenFrontMatterAvailable] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [copyRemoved, setCopyRemoved] = useState(false);
  const [isSavingPlace, setIsSavingPlace] = useState(false);
  const [selectionFeedback, setSelectionFeedback] = useState<string | null>(null);
  const [lyceumMessage, setLyceumMessage] = useState<string | null>(null);
  const [selectionPopover, setSelectionPopover] = useState<ReaderSelectionSnapshot | null>(null);
  const [surfaceAnchorId, setSurfaceAnchorId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<ReaderCurrentPlace | null>(
    getDefaultCurrentPlace(descriptor),
  );
  const pendingSelectionRef = useRef<ReaderSelectionSnapshot | null>(null);
  const isSelectionGestureActiveRef = useRef(false);
  const readerBodyRef = useRef<HTMLElement | null>(null);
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
  const defaultLocationSignature = useMemo(
    () => buildLocationSignature(defaultCurrentPlace),
    [defaultCurrentPlace],
  );
  const resumeTarget = useMemo(
    () => buildResumeTarget(basePath, descriptor, persistedReaderState),
    [basePath, descriptor, persistedReaderState],
  );
  const currentLocationSignature = useMemo(
    () => buildLocationSignature(currentPlace),
    [currentPlace],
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

  useTrackHtmlActiveSection(descriptor, setActiveSection);
  useResumeAnchorScroll(
    descriptor.content?.mime_type,
    readerStateHydrated,
    surfaceAnchorId,
    isZenMode ? 'zen-surface' : 'default-surface',
  );
  usePersistReaderProgress({
    catalogReturnHref,
    contentItemId: descriptor.content_item_id,
    currentLocationSignature,
    currentPlace,
    defaultLocationSignature,
    descriptor,
    persistedReaderState,
    persistedViewPreferences,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  });

  const dismissSelectionPopover = useCallback((clearSelection = false) => {
    pendingSelectionRef.current = null;
    setSelectionPopover(null);
    setSelectionFeedback(null);

    if (clearSelection) {
      clearBrowserSelection();
    }
  }, []);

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
    dismissSelectionPopover(true);
    setSurfaceAnchorId(currentPlace?.anchorId ?? resumeTarget?.anchorId ?? null);
    setIsZenSavedPlacesOpen(false);
    setIsZenMode(true);
  }, [currentPlace?.anchorId, dismissSelectionPopover, resumeTarget?.anchorId]);

  const closeZenMode = useCallback(() => {
    dismissSelectionPopover(true);
    setSurfaceAnchorId(currentPlace?.anchorId ?? resumeTarget?.anchorId ?? null);
    setIsZenSavedPlacesOpen(false);
    setIsZenMode(false);
  }, [currentPlace?.anchorId, dismissSelectionPopover, resumeTarget?.anchorId]);

  const toggleZenSavedPlaces = useCallback(() => {
    setIsZenSavedPlacesOpen((currentValue) => !currentValue);
  }, []);

  const toggleZenFrontMatter = useCallback(() => {
    setHideZenFrontMatter((currentValue) => !currentValue);
  }, []);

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
    );

    setIsSavingPlace(true);
    setSavedPlaces(nextSavedPlaces);

    void saveReaderState(descriptor.content_item_id, payload)
      .then((state) => {
        const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, nextSavedPlaces);
        setPersistedReaderState({
          ...state,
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
  }, [catalogReturnHref, currentPlace, descriptor, persistedViewPreferences, savedPlaces, setPersistedReaderState, setSavedPlaces]);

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
    setSurfaceAnchorId(null);
  }, [descriptor.content_item_id]);

  useEffect(() => {
    if (!readerStateHydrated || surfaceAnchorId !== null) {
      return;
    }

    setSurfaceAnchorId(resumeTarget?.anchorId ?? null);
  }, [readerStateHydrated, resumeTarget?.anchorId, surfaceAnchorId]);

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
    if (!isZenMode || globalThis.window === undefined) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeZenMode();
      }
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeZenMode, isZenMode]);

  const personalCopy = copyRemoved ? null : descriptor.personal_copy;
  const currentProgress = Math.round(
    persistedReaderState?.progress_percent ?? computeProgressPercent(descriptor, currentPlace),
  );

  return {
    closeZenMode,
    currentPlace,
    currentProgress,
    currentSavedPlaceId,
    deleteError,
    handleCloseSelectionPopover,
    handleCopySelection,
    handleDeleteCopy,
    handleExplainSelectionInLyceum,
    handleSaveCurrentPlace,
    handleSaveMarkedPlace,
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
    readerStateHydrated,
    resumeTarget,
    savedPlaces,
    selectionFeedback,
    selectionPopover,
    setActiveSection,
    setZenFontScale,
    toggleZenFrontMatter,
    toggleZenSavedPlaces,
    zenFontScale,
    zenFrontMatterAvailable,
    captureSelectionSnapshot,
  };
}
