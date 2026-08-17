'use client';

import { useEffect, useRef, useState } from 'react';

import { AuthRequiredError, ApiError, redirectToLogin } from '@/lib/api/client';
import { getReaderState, saveReaderState } from '@/lib/api/personalization';
import type { ReaderLocator, ReaderState } from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
  ReaderSavedPlace,
} from '@/lib/types/reader';

import {
  buildLocationSignature,
  buildReaderPositionMetrics,
  mergePreciseReaderLocator,
} from './reader-navigation';
import {
  buildReaderStatePayload,
  ensureSavedPlacesViewPreferences,
  getStateCurrentPlace,
  mergeSavedPlaces,
} from './reader-persistence';

export function useHydrateReaderState(
  contentItemId: string,
  setActiveSection: React.Dispatch<React.SetStateAction<ReaderCurrentPlace | null>>,
) {
  const [persistedReaderState, setPersistedReaderState] = useState<ReaderState | null>(null);
  const [readerStateHydrated, setReaderStateHydrated] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState<ReaderSavedPlace[]>([]);
  const savedPlacesRef = useRef<ReaderSavedPlace[]>([]);

  useEffect(() => {
    savedPlacesRef.current = savedPlaces;
  }, [savedPlaces]);

  useEffect(() => {
    let cancelled = false;

    async function hydrateReaderState() {
      try {
        const state = await getReaderState(contentItemId);
        if (cancelled) {
          return;
        }

        const savedPlace = getStateCurrentPlace(state);
        const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, savedPlacesRef.current);
        setPersistedReaderState({
          ...state,
          view_preferences: ensureSavedPlacesViewPreferences(
            state.view_preferences,
            mergedSavedPlaces,
          ),
        });
        setSavedPlaces(mergedSavedPlaces);
        if (savedPlace) {
          setActiveSection(savedPlace);
        }
      } catch (error) {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
          return;
        }

        if (!(error instanceof ApiError && error.status === 404) && !cancelled) {
          setPersistedReaderState(null);
          setSavedPlaces([]);
        }
      } finally {
        if (!cancelled) {
          setReaderStateHydrated(true);
        }
      }
    }

    void hydrateReaderState();

    return () => {
      cancelled = true;
    };
  }, [contentItemId, setActiveSection]);

  return {
    persistedReaderState,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  };
}

export function usePersistReaderProgress({
  catalogReturnHref,
  contentItemId,
  currentLocator,
  currentLocationSignature,
  currentPlace,
  currentProgressPercent,
  defaultLocationSignature,
  descriptor,
  persistedReaderState,
  persistedViewPreferences,
  readerStateHydrated,
  savedPlaces,
  setPersistedReaderState,
  setSavedPlaces,
}: {
  catalogReturnHref: string | null;
  contentItemId: string;
  currentLocator: ReaderLocator | null;
  currentLocationSignature: string | null;
  currentPlace: ReaderCurrentPlace | null;
  currentProgressPercent: number;
  defaultLocationSignature: string | null;
  descriptor: ReaderDescriptor;
  persistedReaderState: ReaderState | null;
  persistedViewPreferences: Record<string, unknown>;
  readerStateHydrated: boolean;
  savedPlaces: ReaderSavedPlace[];
  setPersistedReaderState: React.Dispatch<React.SetStateAction<ReaderState | null>>;
  setSavedPlaces: React.Dispatch<React.SetStateAction<ReaderSavedPlace[]>>;
}) {
  const lastPersistedLocationRef = useRef<string | null>(null);
  const savedPlacesRef = useRef(savedPlaces);
  const didHydrateSignatureRef = useRef(false);

  useEffect(() => {
    savedPlacesRef.current = savedPlaces;
  }, [savedPlaces]);

  useEffect(() => {
    didHydrateSignatureRef.current = false;
    lastPersistedLocationRef.current = null;
  }, [contentItemId]);

  useEffect(() => {
    if (!readerStateHydrated || didHydrateSignatureRef.current) {
      return;
    }

    didHydrateSignatureRef.current = true;
    lastPersistedLocationRef.current = buildLocationSignature(
      getStateCurrentPlace(persistedReaderState),
      buildReaderPositionMetrics(
        descriptor,
        persistedReaderState?.current_locator,
        persistedReaderState?.progress_percent ?? null,
      ),
    );
  }, [descriptor, persistedReaderState, readerStateHydrated]);

  useEffect(() => {
    if (!readerStateHydrated || currentLocationSignature === null || !currentPlace) {
      return;
    }

    if (!persistedReaderState && currentLocationSignature === defaultLocationSignature) {
      return;
    }

    if (lastPersistedLocationRef.current === currentLocationSignature) {
      return;
    }

    const payload = buildReaderStatePayload(
      descriptor,
      currentPlace,
      savedPlaces,
      persistedViewPreferences,
      catalogReturnHref,
      currentLocator,
      currentProgressPercent,
    );

    saveReaderState(contentItemId, payload)
      .then((state) => {
        const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, savedPlacesRef.current);
        const normalizedViewPreferences = ensureSavedPlacesViewPreferences(
          state.view_preferences,
          mergedSavedPlaces,
        );
        lastPersistedLocationRef.current = currentLocationSignature;
        setPersistedReaderState({
          ...state,
          current_locator: mergePreciseReaderLocator(state.current_locator, currentLocator),
          view_preferences: normalizedViewPreferences,
        });
        setSavedPlaces(mergedSavedPlaces);
      })
      .catch((error) => {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
        }
      });
  }, [
    catalogReturnHref,
    contentItemId,
    currentLocator,
    currentLocationSignature,
    currentPlace,
    currentProgressPercent,
    defaultLocationSignature,
    descriptor,
    persistedReaderState,
    persistedViewPreferences,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  ]);
}
