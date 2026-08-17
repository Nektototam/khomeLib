import { useMemo } from 'react';

import type { NoteDto } from '@/lib/types/notes';
import type {
  ReaderLocator,
  ReaderPreferencesV1,
  ReaderState,
} from '@/lib/types/personalization';
import type { ReaderCurrentPlace, ReaderDescriptor, ReaderSavedPlace } from '@/lib/types/reader';

import type { ReaderPositionMetrics, ReaderSearchSession } from './reader-state';
import type { ReaderSelectionSnapshot } from './reader-selection';

type BuildReaderSelectionActionInputsParams = {
  catalogReturnHref: string | null;
  currentLocator: ReaderLocator | null;
  currentPlace: ReaderCurrentPlace | null;
  descriptor: ReaderDescriptor;
  navigateTo: (href: string) => void;
  pendingSelectionRef: { current: ReaderSelectionSnapshot | null };
  persistedViewPreferences: Record<string, unknown>;
  readerBodyRef: React.RefObject<HTMLElement | null>;
  readingProgressPercent: number;
  savedPlaces: ReaderSavedPlace[];
  selectionPopover: ReaderSelectionSnapshot | null;
  setIsSavingPlace: React.Dispatch<React.SetStateAction<boolean>>;
  setLyceumMessage: React.Dispatch<React.SetStateAction<string | null>>;
  setNotes: React.Dispatch<React.SetStateAction<NoteDto[]>>;
  setPersistedReaderState: React.Dispatch<React.SetStateAction<ReaderState | null>>;
  setSavedPlaces: React.Dispatch<React.SetStateAction<ReaderSavedPlace[]>>;
  setSelectionFeedback: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectionPopover: React.Dispatch<React.SetStateAction<ReaderSelectionSnapshot | null>>;
};

type BuildReaderPreferenceActionInputsParams = {
  catalogReturnHref: string | null;
  currentLocator: ReaderLocator | null;
  currentPlace: ReaderCurrentPlace | null;
  descriptor: ReaderDescriptor;
  dismissSelectionPopover: (clearSelection?: boolean) => void;
  persistedReaderState: ReaderState | null;
  persistedViewPreferences: Record<string, unknown>;
  preferenceSeed: Partial<ReaderPreferencesV1> | null;
  readerPreferences: ReaderPreferencesV1;
  readingProgressPercent: number;
  savedPlaces: ReaderSavedPlace[];
  setPersistedReaderState: React.Dispatch<React.SetStateAction<ReaderState | null>>;
  setReaderPreferences: React.Dispatch<React.SetStateAction<ReaderPreferencesV1>>;
  setSavedPlaces: React.Dispatch<React.SetStateAction<ReaderSavedPlace[]>>;
};

type BuildReaderSearchActionInputsParams = {
  currentPlace: ReaderCurrentPlace | null;
  descriptor: ReaderDescriptor;
  dismissSelectionPopover: (clearSelection?: boolean) => void;
  hideZenFrontMatter: boolean;
  isZenMode: boolean;
  persistedProgressPercent: number | null | undefined;
  readerBodyRef: React.RefObject<HTMLElement | null>;
  readerScrollContainerRef: React.RefObject<HTMLElement | null>;
  readerPreferences: ReaderPreferencesV1;
  readerSearchSession: ReaderSearchSession;
  readingPosition: ReaderPositionMetrics;
  setActiveSection: React.Dispatch<React.SetStateAction<ReaderCurrentPlace | null>>;
  setLiveReadingPosition: React.Dispatch<React.SetStateAction<ReaderPositionMetrics | null>>;
  setReaderSearchSession: React.Dispatch<React.SetStateAction<ReaderSearchSession>>;
  showSearchHighlights: boolean;
};

export function useReaderSelectionActionInputs({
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
  setNotes,
  setPersistedReaderState,
  setSavedPlaces,
  setSelectionFeedback,
  setSelectionPopover,
}: Readonly<BuildReaderSelectionActionInputsParams>) {
  return useMemo(
    () => ({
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
      setNotes,
      setPersistedReaderState,
      setSavedPlaces,
      setSelectionFeedback,
      setSelectionPopover,
    }),
    [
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
      setNotes,
      setPersistedReaderState,
      setSavedPlaces,
      setSelectionFeedback,
      setSelectionPopover,
    ],
  );
}

export function useReaderPreferenceActionInputs({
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
}: Readonly<BuildReaderPreferenceActionInputsParams>) {
  return useMemo(
    () => ({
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
    }),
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
}

export function useReaderSearchActionInputs({
  currentPlace,
  descriptor,
  dismissSelectionPopover,
  hideZenFrontMatter,
  isZenMode,
  persistedProgressPercent,
  readerBodyRef,
  readerScrollContainerRef,
  readerPreferences,
  readerSearchSession,
  readingPosition,
  setActiveSection,
  setLiveReadingPosition,
  setReaderSearchSession,
  showSearchHighlights,
}: Readonly<BuildReaderSearchActionInputsParams>) {
  return useMemo(
    () => ({
      currentPlace,
      descriptor,
      dismissSelectionPopover,
      hideZenFrontMatter,
      isZenMode,
      persistedProgressPercent,
      readerBodyRef,
      readerScrollContainerRef,
      readerPreferences,
      readerSearchSession,
      readingPosition,
      setActiveSection,
      setLiveReadingPosition,
      setReaderSearchSession,
      showSearchHighlights,
    }),
    [
      currentPlace,
      descriptor,
      dismissSelectionPopover,
      hideZenFrontMatter,
      isZenMode,
      persistedProgressPercent,
      readerBodyRef,
      readerScrollContainerRef,
      readerPreferences,
      readerSearchSession,
      readingPosition,
      setActiveSection,
      setLiveReadingPosition,
      setReaderSearchSession,
      showSearchHighlights,
    ],
  );
}
