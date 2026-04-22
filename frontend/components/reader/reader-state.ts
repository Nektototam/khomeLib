'use client';

import { useEffect, useRef, useState } from 'react';

import { AuthRequiredError, ApiError, redirectToLogin } from '@/lib/api/client';
import { getReaderState, saveReaderState } from '@/lib/api/personalization';
import type { ReaderLocator, ReaderState } from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
  ReaderResumeTarget,
  ReaderSavedPlace,
} from '@/lib/types/reader';

import type { ReaderSelectionSnapshot } from './reader-selection';

export const STANDARD_READER_PAGE_CHAR_LIMIT = 1800;

const READER_PARAGRAPH_SELECTOR = 'p, li, h2, h3, h4, h5, h6, pre, .fb2-line';

export type ReaderPositionMetrics = {
  paragraphIndex: number | null;
  charOffset: number;
  chunkOffset: number;
  chunkLimit: number;
  pageNumber: number;
  totalPages: number;
  progressPercent: number;
};

export type ReaderParagraphElement = {
  element: HTMLElement;
  paragraphIndex: number;
  charOffset: number;
  textLength: number;
};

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
  preciseLocator: ReaderLocator | null = null,
): Record<string, unknown> {
  if (currentPlace?.anchorId) {
    const baseLocator = {
      anchor_id: currentPlace.anchorId,
      navigation_mode: 'chapters',
      navigation_label: currentPlace.label,
      navigation_hint: currentPlace.hint,
      reader_type: descriptor.reader_type,
    };

    return preciseLocator ? { ...baseLocator, ...preciseLocator } : baseLocator;
  }

  const baseLocator = {
    navigation_mode:
      descriptor.content?.mime_type === 'text/html' ? 'html-document' : 'full-document',
    navigation_label: currentPlace?.label ?? null,
    navigation_hint: currentPlace?.hint ?? null,
    reader_type: descriptor.reader_type,
  };

  return preciseLocator ? { ...baseLocator, ...preciseLocator } : baseLocator;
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

function coerceFiniteInteger(value: unknown): number | null {
  if (typeof value === 'boolean') {
    return null;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }

  return Math.trunc(numeric);
}

function getDescriptorCharCount(descriptor: ReaderDescriptor): number {
  return Math.max(0, descriptor.content?.char_count ?? descriptor.content?.text.length ?? 0);
}

function getReaderPositionMetricsForCharCount(
  totalChars: number,
  locator: Record<string, unknown> | null | undefined,
  fallbackProgressPercent: number | null = null,
): ReaderPositionMetrics {
  const chunkLimit = Math.max(
    1,
    coerceFiniteInteger(locator?.chunk_limit) ?? STANDARD_READER_PAGE_CHAR_LIMIT,
  );
  const totalPages = Math.max(1, Math.ceil(Math.max(totalChars, 1) / chunkLimit));
  const paragraphIndex = coerceFiniteInteger(locator?.paragraph_index);
  const rawChunkOffset = Math.max(0, coerceFiniteInteger(locator?.chunk_offset) ?? 0);
  const fallbackCharOffset =
    fallbackProgressPercent !== null && totalChars > 0
      ? Math.round((Math.min(100, Math.max(0, fallbackProgressPercent)) / 100) * totalChars)
      : 0;
  const rawCharOffset = Math.max(
    0,
    coerceFiniteInteger(locator?.char_offset) ?? (rawChunkOffset || fallbackCharOffset),
  );
  const charOffset = Math.min(totalChars, rawCharOffset);
  const chunkOffset = Math.min(
    totalChars,
    Math.max(0, rawChunkOffset || buildChunkOffset(charOffset, chunkLimit)),
  );
  const pageNumber = Math.min(totalPages, Math.floor(chunkOffset / chunkLimit) + 1);
  const progressPercent =
    totalChars > 0
      ? clampProgressPercent((charOffset / totalChars) * 100)
      : clampProgressPercent(fallbackProgressPercent ?? 0);

  return {
    paragraphIndex: paragraphIndex !== null && paragraphIndex >= 0 ? paragraphIndex : null,
    charOffset,
    chunkOffset,
    chunkLimit,
    pageNumber,
    totalPages,
    progressPercent,
  };
}

function clampProgressPercent(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function buildChunkOffset(charOffset: number, chunkLimit: number): number {
  if (chunkLimit <= 0) {
    return 0;
  }

  return Math.max(0, Math.floor(charOffset / chunkLimit) * chunkLimit);
}

export function formatReaderPageLabel(pageNumber: number, totalPages: number): string {
  return `Страница ${pageNumber} из ${totalPages}`;
}

export function buildReaderProgressLabel(metrics: ReaderPositionMetrics): string {
  return `${formatReaderPageLabel(metrics.pageNumber, metrics.totalPages)} · ${metrics.progressPercent}%`;
}

export function buildReaderPositionMetrics(
  descriptor: ReaderDescriptor,
  locator: Record<string, unknown> | null | undefined,
  fallbackProgressPercent: number | null = null,
): ReaderPositionMetrics {
  const totalChars = getDescriptorCharCount(descriptor);
  return getReaderPositionMetricsForCharCount(totalChars, locator, fallbackProgressPercent);
}

function getReaderDescendantById(root: ParentNode, id: string): HTMLElement | null {
  const ownerDocument = root instanceof Document ? root : root.ownerDocument;
  const element = ownerDocument?.getElementById(id);
  if (!(element instanceof HTMLElement)) {
    return null;
  }

  if (root instanceof Document) {
    return element;
  }

  return root === element || ('contains' in root && root.contains(element)) ? element : null;
}

function isElementAtOrAfterAnchor(element: HTMLElement, anchorElement: HTMLElement): boolean {
  if (anchorElement === element || anchorElement.contains(element)) {
    return true;
  }

  return Boolean(anchorElement.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
}

export function buildChapterReaderPositionMetrics(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
  readingPosition: ReaderPositionMetrics,
  root: ParentNode | null,
  paragraphs: ReaderParagraphElement[],
): ReaderPositionMetrics | null {
  if (!root || !currentPlace?.anchorId || descriptor.chapters.length === 0 || paragraphs.length === 0) {
    return null;
  }

  const currentChapterIndex = descriptor.chapters.findIndex(
    (chapter) => chapter.id === currentPlace.anchorId,
  );
  if (currentChapterIndex < 0) {
    return null;
  }

  const currentAnchorElement = getReaderDescendantById(root, currentPlace.anchorId);
  if (!currentAnchorElement) {
    return null;
  }

  const chapterStartParagraphIndex = paragraphs.findIndex(({ element }) =>
    isElementAtOrAfterAnchor(element, currentAnchorElement),
  );
  if (chapterStartParagraphIndex < 0) {
    return null;
  }

  let chapterEndParagraphIndex = paragraphs.length;
  for (let index = currentChapterIndex + 1; index < descriptor.chapters.length; index += 1) {
    const nextAnchorId = descriptor.chapters[index]?.id;
    if (!nextAnchorId) {
      continue;
    }

    const nextAnchorElement = getReaderDescendantById(root, nextAnchorId);
    if (!nextAnchorElement) {
      continue;
    }

    const nextChapterParagraphIndex = paragraphs.findIndex(({ element }) =>
      isElementAtOrAfterAnchor(element, nextAnchorElement),
    );
    if (nextChapterParagraphIndex >= 0) {
      chapterEndParagraphIndex = nextChapterParagraphIndex;
      break;
    }
  }

  if (chapterEndParagraphIndex <= chapterStartParagraphIndex) {
    return null;
  }

  const chapterStartParagraph = paragraphs[chapterStartParagraphIndex];
  const lastParagraph = paragraphs.at(-1);
  if (!chapterStartParagraph || !lastParagraph) {
    return null;
  }

  const chapterStartCharOffset = chapterStartParagraph.charOffset;
  const chapterEndCharOffset =
    chapterEndParagraphIndex < paragraphs.length
      ? (paragraphs[chapterEndParagraphIndex]?.charOffset ?? lastParagraph.charOffset + lastParagraph.textLength)
      : lastParagraph.charOffset + lastParagraph.textLength;
  const chapterCharCount = Math.max(1, chapterEndCharOffset - chapterStartCharOffset);
  const scopedCharOffset = Math.max(0, Math.min(chapterCharCount, readingPosition.charOffset - chapterStartCharOffset));
  const scopedParagraphIndex =
    readingPosition.paragraphIndex !== null
      ? Math.max(0, readingPosition.paragraphIndex - chapterStartParagraph.paragraphIndex)
      : null;

  return getReaderPositionMetricsForCharCount(
    chapterCharCount,
    {
      paragraph_index: scopedParagraphIndex,
      char_offset: scopedCharOffset,
      chunk_offset: buildChunkOffset(scopedCharOffset, readingPosition.chunkLimit),
      chunk_limit: readingPosition.chunkLimit,
    },
    0,
  );
}

export function buildPreciseReaderLocator(metrics: ReaderPositionMetrics): ReaderLocator {
  return {
    paragraph_index: metrics.paragraphIndex,
    char_offset: metrics.charOffset,
    chunk_offset: metrics.chunkOffset,
    chunk_limit: metrics.chunkLimit,
  };
}

export function mergePreciseReaderLocator(
  persistedLocator: Record<string, unknown>,
  preciseLocator: ReaderLocator | null,
): ReaderLocator {
  if (!preciseLocator) {
    return persistedLocator;
  }

  const mergedLocator: ReaderLocator = { ...persistedLocator };
  for (const key of ['paragraph_index', 'char_offset', 'chunk_offset', 'chunk_limit'] as const) {
    const currentValue = persistedLocator[key];
    if (currentValue !== null && currentValue !== undefined && currentValue !== '') {
      continue;
    }

    const preciseValue = preciseLocator[key];
    if (preciseValue === null || preciseValue === undefined) {
      continue;
    }

    mergedLocator[key] = preciseValue;
  }

  return mergedLocator;
}

function getNormalizedTextLength(value: string | null | undefined): number {
  return value?.replaceAll(/\s+/g, ' ').trim().length ?? 0;
}

export function annotateReaderParagraphElements(root: HTMLElement | null): ReaderParagraphElement[] {
  if (!root) {
    return [];
  }

  let cumulativeCharOffset = 0;
  return Array.from(root.querySelectorAll<HTMLElement>(READER_PARAGRAPH_SELECTOR))
    .filter((element) => getNormalizedTextLength(element.textContent) > 0)
    .map((element, index) => {
      const textLength = getNormalizedTextLength(element.textContent);
      element.dataset.readerParagraphIndex = String(index);
      element.dataset.readerCharOffset = String(cumulativeCharOffset);

      const paragraph = {
        element,
        paragraphIndex: index,
        charOffset: cumulativeCharOffset,
        textLength,
      } satisfies ReaderParagraphElement;

      cumulativeCharOffset += textLength;
      return paragraph;
    });
}

export function findVisibleReaderParagraph(
  container: HTMLElement,
  paragraphs: ReaderParagraphElement[],
): ReaderParagraphElement | null {
  if (paragraphs.length === 0) {
    return null;
  }

  const containerTop = container.getBoundingClientRect().top;
  const visibleParagraph = paragraphs.find(({ element }) => {
    const rect = element.getBoundingClientRect();
    return rect.bottom > containerTop + 12;
  });

  return visibleParagraph ?? paragraphs.at(-1) ?? null;
}

export function findReaderParagraphByIndex(
  root: ParentNode,
  paragraphIndex: number | null,
): HTMLElement | null {
  if (paragraphIndex === null || paragraphIndex < 0) {
    return null;
  }

  return (
    root.querySelector<HTMLElement>(`[data-reader-paragraph-index="${paragraphIndex}"]`) ??
    root.querySelector<HTMLElement>(`#paragraph-${paragraphIndex}`)
  );
}

export function findReaderParagraphByCharOffset(
  paragraphs: ReaderParagraphElement[],
  charOffset: number,
): ReaderParagraphElement | null {
  if (paragraphs.length === 0) {
    return null;
  }

  const normalizedOffset = Math.max(0, charOffset);
  let candidate = paragraphs[0] ?? null;

  for (const paragraph of paragraphs) {
    if (paragraph.charOffset > normalizedOffset) {
      break;
    }

    candidate = paragraph;
  }

  return candidate;
}

export function buildAdjacentReaderPositionMetrics(
  descriptor: ReaderDescriptor,
  currentMetrics: ReaderPositionMetrics,
  direction: -1 | 1,
  targetParagraph: ReaderParagraphElement | null,
): ReaderPositionMetrics | null {
  const maxChunkOffset = Math.max(0, (currentMetrics.totalPages - 1) * currentMetrics.chunkLimit);
  const nextChunkOffset = Math.max(
    0,
    Math.min(maxChunkOffset, currentMetrics.chunkOffset + direction * currentMetrics.chunkLimit),
  );

  if (nextChunkOffset === currentMetrics.chunkOffset) {
    return null;
  }

  return buildReaderPositionMetrics(
    descriptor,
    {
      paragraph_index: targetParagraph?.paragraphIndex ?? currentMetrics.paragraphIndex,
      char_offset: targetParagraph?.charOffset ?? nextChunkOffset,
      chunk_offset: nextChunkOffset,
      chunk_limit: currentMetrics.chunkLimit,
    },
    currentMetrics.progressPercent,
  );
}

export function buildLocationSignature(
  currentPlace: ReaderCurrentPlace | null,
  metrics: ReaderPositionMetrics | null,
): string | null {
  if (!currentPlace && !metrics) {
    return null;
  }

  return [
    currentPlace?.anchorId ?? '',
    currentPlace?.label ?? '',
    currentPlace?.hint ?? '',
    metrics?.paragraphIndex ?? '',
    metrics?.charOffset ?? '',
    metrics?.chunkOffset ?? '',
    metrics?.chunkLimit ?? '',
  ].join('::');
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
  preciseLocator: ReaderLocator | null = null,
  progressPercentOverride: number | null = null,
): {
  current_locator: Record<string, unknown>;
  progress_percent: number;
  view_preferences: Record<string, unknown>;
} {
  return {
    current_locator: getDefaultLocator(descriptor, currentPlace, preciseLocator),
    progress_percent: progressPercentOverride ?? computeProgressPercent(descriptor, currentPlace),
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
  isZenMode: boolean,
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
  }, [descriptor, isZenMode, setActiveSection]);
}

export function useResumeAnchorScroll(
  readerStateHydrated: boolean,
  locator: Record<string, unknown> | null | undefined,
  scrollKey = 'default',
) {
  const lastScrollKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!readerStateHydrated || globalThis.window === undefined) {
      return;
    }

    const paragraphIndex = coerceFiniteInteger(locator?.paragraph_index);
    const anchorId =
      typeof locator?.anchor_id === 'string' && locator.anchor_id.trim().length > 0
        ? locator.anchor_id.trim()
        : null;

    if (paragraphIndex === null && !anchorId) {
      return;
    }

    const paragraphTarget = findReaderParagraphByIndex(document, paragraphIndex);
    const target = paragraphTarget ?? (anchorId ? document.getElementById(anchorId) : null);
    const nextScrollKey = paragraphTarget
      ? `${scrollKey}:paragraph:${paragraphIndex}`
      : `${scrollKey}:anchor:${anchorId}`;

    if (lastScrollKeyRef.current === nextScrollKey) {
      return;
    }

    if (!target || typeof target.scrollIntoView !== 'function') {
      return;
    }

    target.scrollIntoView({ block: 'start', behavior: 'auto' });
    lastScrollKeyRef.current = nextScrollKey;
  }, [locator, readerStateHydrated, scrollKey]);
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

  useEffect(() => {
    savedPlacesRef.current = savedPlaces;
  }, [savedPlaces]);

  useEffect(() => {
    lastPersistedLocationRef.current = buildLocationSignature(
      getStateCurrentPlace(persistedReaderState),
      buildReaderPositionMetrics(
        descriptor,
        persistedReaderState?.current_locator,
        persistedReaderState?.progress_percent ?? null,
      ),
    );
  }, [descriptor, persistedReaderState]);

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
