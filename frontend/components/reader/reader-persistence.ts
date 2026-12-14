import type { ReaderLocator, ReaderState } from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
  ReaderResumeTarget,
  ReaderSavedPlace,
} from '@/lib/types/reader';

import type { ReaderSelectionSnapshot } from './reader-selection';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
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

export function buildSavedPlaceId(
  currentPlace: ReaderCurrentPlace,
  paragraphIndex?: number | null,
): string {
  const base = currentPlace.anchorId
    ? `anchor:${currentPlace.anchorId}`
    : `label:${currentPlace.label}`;

  if (typeof paragraphIndex === 'number' && Number.isFinite(paragraphIndex) && paragraphIndex > 0) {
    return `${base}:p:${Math.trunc(paragraphIndex)}`;
  }

  return base;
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

function coerceOptionalNonNegativeInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return null;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return null;
  }

  return Math.trunc(numeric);
}

export function buildSavedPlaceFromSelection(
  currentPlace: ReaderCurrentPlace,
  selection: Pick<ReaderSelectionSnapshot, 'label' | 'fragment' | 'fullText'> | null,
  preciseLocator?: ReaderLocator | null,
): ReaderSavedPlace {
  const paragraphIndex = coerceOptionalNonNegativeInt(preciseLocator?.paragraph_index);
  const charOffset = coerceOptionalNonNegativeInt(preciseLocator?.char_offset);
  const chunkOffset = coerceOptionalNonNegativeInt(preciseLocator?.chunk_offset);
  const rawChunkLimit = coerceOptionalNonNegativeInt(preciseLocator?.chunk_limit);
  const chunkLimit = rawChunkLimit !== null && rawChunkLimit > 0 ? rawChunkLimit : null;

  if (!selection) {
    return {
      id: buildSavedPlaceId(currentPlace, paragraphIndex),
      label: currentPlace.label,
      hint: currentPlace.hint,
      anchorId: currentPlace.anchorId,
      paragraphIndex,
      charOffset,
      chunkOffset,
      chunkLimit,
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
    paragraphIndex,
    charOffset,
    chunkOffset,
    chunkLimit,
    createdAt: new Date().toISOString(),
  };
}

export function sanitizeSavedPlaces(places: ReaderSavedPlace[]): ReaderSavedPlace[] {
  const uniqueById = new Map<string, ReaderSavedPlace>();
  const uniquePlaces = new Map<string, ReaderSavedPlace>();

  function buildSemanticPlaceKey(place: ReaderSavedPlace): string {
    const isSelectionPlace = place.id.startsWith('selection:');
    return [
      place.anchorId ?? '',
      place.label.trim().toLocaleLowerCase(),
      place.hint?.trim().toLocaleLowerCase() ?? '',
      isSelectionPlace ? '' : (place.paragraphIndex ?? ''),
      isSelectionPlace ? '' : (place.chunkOffset ?? ''),
      isSelectionPlace ? '' : (place.chunkLimit ?? ''),
    ].join('::');
  }

  for (const place of places) {
    const normalizedId = place.id.trim();
    if (!normalizedId) {
      continue;
    }

    uniqueById.set(normalizedId, place);
  }

  for (const place of uniqueById.values()) {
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
    const paragraphIndex = coerceOptionalNonNegativeInt(rawPlace.paragraph_index);
    const charOffset = coerceOptionalNonNegativeInt(rawPlace.char_offset);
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
        paragraphIndex,
        charOffset,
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
    ...(place.paragraphIndex !== undefined && place.paragraphIndex !== null
      ? { paragraph_index: place.paragraphIndex }
      : {}),
    ...(place.charOffset !== undefined && place.charOffset !== null
      ? { char_offset: place.charOffset }
      : {}),
    chunk_offset: place.chunkOffset,
    chunk_limit: place.chunkLimit,
    created_at: place.createdAt,
  }));
}

export function ensureSavedPlacesViewPreferences(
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

  const paragraphIndex = coerceOptionalNonNegativeInt(state.current_locator?.paragraph_index);
  const charOffset = coerceOptionalNonNegativeInt(state.current_locator?.char_offset);

  if (!currentPlace.anchorId) {
    return {
      ...currentPlace,
      href: basePath,
      paragraphIndex,
      charOffset,
    };
  }

  const hasKnownAnchor = descriptor.chapters.some(
    (chapter) => chapter.id === currentPlace.anchorId,
  );

  return {
    ...currentPlace,
    href: hasKnownAnchor ? `#${currentPlace.anchorId}` : basePath,
    paragraphIndex,
    charOffset,
  };
}
