import { getCatalogReturnHrefFromSearchParams } from '@/lib/formatters/catalog-navigation';
import { buildLyceumBookHref } from '@/lib/lyceum';
import type { ReaderPreferencesV1, ReaderState } from '@/lib/types/personalization';
import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';

import {
  buildLocationSignature,
  buildPreciseReaderLocator,
  buildReaderPositionMetrics,
  buildResumeTarget,
  buildSavedPlaceId,
  getDefaultCurrentPlace,
  resolveEffectiveReaderPreferencesV1,
  type ReaderPositionMetrics,
} from './reader-state';

type BuildReaderViewDerivationsParams = {
  activeSection: ReaderCurrentPlace | null;
  basePath: string;
  descriptor: ReaderDescriptor;
  persistedReaderState: ReaderState | null;
  preferenceSeed: Partial<ReaderPreferencesV1> | null;
  readingPosition: ReaderPositionMetrics;
};

export function buildReaderViewDerivations({
  activeSection,
  basePath,
  descriptor,
  persistedReaderState,
  preferenceSeed,
  readingPosition,
}: Readonly<BuildReaderViewDerivationsParams>) {
  const defaultCurrentPlace = getDefaultCurrentPlace(descriptor);
  const currentPlace = activeSection ?? defaultCurrentPlace;
  const defaultReadingPosition = buildReaderPositionMetrics(descriptor, null, 0);
  const defaultLocationSignature = buildLocationSignature(
    defaultCurrentPlace,
    defaultReadingPosition,
  );
  const currentLocator = buildPreciseReaderLocator(readingPosition);
  const currentLocationSignature = buildLocationSignature(currentPlace, readingPosition);
  const currentSavedPlaceId = currentPlace
    ? buildSavedPlaceId(currentPlace, readingPosition.paragraphIndex)
    : null;
  const resumeTarget = buildResumeTarget(basePath, descriptor, persistedReaderState);
  const persistedViewPreferences = isRecord(persistedReaderState?.view_preferences)
    ? persistedReaderState.view_preferences
    : {};
  const effectivePersistedReaderPreferences = resolveEffectiveReaderPreferencesV1(
    persistedViewPreferences,
    preferenceSeed,
  );
  const catalogReturnHref = buildCatalogReturnHref(basePath);
  const isAtSavedPlace = (() => {
    if (!resumeTarget) {
      return false;
    }

    if (
      typeof resumeTarget.paragraphIndex === 'number' &&
      resumeTarget.paragraphIndex >= 0 &&
      typeof readingPosition.paragraphIndex === 'number'
    ) {
      return Math.abs(resumeTarget.paragraphIndex - readingPosition.paragraphIndex) <= 1;
    }

    if (typeof resumeTarget.charOffset === 'number' && resumeTarget.charOffset > 0) {
      return Math.abs(resumeTarget.charOffset - readingPosition.charOffset) <= 250;
    }

    return Boolean(
      resumeTarget.anchorId &&
        currentPlace?.anchorId &&
        resumeTarget.anchorId === currentPlace.anchorId,
    );
  })();
  const lyceumBookHref = buildLyceumBookHref({
    contentItemId: descriptor.content_item_id,
    title: descriptor.title,
  });

  return {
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
  };
}

function buildCatalogReturnHref(basePath: string): string | null {
  const [, search = ''] = basePath.split('?');
  if (!search) {
    return null;
  }

  return getCatalogReturnHrefFromSearchParams(
    Object.fromEntries(new URLSearchParams(search).entries()),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
