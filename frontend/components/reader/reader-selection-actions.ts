'use client';

import { useCallback } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import { AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import { saveReaderState } from '@/lib/api/personalization';
import { buildLyceumPassageHref } from '@/lib/lyceum';
import type { ReaderLocator, ReaderState } from '@/lib/types/personalization';
import type { ReaderCurrentPlace, ReaderDescriptor, ReaderSavedPlace } from '@/lib/types/reader';

import {
  buildReaderStatePayload,
  buildSavedPlaceFromSelection,
  mergeSavedPlaces,
  mergePreciseReaderLocator,
  sanitizeSavedPlaces,
  serializeSavedPlaces,
} from './reader-state';
import {
  clearBrowserSelection,
  copyTextToClipboard,
  readSelectionSnapshotFromElement,
  type ReaderSelectionSnapshot,
} from './reader-selection';

type UseReaderSelectionActionsParams = {
  catalogReturnHref: string | null;
  currentLocator: ReaderLocator | null;
  currentPlace: ReaderCurrentPlace | null;
  descriptor: ReaderDescriptor;
  navigateTo: (href: string) => void;
  pendingSelectionRef: { current: ReaderSelectionSnapshot | null };
  persistedViewPreferences: Record<string, unknown>;
  readerBodyRef: RefObject<HTMLElement | null>;
  readingProgressPercent: number;
  savedPlaces: ReaderSavedPlace[];
  selectionPopover: ReaderSelectionSnapshot | null;
  setIsSavingPlace: Dispatch<SetStateAction<boolean>>;
  setLyceumMessage: Dispatch<SetStateAction<string | null>>;
  setPersistedReaderState: Dispatch<SetStateAction<ReaderState | null>>;
  setSavedPlaces: Dispatch<SetStateAction<ReaderSavedPlace[]>>;
  setSelectionFeedback: Dispatch<SetStateAction<string | null>>;
  setSelectionPopover: Dispatch<SetStateAction<ReaderSelectionSnapshot | null>>;
};

export function useReaderSelectionActions({
  catalogReturnHref,
  currentLocator,
  currentPlace,
  descriptor,
  navigateTo,
  pendingSelectionRef,
  persistedViewPreferences,
  readerBodyRef,
  readingProgressPercent,
  savedPlaces,
  selectionPopover,
  setIsSavingPlace,
  setLyceumMessage,
  setPersistedReaderState,
  setSavedPlaces,
  setSelectionFeedback,
  setSelectionPopover,
}: Readonly<UseReaderSelectionActionsParams>) {
  const dismissSelectionPopover = useCallback(
    (clearSelection = false) => {
      pendingSelectionRef.current = null;
      setSelectionPopover(null);
      setSelectionFeedback(null);

      if (clearSelection) {
        clearBrowserSelection();
      }
    },
    [pendingSelectionRef, setSelectionFeedback, setSelectionPopover],
  );

  const readPendingSelection = useCallback(
    () =>
      pendingSelectionRef.current ??
      selectionPopover ??
      readSelectionSnapshotFromElement(readerBodyRef.current),
    [pendingSelectionRef, readerBodyRef, selectionPopover],
  );

  const captureSelectionSnapshot = useCallback(() => {
    pendingSelectionRef.current = null;
    setSelectionPopover(null);
    setSelectionFeedback(null);
  }, [pendingSelectionRef, setSelectionFeedback, setSelectionPopover]);

  const persistSavedPlace = useCallback(
    (selection: ReaderSelectionSnapshot | null) => {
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
        readingProgressPercent,
      );

      setIsSavingPlace(true);
      setSavedPlaces(nextSavedPlaces);

      saveReaderState(descriptor.content_item_id, payload)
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
    },
    [
      catalogReturnHref,
      currentLocator,
      currentPlace,
      descriptor,
      persistedViewPreferences,
      readingProgressPercent,
      savedPlaces,
      setIsSavingPlace,
      setPersistedReaderState,
      setSavedPlaces,
    ],
  );

  const handleCloseSelectionPopover = useCallback(() => {
    dismissSelectionPopover(true);
  }, [dismissSelectionPopover]);

  const handleExplainSelectionInLyceum = useCallback(() => {
    const fragment = readPendingSelection()?.fragment ?? null;
    if (!fragment) {
      setLyceumMessage('Сначала выделите фрагмент в тексте, а потом отправьте его в Ликей.');
      return;
    }

    setLyceumMessage(null);
    dismissSelectionPopover(true);
    navigateTo(
      buildLyceumPassageHref({
        contentItemId: descriptor.content_item_id,
        title: descriptor.title,
        fragment,
        placeLabel: currentPlace?.label,
        placeHint: currentPlace?.hint,
      }),
    );
  }, [
    currentPlace?.hint,
    currentPlace?.label,
    descriptor.content_item_id,
    descriptor.title,
    dismissSelectionPopover,
    navigateTo,
    readPendingSelection,
    setLyceumMessage,
  ]);

  const handleCopySelection = useCallback(() => {
    const selection = readPendingSelection();
    if (!selection) {
      setSelectionFeedback('Сначала выделите фрагмент, который хотите скопировать.');
      return;
    }

    copyTextToClipboard(selection.fullText)
      .then(() => {
        setSelectionFeedback('Цитата скопирована.');
      })
      .catch(() => {
        setSelectionFeedback('Не удалось скопировать цитату.');
      });
  }, [readPendingSelection, setSelectionFeedback]);

  const handleSaveMarkedPlace = useCallback(() => {
    const selection = readPendingSelection();
    dismissSelectionPopover(true);
    persistSavedPlace(selection);
  }, [dismissSelectionPopover, persistSavedPlace, readPendingSelection]);

  const handleSaveCurrentPlace = useCallback(() => {
    dismissSelectionPopover(true);
    persistSavedPlace(null);
  }, [dismissSelectionPopover, persistSavedPlace]);

  const handleClearSavedPlaces = useCallback(() => {
    const previousSavedPlaces = savedPlaces;
    const payload = buildReaderStatePayload(
      descriptor,
      currentPlace,
      [],
      persistedViewPreferences,
      catalogReturnHref,
      currentLocator,
      readingProgressPercent,
    );

    dismissSelectionPopover(true);
    setIsSavingPlace(true);
    setSavedPlaces([]);

    saveReaderState(descriptor.content_item_id, payload)
      .then((state) => {
        setPersistedReaderState({
          ...state,
          current_locator: mergePreciseReaderLocator(state.current_locator, currentLocator),
          view_preferences: {
            ...state.view_preferences,
            saved_places: [],
          },
        });
        setSavedPlaces([]);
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
  }, [
    catalogReturnHref,
    currentLocator,
    currentPlace,
    descriptor,
    dismissSelectionPopover,
    persistedViewPreferences,
    readingProgressPercent,
    savedPlaces,
    setIsSavingPlace,
    setPersistedReaderState,
    setSavedPlaces,
  ]);

  return {
    captureSelectionSnapshot,
    dismissSelectionPopover,
    handleClearSavedPlaces,
    handleCloseSelectionPopover,
    handleCopySelection,
    handleExplainSelectionInLyceum,
    handleSaveCurrentPlace,
    handleSaveMarkedPlace,
  };
}
