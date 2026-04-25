'use client';

import { useCallback } from 'react';

import { AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import { saveReaderState } from '@/lib/api/personalization';
import type {
  ReaderLocator,
  ReaderPreferencesV1,
  ReaderState,
} from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
  ReaderSavedPlace,
} from '@/lib/types/reader';

import { mergePreciseReaderLocator } from './reader-navigation';
import {
  buildReaderStatePayload,
  mergeSavedPlaces,
  serializeSavedPlaces,
} from './reader-persistence';
import {
  areReaderPreferencesEqual,
  mergeReaderPreferencesIntoViewPreferences,
  resolveEffectiveReaderPreferencesV1,
} from './reader-preferences';

type UseReaderPreferenceActionsParams = {
  catalogReturnHref: string | null;
  currentLocator: ReaderLocator | null;
  currentPlace: ReaderCurrentPlace | null;
  descriptor: ReaderDescriptor;
  dismissSelectionPopover: (clearSelection?: boolean) => void;
  persistedReaderState: ReaderState | null;
  persistedViewPreferences: Record<string, unknown>;
  preferenceSeed?: Partial<ReaderPreferencesV1> | null;
  readerPreferences: ReaderPreferencesV1;
  readingProgressPercent: number;
  savedPlaces: ReaderSavedPlace[];
  setPersistedReaderState: React.Dispatch<React.SetStateAction<ReaderState | null>>;
  setReaderPreferences: React.Dispatch<React.SetStateAction<ReaderPreferencesV1>>;
  setSavedPlaces: React.Dispatch<React.SetStateAction<ReaderSavedPlace[]>>;
};

export function useReaderPreferenceActions({
  catalogReturnHref,
  currentLocator,
  currentPlace,
  descriptor,
  dismissSelectionPopover,
  persistedReaderState,
  persistedViewPreferences,
  preferenceSeed = null,
  readerPreferences,
  readingProgressPercent,
  savedPlaces,
  setPersistedReaderState,
  setReaderPreferences,
  setSavedPlaces,
}: Readonly<UseReaderPreferenceActionsParams>) {
  const persistReaderPreferences = useCallback(
    (patch: Partial<ReaderPreferencesV1>) => {
      const nextPreferences = resolveEffectiveReaderPreferencesV1(
        {
          reader_preferences_v1: {
            ...readerPreferences,
            ...patch,
          },
        },
        preferenceSeed,
      );

      if (areReaderPreferencesEqual(readerPreferences, nextPreferences)) {
        return;
      }

      const previousPreferences = readerPreferences;
      const previousPersistedReaderState = persistedReaderState;
      const nextViewPreferences = mergeReaderPreferencesIntoViewPreferences(
        persistedViewPreferences,
        nextPreferences,
      );
      const payload = buildReaderStatePayload(
        descriptor,
        currentPlace,
        savedPlaces,
        nextViewPreferences,
        catalogReturnHref,
        currentLocator,
        readingProgressPercent,
      );

      dismissSelectionPopover(true);
      setReaderPreferences(nextPreferences);
      if (previousPersistedReaderState) {
        setPersistedReaderState({
          ...previousPersistedReaderState,
          current_locator: mergePreciseReaderLocator(
            previousPersistedReaderState.current_locator,
            currentLocator,
          ),
          view_preferences: nextViewPreferences,
        });
      }

      saveReaderState(descriptor.content_item_id, payload)
        .then((state) => {
          const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, savedPlaces);
          const normalizedViewPreferences = mergeReaderPreferencesIntoViewPreferences(
            {
              ...state.view_preferences,
              saved_places: serializeSavedPlaces(mergedSavedPlaces),
            },
            resolveEffectiveReaderPreferencesV1(state.view_preferences, nextPreferences),
          );

          setPersistedReaderState({
            ...state,
            current_locator: mergePreciseReaderLocator(state.current_locator, currentLocator),
            view_preferences: normalizedViewPreferences,
          });
          setSavedPlaces(mergedSavedPlaces);
          setReaderPreferences(
            resolveEffectiveReaderPreferencesV1(normalizedViewPreferences, preferenceSeed),
          );
        })
        .catch((error) => {
          setReaderPreferences(previousPreferences);
          if (previousPersistedReaderState) {
            setPersistedReaderState(previousPersistedReaderState);
          }

          if (error instanceof AuthRequiredError) {
            redirectToLogin(error.returnTo);
          }
        });
    },
    [
      catalogReturnHref,
      currentLocator,
      currentPlace,
      descriptor,
      dismissSelectionPopover,
      persistedReaderState,
      persistedViewPreferences,
      preferenceSeed,
      readerPreferences,
      readingProgressPercent,
      savedPlaces,
      setPersistedReaderState,
      setReaderPreferences,
      setSavedPlaces,
    ],
  );

  const handleReaderThemeChange = useCallback(
    (theme: ReaderPreferencesV1['theme']) => {
      persistReaderPreferences({ theme });
    },
    [persistReaderPreferences],
  );

  const handleReaderFontFamilyChange = useCallback(
    (fontFamily: ReaderPreferencesV1['font_family']) => {
      persistReaderPreferences({ font_family: fontFamily });
    },
    [persistReaderPreferences],
  );

  const handleReaderTextScaleChange = useCallback(
    (textScale: ReaderPreferencesV1['text_scale']) => {
      persistReaderPreferences({ text_scale: textScale });
    },
    [persistReaderPreferences],
  );

  const handleReaderLineHeightChange = useCallback(
    (lineHeight: ReaderPreferencesV1['line_height']) => {
      persistReaderPreferences({ line_height: lineHeight });
    },
    [persistReaderPreferences],
  );

  const handleReaderContentWidthChange = useCallback(
    (contentWidth: ReaderPreferencesV1['content_width']) => {
      persistReaderPreferences({ content_width: contentWidth });
    },
    [persistReaderPreferences],
  );

  return {
    handleReaderContentWidthChange,
    handleReaderFontFamilyChange,
    handleReaderLineHeightChange,
    handleReaderTextScaleChange,
    handleReaderThemeChange,
  };
}
