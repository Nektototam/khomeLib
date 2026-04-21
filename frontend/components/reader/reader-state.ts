'use client';

import { useEffect, useRef, useState } from 'react';

import { AuthRequiredError, ApiError, redirectToLogin } from '@/lib/api/client';
import { getReaderState, saveReaderState } from '@/lib/api/personalization';
import type { ReaderState } from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
  ReaderResumeTarget,
  ReaderSavedPlace,
} from '@/lib/types/reader';

import type { ReaderSelectionSnapshot } from './reader-selection';

export function formatDateTime(value: string | null): string {
  if (!value) {
    return 'ещё нет активности';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function getChapterHint(descriptor: ReaderDescriptor, chapterId: string): string | null {
  const chapterIndex = descriptor.chapters.findIndex((chapter) => chapter.id === chapterId);
  if (chapterIndex < 0) {
    return null;
  }

  const chapter = descriptor.chapters[chapterIndex];
  return chapter.depth > 1 ? `Подраздел · уровень ${chapter.depth}` : `Раздел ${chapterIndex + 1}`;
}

export function getDefaultCurrentPlace(descriptor: ReaderDescriptor): ReaderCurrentPlace | null {
  if (descriptor.chapters.length > 0) {
    const chapter = descriptor.chapters[0];
    return {
      label: chapter.title,
      hint: getChapterHint(descriptor, chapter.id),
      anchorId: chapter.id,
    };
  }

  if (descriptor.content) {
    return {
      label: 'Полный текст',
      hint: `${descriptor.content.char_count.toLocaleString('ru-RU')} знаков`,
      anchorId: null,
    };
  }

  return null;
}

function getDefaultLocator(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
): Record<string, unknown> {
  if (currentPlace?.anchorId) {
    return {
      anchor_id: currentPlace.anchorId,
      navigation_mode: 'chapters',
      navigation_label: currentPlace.label,
      navigation_hint: currentPlace.hint,
      reader_type: descriptor.reader_type,
    };
  }

  return {
    navigation_mode:
      descriptor.content?.mime_type === 'text/html' ? 'html-document' : 'full-document',
    navigation_label: currentPlace?.label ?? null,
    navigation_hint: currentPlace?.hint ?? null,
    reader_type: descriptor.reader_type,
  };
}

export function getStateCurrentPlace(state: ReaderState | null): ReaderCurrentPlace | null {
  if (!state) {
    return null;
  }

  const anchorId =
    typeof state.current_locator.anchor_id === 'string'
      ? state.current_locator.anchor_id.trim() || null
      : null;
  const label = state.current_place_label?.trim() || null;
  const hint = state.current_place_hint?.trim() || null;

  if (!label && !hint && !anchorId) {
    return null;
  }

  return {
    label: label ?? 'Последнее место',
    hint,
    anchorId,
  };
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function buildLocationSignature(currentPlace: ReaderCurrentPlace | null): string | null {
  if (!currentPlace) {
    return null;
  }

  return [currentPlace.anchorId ?? '', currentPlace.label, currentPlace.hint ?? ''].join('::');
}

export function buildSavedPlaceId(currentPlace: ReaderCurrentPlace): string {
  return currentPlace.anchorId ? `anchor:${currentPlace.anchorId}` : `label:${currentPlace.label}`;
}

function buildSelectionSavedPlaceId(
  currentPlace: ReaderCurrentPlace,
  selection: Pick<ReaderSelectionSnapshot, 'fullText' | 'fragment'>,
): string {
  const baseId = buildSavedPlaceId(currentPlace);
  const selectionKey = encodeURIComponent(
    selection.fullText.trim() || selection.fragment.trim() || currentPlace.label,
  ).slice(0, 160);
  return `selection:${baseId}:${selectionKey}`;
}

export function buildSavedPlaceFromSelection(
  currentPlace: ReaderCurrentPlace,
  selection: Pick<ReaderSelectionSnapshot, 'label' | 'fragment' | 'fullText'> | null,
): ReaderSavedPlace {
  if (!selection) {
    return {
      id: buildSavedPlaceId(currentPlace),
      label: currentPlace.label,
      hint: currentPlace.hint,
      anchorId: currentPlace.anchorId,
      chunkOffset: null,
      chunkLimit: null,
      createdAt: new Date().toISOString(),
    };
  }

  const hintParts = [currentPlace.label, currentPlace.hint].filter(
    (part, index, parts): part is string => Boolean(part) && parts.indexOf(part) === index,
  );

  return {
    id: buildSelectionSavedPlaceId(currentPlace, selection),
    label: selection.label,
    hint: hintParts.length > 0 ? hintParts.join(' · ') : null,
    anchorId: currentPlace.anchorId,
    chunkOffset: null,
    chunkLimit: null,
    createdAt: new Date().toISOString(),
  };
}

export function sanitizeSavedPlaces(places: ReaderSavedPlace[]): ReaderSavedPlace[] {
  const uniquePlaces = new Map<string, ReaderSavedPlace>();

  function buildSemanticPlaceKey(place: ReaderSavedPlace): string {
    return [
      place.anchorId ?? '',
      place.label.trim().toLocaleLowerCase(),
      place.hint?.trim().toLocaleLowerCase() ?? '',
      place.chunkOffset ?? '',
      place.chunkLimit ?? '',
    ].join('::');
  }

  for (const place of places) {
    if (!place.id.trim()) {
      continue;
    }

    uniquePlaces.set(buildSemanticPlaceKey(place), place);
  }

  return Array.from(uniquePlaces.values())
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, 100);
}

function parseSavedPlaces(viewPreferences: Record<string, unknown>): ReaderSavedPlace[] {
  const rawPlaces = viewPreferences.saved_places;
  if (!Array.isArray(rawPlaces)) {
    return [];
  }

  const parsedPlaces = rawPlaces.flatMap((rawPlace) => {
    if (!isRecord(rawPlace)) {
      return [];
    }

    const id = typeof rawPlace.id === 'string' ? rawPlace.id.trim() : '';
    const label = typeof rawPlace.label === 'string' ? rawPlace.label.trim() : '';
    const createdAt =
      typeof rawPlace.created_at === 'string' ? rawPlace.created_at : new Date(0).toISOString();
    const hint =
      typeof rawPlace.hint === 'string' && rawPlace.hint.trim() ? rawPlace.hint.trim() : null;
    const anchorId =
      typeof rawPlace.anchor_id === 'string' && rawPlace.anchor_id.trim()
        ? rawPlace.anchor_id.trim()
        : null;
    const rawChunkOffset = rawPlace.chunk_offset;
    const rawChunkLimit = rawPlace.chunk_limit;
    const chunkOffset =
      rawChunkOffset === null || rawChunkOffset === undefined || rawChunkOffset === ''
        ? null
        : Number(rawChunkOffset);
    const chunkLimit =
      rawChunkLimit === null || rawChunkLimit === undefined || rawChunkLimit === ''
        ? null
        : Number(rawChunkLimit);

    if (!id || !label) {
      return [];
    }

    return [
      {
        id,
        label,
        hint,
        anchorId,
        chunkOffset:
          typeof chunkOffset === 'number' && Number.isFinite(chunkOffset) ? chunkOffset : null,
        chunkLimit:
          typeof chunkLimit === 'number' && Number.isFinite(chunkLimit) && chunkLimit > 0
            ? chunkLimit
            : null,
        createdAt,
      } satisfies ReaderSavedPlace,
    ];
  });

  return sanitizeSavedPlaces(parsedPlaces);
}

function hasOwnViewPreference(viewPreferences: Record<string, unknown>, key: string): boolean {
  return Object.hasOwn(viewPreferences, key);
}

export function serializeSavedPlaces(places: ReaderSavedPlace[]): Array<Record<string, unknown>> {
  return places.map((place) => ({
    id: place.id,
    label: place.label,
    hint: place.hint,
    anchor_id: place.anchorId,
    chunk_offset: place.chunkOffset,
    chunk_limit: place.chunkLimit,
    created_at: place.createdAt,
  }));
}

function ensureSavedPlacesViewPreferences(
  viewPreferences: Record<string, unknown>,
  fallbackSavedPlaces: ReaderSavedPlace[],
): Record<string, unknown> {
  if (fallbackSavedPlaces.length === 0 || hasOwnViewPreference(viewPreferences, 'saved_places')) {
    return viewPreferences;
  }

  return {
    ...viewPreferences,
    saved_places: serializeSavedPlaces(fallbackSavedPlaces),
  };
}

export function mergeSavedPlaces(
  viewPreferences: Record<string, unknown>,
  fallbackSavedPlaces: ReaderSavedPlace[],
): ReaderSavedPlace[] {
  const remoteSavedPlaces = parseSavedPlaces(viewPreferences);

  if (fallbackSavedPlaces.length === 0) {
    return remoteSavedPlaces;
  }

  if (remoteSavedPlaces.length === 0) {
    return fallbackSavedPlaces;
  }

  return sanitizeSavedPlaces([...remoteSavedPlaces, ...fallbackSavedPlaces]);
}

export function buildSavedPlaceHref(basePath: string, place: ReaderSavedPlace): string {
  if (place.anchorId) {
    return `#${place.anchorId}`;
  }

  return basePath;
}

export function computeProgressPercent(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
): number {
  if (!currentPlace?.anchorId || descriptor.chapters.length === 0) {
    return 0;
  }

  const chapterIndex = descriptor.chapters.findIndex(
    (chapter) => chapter.id === currentPlace.anchorId,
  );
  if (chapterIndex <= 0) {
    return 0;
  }

  return Math.min(99, Math.round((chapterIndex / descriptor.chapters.length) * 100));
}

export function buildReaderStatePayload(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
  savedPlaces: ReaderSavedPlace[],
  existingViewPreferences: Record<string, unknown>,
  catalogReturnHref: string | null,
): {
  current_locator: Record<string, unknown>;
  progress_percent: number;
  view_preferences: Record<string, unknown>;
} {
  return {
    current_locator: getDefaultLocator(descriptor, currentPlace),
    progress_percent: computeProgressPercent(descriptor, currentPlace),
    view_preferences: {
      ...existingViewPreferences,
      reader_type: descriptor.reader_type,
      source_format: descriptor.source_format,
      ...(catalogReturnHref ? { catalog_return_href: catalogReturnHref } : {}),
      saved_places: serializeSavedPlaces(savedPlaces),
    },
  };
}

export function buildResumeTarget(
  basePath: string,
  descriptor: ReaderDescriptor,
  state: ReaderState | null,
): ReaderResumeTarget | null {
  const currentPlace = getStateCurrentPlace(state);
  if (!currentPlace || !state?.has_meaningful_progress) {
    return null;
  }

  if (!currentPlace.anchorId) {
    return {
      ...currentPlace,
      href: basePath,
    };
  }

  const hasKnownAnchor = descriptor.chapters.some(
    (chapter) => chapter.id === currentPlace.anchorId,
  );

  return {
    ...currentPlace,
    href: hasKnownAnchor ? `#${currentPlace.anchorId}` : basePath,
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

export function useTrackHtmlActiveSection(
  descriptor: ReaderDescriptor,
  setActiveSection: React.Dispatch<React.SetStateAction<ReaderCurrentPlace | null>>,
) {
  useEffect(() => {
    if (descriptor.content?.mime_type !== 'text/html' || !descriptor.content?.html) {
      return;
    }

    if (globalThis.window === undefined || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const sectionElements = Array.from(
      document.querySelectorAll<HTMLElement>('.reader-document-html [id]'),
    ).filter((element) => element.id.trim().length > 0);

    if (sectionElements.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries.filter((entry) => entry.isIntersecting);
        if (visibleEntries.length === 0) {
          return;
        }

        const sortedEntries = [...visibleEntries].sort(
          (left, right) => left.boundingClientRect.top - right.boundingClientRect.top,
        );
        const closestEntry = sortedEntries[0];
        const element = closestEntry.target as HTMLElement;
        const chapter = descriptor.chapters.find((item) => item.id === element.id);

        setActiveSection({
          label: chapter?.title ?? 'Последнее место',
          hint: chapter ? getChapterHint(descriptor, chapter.id) : null,
          anchorId: element.id,
        });
      },
      {
        rootMargin: '-18% 0px -60% 0px',
        threshold: [0, 0.15, 0.35, 0.65],
      },
    );

    sectionElements.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
    };
  }, [descriptor, setActiveSection]);
}

export function useResumeAnchorScroll(
  contentMimeType: string | undefined,
  readerStateHydrated: boolean,
  anchorId: string | null | undefined,
  scrollKey = 'default',
) {
  const lastScrollKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!readerStateHydrated || contentMimeType !== 'text/html') {
      return;
    }

    if (globalThis.window === undefined || !anchorId) {
      return;
    }

    const nextScrollKey = `${scrollKey}:${anchorId}`;
    if (lastScrollKeyRef.current === nextScrollKey) {
      return;
    }

    const target = document.getElementById(anchorId);
    if (!target || typeof target.scrollIntoView !== 'function') {
      return;
    }

    target.scrollIntoView({ block: 'start', behavior: 'auto' });
    lastScrollKeyRef.current = nextScrollKey;
  }, [anchorId, contentMimeType, readerStateHydrated, scrollKey]);
}

export function usePersistReaderProgress({
  catalogReturnHref,
  contentItemId,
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
}: {
  catalogReturnHref: string | null;
  contentItemId: string;
  currentLocationSignature: string | null;
  currentPlace: ReaderCurrentPlace | null;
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

  useEffect(() => {
    savedPlacesRef.current = savedPlaces;
  }, [savedPlaces]);

  useEffect(() => {
    lastPersistedLocationRef.current = buildLocationSignature(
      getStateCurrentPlace(persistedReaderState),
    );
  }, [persistedReaderState]);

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
    );

    void saveReaderState(contentItemId, payload)
      .then((state) => {
        const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, savedPlacesRef.current);
        const normalizedViewPreferences = ensureSavedPlacesViewPreferences(
          state.view_preferences,
          mergedSavedPlaces,
        );
        lastPersistedLocationRef.current = currentLocationSignature;
        setPersistedReaderState({
          ...state,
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
  ]);
}
