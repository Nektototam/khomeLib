'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Copy,
  Headphones,
  Highlighter,
  List,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Search,
  Settings2,
  StickyNote,
  X,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiError, AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import { createNote, deleteNote, listNotes } from '@/lib/api/notes';
import {
  deletePersonalCopy,
  getReaderState,
  saveReaderState,
} from '@/lib/api/personalization';
import { deleteTtsCache, getTtsConfig } from '@/lib/api/tts';
import { getCatalogReturnHrefFromSearchParams } from '@/lib/formatters/catalog-navigation';
import { buildLyceumBookHref, buildLyceumPassageHref } from '@/lib/lyceum';
import type { NoteDto } from '@/lib/types/notes';
import type {
  ReaderLocator,
  ReaderPreferencesV1,
  ReaderState,
} from '@/lib/types/personalization';
import type { ReaderDescriptor, ReaderSavedPlace } from '@/lib/types/reader';
import type { TtsConfig } from '@/lib/types/tts';
import type { FoliateTocItem } from '@/vendor/foliate-js/view.js';

import {
  DEFAULT_READER_FLOW_MODE,
  extractFlowMode,
  extractSavedPlaces,
  getThemePalette,
  isFoliateSupportedFormat,
  mergeFlowModeIntoViewPreferences,
  mergeSavedPlacesIntoViewPreferences,
  resolveInitialFoliateTarget,
  type ReaderFlowMode,
} from './foliate-config';
import {
  FoliateReaderCanvas,
  type FoliateHighlightItem,
  type FoliateReaderHandle,
  type FoliateRelocatePayload,
  type FoliateSearchGroup,
  type FoliateSelectionEvent,
} from './foliate-reader-canvas';
import { PlainTextReaderCanvas } from './plain-text-reader-canvas';
import { buildNoteLocatorFromSelection } from './reader-notes';
import {
  ReaderPanelsDrawer,
  type ReaderDrawerTab,
} from './reader-panels-drawer';
import {
  mergeReaderPreferencesIntoViewPreferences,
  resolveEffectiveReaderPreferencesV1,
} from './reader-preferences';
import { TtsMiniPlayer, type TtsJumpRequest, type TtsReaderPosition } from './tts-mini-player';

type ReaderViewProps = Readonly<{
  descriptor: ReaderDescriptor;
  basePath: string;
  preferenceSeed?: Partial<ReaderPreferencesV1> | null;
  initialCfi?: string | null;
}>;

type ActiveSelection = {
  text: string;
  label: string;
  cfi: string | null;
  placeLabel: string | null;
};

type LocalBackup = {
  cfi: string | null;
  fraction: number;
  progressPercent: number;
  tocLabel: string | null;
  updatedAt: string;
};

const BACKUP_PREFIX = 'khomelib:reader-pos:';
const PERSIST_DEBOUNCE_MS = 600;

function readLocalBackup(contentItemId: string): LocalBackup | null {
  if (globalThis.window === undefined) {
    return null;
  }
  try {
    const raw = globalThis.window.localStorage?.getItem(`${BACKUP_PREFIX}${contentItemId}`);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<LocalBackup>;
    if (typeof parsed.progressPercent !== 'number' || typeof parsed.updatedAt !== 'string') {
      return null;
    }
    return {
      cfi: typeof parsed.cfi === 'string' ? parsed.cfi : null,
      fraction: typeof parsed.fraction === 'number' ? parsed.fraction : parsed.progressPercent / 100,
      progressPercent: parsed.progressPercent,
      tocLabel: typeof parsed.tocLabel === 'string' ? parsed.tocLabel : null,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

function writeLocalBackup(contentItemId: string, backup: LocalBackup): void {
  if (globalThis.window === undefined) {
    return;
  }
  try {
    globalThis.window.localStorage?.setItem(`${BACKUP_PREFIX}${contentItemId}`, JSON.stringify(backup));
  } catch {
    // Ignore private-mode / quota errors.
  }
}

function clearLocalBackup(contentItemId: string): void {
  if (globalThis.window === undefined) {
    return;
  }
  try {
    globalThis.window.localStorage?.removeItem(`${BACKUP_PREFIX}${contentItemId}`);
  } catch {
    // Ignore storage errors.
  }
}

function extractCatalogReturnHref(basePath: string): string | null {
  const [, search = ''] = basePath.split('?');
  if (!search) {
    return null;
  }
  return getCatalogReturnHrefFromSearchParams(
    Object.fromEntries(new URLSearchParams(search).entries()),
  );
}

export function ReaderView({
  descriptor,
  basePath,
  preferenceSeed = null,
  initialCfi = null,
}: ReaderViewProps) {
  const router = useRouter();
  const foliateRef = useRef<FoliateReaderHandle | null>(null);

  const canUseFoliate = Boolean(
    descriptor.source_file_id && isFoliateSupportedFormat(descriptor.source_format),
  );
  const canUsePlainText = !canUseFoliate && Boolean(descriptor.content?.text?.trim());

  const [hydrated, setHydrated] = useState(false);
  const [persistedState, setPersistedState] = useState<ReaderState | null>(null);
  const [preferences, setPreferences] = useState<ReaderPreferencesV1>(() =>
    resolveEffectiveReaderPreferencesV1({}, preferenceSeed),
  );
  const [flowMode, setFlowMode] = useState<ReaderFlowMode>(DEFAULT_READER_FLOW_MODE);
  const [savedPlaces, setSavedPlaces] = useState<ReaderSavedPlace[]>([]);
  const [notes, setNotes] = useState<NoteDto[]>([]);

  const [toc, setToc] = useState<FoliateTocItem[]>([]);
  const [activeTocHref, setActiveTocHref] = useState<string | null>(null);
  const [currentLocation, setCurrentLocation] = useState<FoliateRelocatePayload>({
    cfi: null,
    fraction: 0,
    progressPercent: 0,
    tocLabel: null,
    tocHref: null,
    pageLabel: null,
    locationCurrent: null,
    locationTotal: null,
  });
  const [initialTarget, setInitialTarget] = useState<string | { fraction: number } | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  const [isZenMode, setIsZenMode] = useState(false);
  const [zenChromeVisible, setZenChromeVisible] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<ReaderDrawerTab>('toc');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchGroups, setSearchGroups] = useState<FoliateSearchGroup[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [activeSelection, setActiveSelection] = useState<ActiveSelection | null>(null);
  const [isNoteEditorOpen, setIsNoteEditorOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [isSavingAction, setIsSavingAction] = useState(false);
  const [footnoteText, setFootnoteText] = useState<string | null>(null);
  const [isDeletingPersonalCopy, setIsDeletingPersonalCopy] = useState(false);

  const [ttsConfig, setTtsConfig] = useState<TtsConfig | null>(null);
  const [ttsPlayerOpen, setTtsPlayerOpen] = useState(false);
  const [ttsInitialPosition, setTtsInitialPosition] = useState<TtsReaderPosition | null>(null);
  const [ttsJumpRequest, setTtsJumpRequest] = useState<TtsJumpRequest | null>(null);
  const [activeTtsParagraphIdx, setActiveTtsParagraphIdx] = useState<number | null>(null);
  const [hasTtsCache, setHasTtsCache] = useState(false);
  const [isDeletingTtsCache, setIsDeletingTtsCache] = useState(false);
  const ttsJumpTokenRef = useRef(0);

  const persistedViewPrefsRef = useRef<Record<string, unknown>>({});
  const pendingPersistRef = useRef<{
    locator: ReaderLocator;
    progressPercent: number;
    viewPreferences: Record<string, unknown>;
  } | null>(null);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPersistedKeyRef = useRef<string>('');

  const catalogReturnHref = useMemo(() => extractCatalogReturnHref(basePath), [basePath]);
  const resolvedInitialCfi = useMemo(() => {
    const explicit = typeof initialCfi === 'string' ? initialCfi.trim() : '';
    if (explicit) {
      return explicit;
    }
    const [, search = ''] = basePath.split('?');
    if (!search) {
      return null;
    }
    const fromBasePath = new URLSearchParams(search).get('cfi')?.trim() ?? '';
    return fromBasePath || null;
  }, [basePath, initialCfi]);
  const lastAppliedDeepLinkCfiRef = useRef<string | null>(null);
  const lyceumBookHref = useMemo(
    () =>
      buildLyceumBookHref({
        contentItemId: descriptor.content_item_id,
        title: descriptor.title,
      }),
    [descriptor.content_item_id, descriptor.title],
  );

  // Hydrate persisted reader state & notes
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const [stateResult, notesResult] = await Promise.allSettled([
        getReaderState(descriptor.content_item_id),
        listNotes(descriptor.content_item_id),
      ]);

      if (cancelled) {
        return;
      }

      if (notesResult.status === 'fulfilled') {
        setNotes(notesResult.value.items);
      } else {
        setNotes([]);
      }

      let remoteState: ReaderState | null = null;
      if (stateResult.status === 'fulfilled') {
        remoteState = stateResult.value;
      } else if (stateResult.reason instanceof AuthRequiredError) {
        redirectToLogin(stateResult.reason.returnTo);
        return;
      } else if (!(stateResult.reason instanceof ApiError && stateResult.reason.status === 404)) {
        remoteState = null;
      }

      const localBackup = readLocalBackup(descriptor.content_item_id);
      const remoteTs = remoteState?.last_opened_at ? Date.parse(remoteState.last_opened_at) : 0;
      const backupTs = localBackup ? Date.parse(localBackup.updatedAt) : 0;
      const useBackup = Boolean(localBackup && Number.isFinite(backupTs) && backupTs > remoteTs);

      const viewPrefs = (remoteState?.view_preferences ?? {}) as Record<string, unknown>;
      persistedViewPrefsRef.current = viewPrefs;

      setPersistedState(remoteState);
      setPreferences(resolveEffectiveReaderPreferencesV1(viewPrefs, preferenceSeed));
      setFlowMode(extractFlowMode(viewPrefs));
      setSavedPlaces(extractSavedPlaces(viewPrefs));

      if (resolvedInitialCfi) {
        lastAppliedDeepLinkCfiRef.current = resolvedInitialCfi;
        setInitialTarget(resolvedInitialCfi);
        setCurrentLocation((prev) => ({
          ...prev,
          cfi: resolvedInitialCfi,
        }));
      } else if (useBackup && localBackup) {
        const target = localBackup.cfi ?? (localBackup.fraction > 0 ? { fraction: localBackup.fraction } : null);
        setInitialTarget(target);
        setCurrentLocation((prev) => ({
          ...prev,
          cfi: localBackup.cfi,
          fraction: localBackup.fraction,
          progressPercent: localBackup.progressPercent,
          tocLabel: localBackup.tocLabel,
        }));
      } else if (remoteState?.has_meaningful_progress) {
        setInitialTarget(
          resolveInitialFoliateTarget(remoteState.current_locator, remoteState.progress_percent),
        );
        setCurrentLocation((prev) => ({
          ...prev,
          cfi: typeof remoteState.current_locator?.cfi === 'string' ? remoteState.current_locator.cfi : null,
          fraction:
            typeof remoteState.current_locator?.fraction === 'number'
              ? remoteState.current_locator.fraction
              : (remoteState.progress_percent ?? 0) / 100,
          progressPercent: remoteState.progress_percent ?? 0,
          tocLabel: remoteState.current_place_label ?? null,
        }));
      } else {
        setInitialTarget(null);
      }

      setHydrated(true);
    }

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [descriptor.content_item_id, preferenceSeed, resolvedInitialCfi]);

  // Fail-soft fetch of TTS configuration (keeps reader usable when TTS is off or unavailable)
  useEffect(() => {
    let cancelled = false;
    const maybePromise = getTtsConfig();
    if (!maybePromise || typeof maybePromise.then !== 'function') {
      return;
    }
    void maybePromise
      .then((config) => {
        if (!cancelled && config?.enabled) {
          setTtsConfig(config);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated || !resolvedInitialCfi || lastAppliedDeepLinkCfiRef.current === resolvedInitialCfi) {
      return;
    }
    lastAppliedDeepLinkCfiRef.current = resolvedInitialCfi;
    void foliateRef.current?.goTo(resolvedInitialCfi);
  }, [hydrated, resolvedInitialCfi]);

  const buildViewPreferencesPayload = useCallback(
    (
      nextPrefs: ReaderPreferencesV1,
      nextFlow: ReaderFlowMode,
      nextSavedPlaces: ReaderSavedPlace[],
    ): Record<string, unknown> => {
      let merged = { ...persistedViewPrefsRef.current };
      merged = mergeReaderPreferencesIntoViewPreferences(merged, nextPrefs);
      merged = mergeFlowModeIntoViewPreferences(merged, nextFlow);
      merged = mergeSavedPlacesIntoViewPreferences(merged, nextSavedPlaces);
      if (catalogReturnHref) {
        merged.catalog_return_href = catalogReturnHref;
      }
      return merged;
    },
    [catalogReturnHref],
  );

  const schedulePersist = useCallback(
    (
      locator: ReaderLocator,
      progressPercent: number,
      viewPreferences: Record<string, unknown>,
      immediate = false,
    ) => {
      const key = JSON.stringify({
        cfi: locator.cfi ?? null,
        progressPercent,
        viewPreferences,
      });
      if (!immediate && key === lastPersistedKeyRef.current) {
        return;
      }

      pendingPersistRef.current = { locator, progressPercent, viewPreferences };

      const dispatch = () => {
        const pending = pendingPersistRef.current;
        if (!pending) {
          return;
        }
        pendingPersistRef.current = null;
        lastPersistedKeyRef.current = key;
        void saveReaderState(descriptor.content_item_id, {
          current_locator: pending.locator,
          progress_percent: pending.progressPercent,
          view_preferences: pending.viewPreferences,
        })
          .then((saved) => {
            clearLocalBackup(descriptor.content_item_id);
            setPersistedState(saved);
            persistedViewPrefsRef.current = saved.view_preferences ?? pending.viewPreferences;
          })
          .catch((error) => {
            if (error instanceof AuthRequiredError) {
              redirectToLogin(error.returnTo);
            }
          });
      };

      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }

      if (immediate) {
        dispatch();
        return;
      }

      persistTimerRef.current = setTimeout(dispatch, PERSIST_DEBOUNCE_MS);
    },
    [descriptor.content_item_id],
  );

  // Flush pending progress on tab close / backgrounding (critical for tablets)
  useEffect(() => {
    const flush = () => {
      const pending = pendingPersistRef.current;
      if (!pending) {
        return;
      }
      pendingPersistRef.current = null;
      void saveReaderState(
        descriptor.content_item_id,
        {
          current_locator: pending.locator,
          progress_percent: pending.progressPercent,
          view_preferences: pending.viewPreferences,
        },
        { keepalive: true },
      ).catch(() => undefined);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    globalThis.window?.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      globalThis.window?.removeEventListener('pagehide', flush);
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
      }
    };
  }, [descriptor.content_item_id]);

  // Global keyboard shortcuts (outside iframe)
  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setDrawerTab('search');
        setDrawerOpen(true);
        return;
      }

      if (event.key === 'Escape') {
        if (footnoteText) {
          setFootnoteText(null);
        } else if (activeSelection) {
          setActiveSelection(null);
          foliateRef.current?.deselect();
        } else if (isZenMode) {
          setIsZenMode(false);
        }
        return;
      }

      if (canUseFoliate) {
        if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
          event.preventDefault();
          void foliateRef.current?.prev();
        } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
          event.preventDefault();
          void foliateRef.current?.next();
        }
      }
    };

    globalThis.window?.addEventListener('keydown', handleKeydown);
    return () => {
      globalThis.window?.removeEventListener('keydown', handleKeydown);
    };
  }, [activeSelection, canUseFoliate, footnoteText, isZenMode]);

  const handleFoliateReady = useCallback((loadedToc: FoliateTocItem[]) => {
    setToc(loadedToc);
    setEngineError(null);
  }, []);

  const handleRelocate = useCallback(
    (payload: FoliateRelocatePayload) => {
      setCurrentLocation(payload);
      setActiveTocHref(payload.tocHref);

      writeLocalBackup(descriptor.content_item_id, {
        cfi: payload.cfi,
        fraction: payload.fraction,
        progressPercent: payload.progressPercent,
        tocLabel: payload.tocLabel,
        updatedAt: new Date().toISOString(),
      });

      const locator: ReaderLocator = {
        cfi: payload.cfi,
        fraction: payload.fraction,
        navigation_mode: flowMode,
        navigation_label: payload.tocLabel ?? descriptor.title,
        navigation_hint: `${payload.progressPercent}%`,
        reader_type: 'foliate',
      };
      const viewPrefs = buildViewPreferencesPayload(preferences, flowMode, savedPlaces);
      schedulePersist(locator, payload.progressPercent, viewPrefs);
    },
    [
      buildViewPreferencesPayload,
      descriptor.content_item_id,
      descriptor.title,
      flowMode,
      preferences,
      savedPlaces,
      schedulePersist,
    ],
  );

  const handlePlainTextProgress = useCallback(
    (fraction: number, placeLabel: string) => {
      const progressPercent = Math.round(fraction * 100);
      setCurrentLocation((prev) => ({
        ...prev,
        fraction,
        progressPercent,
        tocLabel: placeLabel,
      }));
      const locator: ReaderLocator = {
        fraction,
        navigation_mode: 'scrolled',
        navigation_label: placeLabel,
        navigation_hint: `${progressPercent}%`,
        reader_type: 'plain-text',
      };
      const viewPrefs = buildViewPreferencesPayload(preferences, flowMode, savedPlaces);
      schedulePersist(locator, progressPercent, viewPrefs);
    },
    [buildViewPreferencesPayload, flowMode, preferences, savedPlaces, schedulePersist],
  );

  const handlePreferencesChange = useCallback(
    (patch: Partial<ReaderPreferencesV1>) => {
      const nextPrefs = { ...preferences, ...patch };
      setPreferences(nextPrefs);
      const viewPrefs = buildViewPreferencesPayload(nextPrefs, flowMode, savedPlaces);
      const locator: ReaderLocator = {
        ...(persistedState?.current_locator ?? {}),
        cfi: currentLocation.cfi,
        fraction: currentLocation.fraction,
        navigation_label: currentLocation.tocLabel ?? descriptor.title,
        reader_type: canUseFoliate ? 'foliate' : 'plain-text',
      };
      schedulePersist(locator, currentLocation.progressPercent, viewPrefs, true);
    },
    [
      buildViewPreferencesPayload,
      canUseFoliate,
      currentLocation,
      descriptor.title,
      flowMode,
      persistedState?.current_locator,
      preferences,
      savedPlaces,
      schedulePersist,
    ],
  );

  const handleFlowModeChange = useCallback(
    (nextFlow: ReaderFlowMode) => {
      setFlowMode(nextFlow);
      const viewPrefs = buildViewPreferencesPayload(preferences, nextFlow, savedPlaces);
      const locator: ReaderLocator = {
        ...(persistedState?.current_locator ?? {}),
        cfi: currentLocation.cfi,
        fraction: currentLocation.fraction,
        navigation_mode: nextFlow,
        navigation_label: currentLocation.tocLabel ?? descriptor.title,
        reader_type: 'foliate',
      };
      schedulePersist(locator, currentLocation.progressPercent, viewPrefs, true);
    },
    [
      buildViewPreferencesPayload,
      currentLocation,
      descriptor.title,
      persistedState?.current_locator,
      preferences,
      savedPlaces,
      schedulePersist,
    ],
  );

  const handleToggleBookmark = useCallback(() => {
    const label = currentLocation.tocLabel || `${currentLocation.progressPercent}%`;
    const newPlace: ReaderSavedPlace & { cfi?: string | null } = {
      id: `bm-${Date.now()}`,
      label,
      hint: `${currentLocation.progressPercent}%`,
      anchorId: currentLocation.cfi,
      cfi: currentLocation.cfi,
      chunkOffset: null,
      chunkLimit: null,
      createdAt: new Date().toISOString(),
    };
    const nextPlaces = [newPlace, ...savedPlaces].slice(0, 50);
    setSavedPlaces(nextPlaces);
    const viewPrefs = buildViewPreferencesPayload(preferences, flowMode, nextPlaces);
    const locator: ReaderLocator = {
      ...(persistedState?.current_locator ?? {}),
      cfi: currentLocation.cfi,
      fraction: currentLocation.fraction,
      navigation_label: label,
      reader_type: canUseFoliate ? 'foliate' : 'plain-text',
    };
    schedulePersist(locator, currentLocation.progressPercent, viewPrefs, true);
    setActionFeedback('Закладка сохранена.');
    setTimeout(() => setActionFeedback(null), 2000);
  }, [
    buildViewPreferencesPayload,
    canUseFoliate,
    currentLocation,
    flowMode,
    persistedState?.current_locator,
    preferences,
    savedPlaces,
    schedulePersist,
  ]);

  const handleRemoveSavedPlace = useCallback(
    (id: string) => {
      const nextPlaces = savedPlaces.filter((item) => item.id !== id);
      setSavedPlaces(nextPlaces);
      const viewPrefs = buildViewPreferencesPayload(preferences, flowMode, nextPlaces);
      const locator: ReaderLocator = {
        ...(persistedState?.current_locator ?? {}),
        cfi: currentLocation.cfi,
        fraction: currentLocation.fraction,
      };
      schedulePersist(locator, currentLocation.progressPercent, viewPrefs, true);
    },
    [
      buildViewPreferencesPayload,
      currentLocation,
      flowMode,
      persistedState?.current_locator,
      preferences,
      savedPlaces,
      schedulePersist,
    ],
  );

  const handleSaveHighlight = useCallback(async () => {
    if (!activeSelection) {
      return;
    }
    setIsSavingAction(true);
    try {
      const locator = buildNoteLocatorFromSelection(
        {
          label: activeSelection.placeLabel ?? currentLocation.tocLabel ?? descriptor.title,
          hint: `${currentLocation.progressPercent}%`,
          anchorId: activeSelection.cfi,
        },
        {
          label: activeSelection.label,
          fullText: activeSelection.text,
          cfi: activeSelection.cfi,
        },
        { cfi: activeSelection.cfi },
      );
      const created = await createNote({
        content_item_id: descriptor.content_item_id,
        kind: 'highlight',
        body: activeSelection.text,
        locator,
        source: 'reader',
      });
      setNotes((prev) => [created, ...prev]);
      setActiveSelection(null);
      foliateRef.current?.deselect();
      setActionFeedback('Выделение сохранено.');
      setTimeout(() => setActionFeedback(null), 2000);
    } catch (error) {
      if (error instanceof AuthRequiredError) {
        redirectToLogin(error.returnTo);
        return;
      }
      setActionFeedback('Не удалось сохранить выделение.');
    } finally {
      setIsSavingAction(false);
    }
  }, [activeSelection, currentLocation, descriptor.content_item_id, descriptor.title]);

  const handleSaveNote = useCallback(async () => {
    if (!activeSelection || !noteDraft.trim()) {
      return;
    }
    setIsSavingAction(true);
    try {
      const locator = buildNoteLocatorFromSelection(
        {
          label: activeSelection.placeLabel ?? currentLocation.tocLabel ?? descriptor.title,
          hint: `${currentLocation.progressPercent}%`,
          anchorId: activeSelection.cfi,
        },
        {
          label: activeSelection.label,
          fullText: activeSelection.text,
          cfi: activeSelection.cfi,
        },
        { cfi: activeSelection.cfi },
      );
      const created = await createNote({
        content_item_id: descriptor.content_item_id,
        kind: 'note',
        body: noteDraft.trim(),
        locator,
        source: 'reader',
      });
      setNotes((prev) => [created, ...prev]);
      setNoteDraft('');
      setIsNoteEditorOpen(false);
      setActiveSelection(null);
      foliateRef.current?.deselect();
      setActionFeedback('Заметка сохранена.');
      setTimeout(() => setActionFeedback(null), 2000);
    } catch (error) {
      if (error instanceof AuthRequiredError) {
        redirectToLogin(error.returnTo);
        return;
      }
      setActionFeedback('Не удалось сохранить заметку.');
    } finally {
      setIsSavingAction(false);
    }
  }, [activeSelection, currentLocation, descriptor.content_item_id, descriptor.title, noteDraft]);

  const handleDeleteNote = useCallback(async (noteId: string) => {
    try {
      await deleteNote(noteId);
      setNotes((prev) => prev.filter((item) => item.id !== noteId));
    } catch (error) {
      if (error instanceof AuthRequiredError) {
        redirectToLogin(error.returnTo);
      }
    }
  }, []);

  const handleCopySelection = useCallback(async () => {
    if (!activeSelection) {
      return;
    }
    try {
      await globalThis.navigator?.clipboard?.writeText(activeSelection.text);
      setActionFeedback('Цитата скопирована.');
      setTimeout(() => setActionFeedback(null), 2000);
    } catch {
      setActionFeedback('Не удалось скопировать.');
    }
  }, [activeSelection]);

  const handleExplainInLyceum = useCallback(() => {
    if (!activeSelection) {
      return;
    }
    const href = buildLyceumPassageHref({
      contentItemId: descriptor.content_item_id,
      title: descriptor.title,
      fragment: activeSelection.text,
      placeLabel: activeSelection.placeLabel ?? currentLocation.tocLabel,
      placeHint: `${currentLocation.progressPercent}%`,
    });
    router.push(href);
  }, [activeSelection, currentLocation, descriptor.content_item_id, descriptor.title, router]);

  const handleSubmitSearch = useCallback(async () => {
    if (!foliateRef.current || !searchQuery.trim()) {
      return;
    }
    setIsSearching(true);
    setSearchGroups([]);
    try {
      const groups = await foliateRef.current.search(searchQuery, (partial) => {
        setSearchGroups(partial);
      });
      setSearchGroups(groups);
    } finally {
      setIsSearching(false);
    }
  }, [searchQuery]);

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    setSearchGroups([]);
    foliateRef.current?.clearSearch();
  }, []);

  const handleDeletePersonalCopy = useCallback(async () => {
    setIsDeletingPersonalCopy(true);
    try {
      await deletePersonalCopy(descriptor.content_item_id);
      router.refresh();
    } finally {
      setIsDeletingPersonalCopy(false);
    }
  }, [descriptor.content_item_id, router]);

  const handleOpenTtsPlayer = useCallback(
    (options?: {
      paragraphIdx?: number;
      excerpt?: string | null;
      tocLabel?: string | null;
      fraction?: number | null;
      autoPlay?: boolean;
    }) => {
      if (!ttsConfig?.enabled) {
        return;
      }
      const capturedExcerpt =
        options?.excerpt !== undefined
          ? options.excerpt
          : (foliateRef.current?.getCurrentPageExcerpt?.() ?? null);
      const capturedTocLabel =
        options?.tocLabel !== undefined ? options.tocLabel : currentLocation.tocLabel;
      const capturedFraction =
        options?.fraction !== undefined ? options.fraction : currentLocation.fraction;
      const position: TtsReaderPosition = {
        excerpt: capturedExcerpt,
        tocLabel: capturedTocLabel,
        fraction: capturedFraction,
      };
      if (!ttsPlayerOpen) {
        setTtsInitialPosition(position);
      }
      setTtsPlayerOpen(true);
      if (
        typeof options?.paragraphIdx === 'number' ||
        options?.autoPlay ||
        Boolean(options?.excerpt?.trim())
      ) {
        ttsJumpTokenRef.current += 1;
        setTtsJumpRequest({
          token: ttsJumpTokenRef.current,
          paragraphIdx: options?.paragraphIdx,
          excerpt: capturedExcerpt,
          tocLabel: capturedTocLabel,
          fraction: capturedFraction,
          autoPlay: options?.autoPlay ?? true,
        });
      }
    },
    [currentLocation.fraction, currentLocation.tocLabel, ttsConfig?.enabled, ttsPlayerOpen],
  );

  const handleDeleteTtsCache = useCallback(async () => {
    setIsDeletingTtsCache(true);
    try {
      await deleteTtsCache(descriptor.content_item_id);
      setHasTtsCache(false);
      setActiveTtsParagraphIdx(null);
      setTtsPlayerOpen(false);
      setActionFeedback('Аудиокэш озвучки удалён.');
      setTimeout(() => setActionFeedback(null), 2000);
    } catch (error) {
      if (error instanceof AuthRequiredError) {
        redirectToLogin(error.returnTo);
        return;
      }
      setActionFeedback('Не удалось удалить аудиокэш.');
    } finally {
      setIsDeletingTtsCache(false);
    }
  }, [descriptor.content_item_id]);

  const highlights = useMemo<FoliateHighlightItem[]>(() => {
    return notes.flatMap((note) => {
      const cfi = typeof note.locator?.cfi === 'string' ? note.locator.cfi.trim() : '';
      if (!cfi) {
        return [];
      }
      return [
        {
          id: note.id,
          cfi,
          color:
            note.kind === 'note'
              ? 'rgba(47, 111, 94, 0.28)'
              : 'rgba(246, 201, 78, 0.42)',
          note: note.body,
        },
      ];
    });
  }, [notes]);

  const openDrawer = useCallback((tab: ReaderDrawerTab) => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  }, []);

  const palette = getThemePalette(preferences.theme);

  if (!canUseFoliate && !canUsePlainText) {
    return (
      <Card className="stack compact-gap p-6">
        <h2 className="card-title">Материал пока недоступен</h2>
        <p className="muted">
          {descriptor.status_message ??
            'Формат этой книги пока не поддерживается во встроенной читалке.'}
        </p>
      </Card>
    );
  }

  const shellClassName = isZenMode
    ? 'fixed inset-0 z-50 flex h-dvh w-screen flex-col overflow-hidden'
    : 'relative flex h-[calc(100dvh-9.5rem)] min-h-[540px] w-full flex-col overflow-hidden rounded-xl border border-[var(--border)] shadow-sm';

  const showChrome = !isZenMode || zenChromeVisible;

  return (
    <section
      aria-label="Читалка"
      data-reader-theme={preferences.theme}
      data-reader-flow={flowMode}
      className={shellClassName}
      style={{ background: palette.background, color: palette.foreground }}
    >
      {/* Top Bar */}
      {showChrome ? (
        <header
          className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2 sm:px-4"
          style={{
            borderColor:
              preferences.theme === 'dark'
                ? 'rgba(232, 228, 220, 0.14)'
                : 'rgba(35, 31, 32, 0.1)',
          }}
        >
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold sm:text-base">{descriptor.title}</h1>
            {currentLocation.tocLabel ? (
              <p className="m-0 truncate text-xs" style={{ color: palette.muted }}>
                {currentLocation.tocLabel}
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <span
              className="shrink-0 pr-1 text-xs font-medium tabular-nums"
              style={{ color: palette.muted }}
            >
              {currentLocation.progressPercent}%
              {currentLocation.locationCurrent && currentLocation.locationTotal
                ? ` · ${currentLocation.locationCurrent}/${currentLocation.locationTotal}`
                : ''}
            </span>
            {ttsConfig?.enabled ? (
              <Button
                type="button"
                variant={ttsPlayerOpen ? 'secondary' : 'ghost'}
                size="sm"
                aria-label={ttsPlayerOpen ? 'Скрыть плеер озвучки' : 'Слушать'}
                title="Слушать книгу"
                onClick={() => {
                  if (ttsPlayerOpen) {
                    setTtsPlayerOpen(false);
                    setActiveTtsParagraphIdx(null);
                  } else {
                    handleOpenTtsPlayer();
                  }
                }}
                className="gap-1.5"
              >
                <Headphones className="h-4 w-4" />
                <span className="hidden sm:inline">Слушать</span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Оглавление"
              title="Оглавление"
              onClick={() => openDrawer('toc')}
            >
              <List className="h-4 w-4" />
            </Button>
            {canUseFoliate ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Поиск по книге"
                title="Поиск (Ctrl+F)"
                onClick={() => openDrawer('search')}
              >
                <Search className="h-4 w-4" />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Сохранить закладку"
              title="Сохранить закладку"
              onClick={handleToggleBookmark}
            >
              <Bookmark className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Настройки чтения"
              title="Настройки чтения"
              onClick={() => openDrawer('settings')}
            >
              <Settings2 className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={isZenMode ? 'Выйти из дзен-режима' : 'Дзен-режим'}
              title={isZenMode ? 'Выйти из дзен-режима (Esc)' : 'Дзен-режим'}
              onClick={() => {
                setIsZenMode((prev) => !prev);
                setZenChromeVisible(true);
              }}
            >
              {isZenMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
          </div>
        </header>
      ) : null}

      {/* Main Reading Viewport (fixed bounds, never shifts!) */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="relative min-w-0 flex-1 overflow-hidden">
          {engineError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm font-medium">{engineError}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setEngineError(null);
                router.refresh();
              }}
            >
              Попробовать снова
            </Button>
          </div>
        ) : !hydrated ? (
          <div className="flex h-full items-center justify-center">
            <span className="text-sm" style={{ color: palette.muted }}>
              Подготавливаем книгу…
            </span>
          </div>
        ) : canUseFoliate && descriptor.source_file_id ? (
          <FoliateReaderCanvas
            ref={foliateRef}
            sourceFileId={descriptor.source_file_id}
            sourceFormat={descriptor.source_format}
            preferences={preferences}
            flowMode={flowMode}
            isZenMode={isZenMode}
            initialTarget={initialTarget}
            highlights={highlights}
            onReady={handleFoliateReady}
            onRelocate={handleRelocate}
            onSelectionChange={(sel: FoliateSelectionEvent | null) => {
              setActiveSelection(sel);
              if (!sel) {
                setIsNoteEditorOpen(false);
              }
            }}
            onHighlightClick={() => openDrawer('notes')}
            onFootnoteOpen={(text) => setFootnoteText(text)}
            onCenterTap={() => {
              if (isZenMode) {
                setZenChromeVisible((prev) => !prev);
              }
            }}
            onOpenSearchShortcut={() => openDrawer('search')}
            onEscapeShortcut={() => {
              if (footnoteText) {
                setFootnoteText(null);
              } else if (activeSelection) {
                setActiveSelection(null);
                foliateRef.current?.deselect();
              } else if (isZenMode) {
                setIsZenMode(false);
              }
            }}
            onError={(message) => setEngineError(message)}
          />
        ) : (
          <PlainTextReaderCanvas
            text={descriptor.content?.text ?? ''}
            language={descriptor.content?.language}
            preferences={preferences}
            initialFraction={
              initialTarget && typeof initialTarget === 'object' ? initialTarget.fraction : null
            }
            activeTtsParagraphIdx={activeTtsParagraphIdx}
            ttsEnabled={Boolean(ttsConfig?.enabled)}
            onListenFromParagraph={(paragraphIdx, excerpt) => {
              handleOpenTtsPlayer({
                paragraphIdx,
                excerpt,
                fraction: currentLocation.fraction,
                autoPlay: true,
              });
            }}
            onProgressChange={handlePlainTextProgress}
            onSelectionChange={(sel) => {
              setActiveSelection(
                sel
                  ? {
                      text: sel.text,
                      label: sel.label,
                      cfi: null,
                      placeLabel: 'Полный текст',
                    }
                  : null,
              );
            }}
          />
        )}

        {/* Toast feedback (overlay, zero layout shift) */}
        {actionFeedback ? (
          <div className="pointer-events-none absolute top-3 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[var(--foreground)] px-3.5 py-1.5 text-xs font-medium text-[var(--background)] shadow-md">
            {actionFeedback}
          </div>
        ) : null}

        {/* Footnote Popup (overlay, zero layout shift) */}
        {footnoteText ? (
          <div
            role="dialog"
            aria-label="Сноска"
            className="absolute inset-x-3 bottom-3 z-30 mx-auto max-w-xl rounded-xl border border-[var(--border)] bg-[var(--surface-strong)] p-4 text-[var(--foreground)] shadow-lg"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--muted)]">Сноска</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Закрыть сноску"
                onClick={() => setFootnoteText(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <p className="m-0 max-h-40 overflow-y-auto text-sm leading-relaxed">{footnoteText}</p>
          </div>
        ) : null}

        {/* Selection Action Bar (overlay, zero layout shift) */}
        {activeSelection ? (
          <div
            role="dialog"
            aria-label="Действия для выделения"
            className="absolute inset-x-3 bottom-3 z-30 mx-auto max-w-2xl rounded-xl border border-[var(--border)] bg-[var(--surface-strong)] p-3 text-[var(--foreground)] shadow-lg"
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <p className="m-0 line-clamp-2 text-xs italic text-[var(--muted)]">
                «{activeSelection.label}»
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Закрыть выделение"
                onClick={() => {
                  setActiveSelection(null);
                  setIsNoteEditorOpen(false);
                  foliateRef.current?.deselect();
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>

            {isNoteEditorOpen ? (
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSaveNote();
                }}
              >
                <Input
                  value={noteDraft}
                  onChange={(event) => setNoteDraft(event.target.value)}
                  placeholder="Текст заметки…"
                  aria-label="Текст заметки"
                  autoFocus
                />
                <Button type="submit" size="sm" disabled={isSavingAction || !noteDraft.trim()}>
                  Сохранить
                </Button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isSavingAction}
                  onClick={() => void handleSaveHighlight()}
                  className="gap-1.5"
                >
                  <Highlighter className="h-3.5 w-3.5" />
                  Выделить
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isSavingAction}
                  onClick={() => setIsNoteEditorOpen(true)}
                  className="gap-1.5"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  Заметка
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleCopySelection()}
                  className="gap-1.5"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Копировать
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={handleExplainInLyceum}
                  className="gap-1.5"
                >
                  <MessageSquareText className="h-3.5 w-3.5" />
                  Помощь в Ликее
                </Button>
                {ttsConfig?.enabled ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const selectionExcerpt = activeSelection.text.slice(0, 300);
                      const selectionTocLabel =
                        activeSelection.placeLabel ?? currentLocation.tocLabel;
                      setActiveSelection(null);
                      foliateRef.current?.deselect();
                      handleOpenTtsPlayer({
                        excerpt: selectionExcerpt,
                        tocLabel: selectionTocLabel,
                        fraction: currentLocation.fraction,
                        autoPlay: true,
                      });
                    }}
                    className="gap-1.5"
                  >
                    <Headphones className="h-3.5 w-3.5" />
                    Слушать с этого места
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
        </div>

        {canUseFoliate && showChrome && hydrated && !engineError ? (
          <nav
            aria-label="Листание страниц"
            className="flex w-11 shrink-0 flex-col items-center justify-center gap-2 border-l px-1 sm:w-12"
            style={{
              borderColor:
                preferences.theme === 'dark'
                  ? 'rgba(232, 228, 220, 0.14)'
                  : 'rgba(35, 31, 32, 0.1)',
            }}
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Предыдущая страница"
              title="Предыдущая страница (← / PageUp)"
              onClick={() => void foliateRef.current?.prev()}
              className="h-10 w-9 p-0"
            >
              <ChevronUp className="h-5 w-5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Следующая страница"
              title="Следующая страница (→ / PageDown)"
              onClick={() => void foliateRef.current?.next()}
              className="h-10 w-9 p-0"
            >
              <ChevronDown className="h-5 w-5" />
            </Button>
          </nav>
        ) : null}
      </div>

      <ReaderPanelsDrawer
        open={drawerOpen}
        activeTab={drawerTab}
        onOpenChange={setDrawerOpen}
        onTabChange={setDrawerTab}
        title={descriptor.title}
        toc={toc}
        activeTocHref={activeTocHref}
        onSelectTocHref={(href) => {
          void foliateRef.current?.goTo(href);
        }}
        searchQuery={searchQuery}
        searchGroups={searchGroups}
        isSearching={isSearching}
        canSearch={canUseFoliate}
        onSearchQueryChange={setSearchQuery}
        onSubmitSearch={() => void handleSubmitSearch()}
        onClearSearch={handleClearSearch}
        onSelectSearchCfi={(cfi) => {
          void foliateRef.current?.goTo(cfi);
        }}
        savedPlaces={savedPlaces}
        notes={notes}
        onJumpToCfi={(cfi) => {
          void foliateRef.current?.goTo(cfi);
        }}
        onRemoveSavedPlace={handleRemoveSavedPlace}
        onDeleteNote={(noteId) => void handleDeleteNote(noteId)}
        preferences={preferences}
        flowMode={flowMode}
        canChangeFlow={canUseFoliate}
        onFlowModeChange={handleFlowModeChange}
        onPreferencesChange={handlePreferencesChange}
        lyceumBookHref={lyceumBookHref}
        personalCopy={descriptor.personal_copy}
        isDeletingPersonalCopy={isDeletingPersonalCopy}
        onDeletePersonalCopy={() => void handleDeletePersonalCopy()}
        hasTtsCache={hasTtsCache}
        isDeletingTtsCache={isDeletingTtsCache}
        onDeleteTtsCache={() => void handleDeleteTtsCache()}
      />

      {ttsPlayerOpen && ttsConfig?.enabled ? (
        <TtsMiniPlayer
          contentItemId={descriptor.content_item_id}
          bookTitle={descriptor.title}
          ttsConfig={ttsConfig}
          initialReaderPosition={ttsInitialPosition}
          jumpRequest={ttsJumpRequest}
          onActiveParagraphChange={setActiveTtsParagraphIdx}
          onCacheChange={setHasTtsCache}
          onQuotaUpdate={(used, limit) => {
            setTtsConfig((prev) =>
              prev ? { ...prev, monthly_chars_used: used, monthly_char_limit: limit } : prev,
            );
          }}
          onClose={() => {
            setTtsPlayerOpen(false);
            setActiveTtsParagraphIdx(null);
          }}
        />
      ) : null}
    </section>
  );
}
