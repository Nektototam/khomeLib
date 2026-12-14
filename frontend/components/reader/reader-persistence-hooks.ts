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

const READER_LOCAL_BACKUP_PREFIX = 'khomelib:reader-pos:';
const READER_PERSIST_THROTTLE_MS = 400;

type LocalReaderBackup = {
  current_locator: ReaderLocator;
  progress_percent: number;
  current_place_label: string | null;
  current_place_hint: string | null;
  updated_at: string;
};

function getLocalBackupKey(contentItemId: string): string {
  return `${READER_LOCAL_BACKUP_PREFIX}${contentItemId}`;
}

function isMeaningfulBackupPosition(
  locator: Record<string, unknown> | null | undefined,
  progressPercent: number,
): boolean {
  if (progressPercent > 0) {
    return true;
  }

  const paragraphIndex = Number(locator?.paragraph_index);
  const charOffset = Number(locator?.char_offset);
  const chunkOffset = Number(locator?.chunk_offset);

  return (
    (Number.isFinite(paragraphIndex) && paragraphIndex > 0) ||
    (Number.isFinite(charOffset) && charOffset > 0) ||
    (Number.isFinite(chunkOffset) && chunkOffset > 0)
  );
}

function readLocalReaderBackup(contentItemId: string): LocalReaderBackup | null {
  if (globalThis.window === undefined) {
    return null;
  }

  try {
    const raw = globalThis.window.localStorage?.getItem(getLocalBackupKey(contentItemId));
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<LocalReaderBackup>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.current_locator ||
      typeof parsed.current_locator !== 'object' ||
      typeof parsed.progress_percent !== 'number' ||
      !Number.isFinite(parsed.progress_percent) ||
      typeof parsed.updated_at !== 'string'
    ) {
      return null;
    }

    return {
      current_locator: parsed.current_locator,
      progress_percent: parsed.progress_percent,
      current_place_label:
        typeof parsed.current_place_label === 'string' ? parsed.current_place_label : null,
      current_place_hint:
        typeof parsed.current_place_hint === 'string' ? parsed.current_place_hint : null,
      updated_at: parsed.updated_at,
    };
  } catch {
    return null;
  }
}

function writeLocalReaderBackup(contentItemId: string, backup: LocalReaderBackup): void {
  if (globalThis.window === undefined) {
    return;
  }

  try {
    globalThis.window.localStorage?.setItem(
      getLocalBackupKey(contentItemId),
      JSON.stringify(backup),
    );
  } catch {
    // Ignore quota or private-mode storage errors.
  }
}

function clearLocalReaderBackup(contentItemId: string): void {
  if (globalThis.window === undefined) {
    return;
  }

  try {
    globalThis.window.localStorage?.removeItem(getLocalBackupKey(contentItemId));
  } catch {
    // Ignore storage errors.
  }
}

function mergeHydratedStateWithLocalBackup(
  contentItemId: string,
  remoteState: ReaderState | null,
): ReaderState | null {
  const backup = readLocalReaderBackup(contentItemId);
  if (!backup || !isMeaningfulBackupPosition(backup.current_locator, backup.progress_percent)) {
    return remoteState;
  }

  const backupTimestamp = Date.parse(backup.updated_at);
  if (!Number.isFinite(backupTimestamp)) {
    return remoteState;
  }

  if (!remoteState) {
    return {
      content_item_id: contentItemId,
      content_item_title: null,
      progress_percent: backup.progress_percent,
      current_locator: backup.current_locator,
      current_place_label: backup.current_place_label,
      current_place_hint: backup.current_place_hint,
      has_meaningful_progress: true,
      first_opened_at: backup.updated_at,
      last_opened_at: backup.updated_at,
      completed_at: backup.progress_percent >= 100 ? backup.updated_at : null,
      open_count: 1,
      view_preferences: {},
    };
  }

  const remoteTimestamp = Date.parse(remoteState.last_opened_at ?? '');
  const remoteIsMeaningful = isMeaningfulBackupPosition(
    remoteState.current_locator,
    remoteState.progress_percent,
  );
  if (remoteIsMeaningful && Number.isFinite(remoteTimestamp) && remoteTimestamp >= backupTimestamp) {
    return remoteState;
  }

  return {
    ...remoteState,
    progress_percent: backup.progress_percent,
    current_locator: {
      ...remoteState.current_locator,
      ...backup.current_locator,
    },
    current_place_label: backup.current_place_label ?? remoteState.current_place_label,
    current_place_hint: backup.current_place_hint ?? remoteState.current_place_hint,
    has_meaningful_progress: true,
    last_opened_at: backup.updated_at,
  };
}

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
        const remoteState = await getReaderState(contentItemId);
        if (cancelled) {
          return;
        }

        const state = mergeHydratedStateWithLocalBackup(contentItemId, remoteState) ?? remoteState;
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

        if (error instanceof ApiError && error.status === 404 && !cancelled) {
          const fallbackState = mergeHydratedStateWithLocalBackup(contentItemId, null);
          if (fallbackState) {
            setPersistedReaderState(fallbackState);
            const fallbackPlace = getStateCurrentPlace(fallbackState);
            if (fallbackPlace) {
              setActiveSection(fallbackPlace);
            }
          }
        } else if (!cancelled) {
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
  const requestSeqRef = useRef(0);
  const lastDispatchedAtRef = useRef(0);
  const pendingPersistRef = useRef<{
    contentItemId: string;
    currentLocator: ReaderLocator | null;
    currentLocationSignature: string;
    payload: ReturnType<typeof buildReaderStatePayload>;
  } | null>(null);

  useEffect(() => {
    savedPlacesRef.current = savedPlaces;
  }, [savedPlaces]);

  useEffect(() => {
    didHydrateSignatureRef.current = false;
    lastPersistedLocationRef.current = null;
    lastDispatchedAtRef.current = 0;
    pendingPersistRef.current = null;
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

    if (isMeaningfulBackupPosition(payload.current_locator, payload.progress_percent)) {
      writeLocalReaderBackup(contentItemId, {
        current_locator: payload.current_locator,
        progress_percent: payload.progress_percent,
        current_place_label: currentPlace.label,
        current_place_hint: currentPlace.hint,
        updated_at: new Date().toISOString(),
      });
    }

    pendingPersistRef.current = {
      contentItemId,
      currentLocator,
      currentLocationSignature,
      payload,
    };

    const dispatchPersist = () => {
      const pending = pendingPersistRef.current;
      if (!pending || pending.currentLocationSignature !== currentLocationSignature) {
        return;
      }

      pendingPersistRef.current = null;
      lastDispatchedAtRef.current = Date.now();
      const requestSeq = ++requestSeqRef.current;

      saveReaderState(pending.contentItemId, pending.payload)
        .then((state) => {
          if (requestSeq !== requestSeqRef.current) {
            return;
          }

          const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, savedPlacesRef.current);
          const normalizedViewPreferences = ensureSavedPlacesViewPreferences(
            state.view_preferences,
            mergedSavedPlaces,
          );
          clearLocalReaderBackup(pending.contentItemId);
          lastPersistedLocationRef.current = pending.currentLocationSignature;
          setPersistedReaderState({
            ...state,
            current_locator: mergePreciseReaderLocator(
              state.current_locator,
              pending.currentLocator,
            ),
            view_preferences: normalizedViewPreferences,
          });
          setSavedPlaces(mergedSavedPlaces);
        })
        .catch((error) => {
          if (error instanceof AuthRequiredError) {
            redirectToLogin(error.returnTo);
          }
        });
    };

    const elapsedMs = Date.now() - lastDispatchedAtRef.current;
    if (elapsedMs >= READER_PERSIST_THROTTLE_MS) {
      dispatchPersist();
      return;
    }

    const timerId = globalThis.setTimeout(
      dispatchPersist,
      Math.max(0, READER_PERSIST_THROTTLE_MS - elapsedMs),
    );

    return () => {
      globalThis.clearTimeout(timerId);
    };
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

  useEffect(() => {
    if (globalThis.window === undefined || globalThis.document === undefined) {
      return;
    }

    const flushPendingProgress = () => {
      const pending = pendingPersistRef.current;
      if (!pending) {
        return;
      }

      pendingPersistRef.current = null;
      lastPersistedLocationRef.current = pending.currentLocationSignature;
      void saveReaderState(pending.contentItemId, pending.payload, { keepalive: true }).catch(
        () => undefined,
      );
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingProgress();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    globalThis.window.addEventListener('pagehide', flushPendingProgress);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      globalThis.window.removeEventListener('pagehide', flushPendingProgress);
    };
  }, []);
}
