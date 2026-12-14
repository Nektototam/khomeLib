'use client';

import { useRef, useState } from 'react';

import type { NoteDto } from '@/lib/types/notes';
import type { ReaderPreferencesV1 } from '@/lib/types/personalization';
import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';

import {
  createIdleReaderSearchSession,
  getDefaultCurrentPlace,
  resolveEffectiveReaderPreferencesV1,
  type ReaderPositionMetrics,
} from './reader-state';
import type { ReaderSelectionSnapshot } from './reader-selection';

export type ReaderViewportAnchor = {
  paragraphIndex: number | null;
  charOffset: number | null;
  anchorId: string | null;
  viewportOffsetPx: number;
  fallbackScrollTop: number;
};

export function useReaderViewLocalState({
  descriptor,
  preferenceSeed,
}: Readonly<{
  descriptor: ReaderDescriptor;
  preferenceSeed: Partial<ReaderPreferencesV1> | null;
}>) {
  const [isZenMode, setIsZenMode] = useState(false);
  const [isZenSavedPlacesOpen, setIsZenSavedPlacesOpen] = useState(false);
  const [readerPreferences, setReaderPreferences] = useState<ReaderPreferencesV1>(() =>
    resolveEffectiveReaderPreferencesV1({}, preferenceSeed),
  );
  const [hideZenFrontMatter, setHideZenFrontMatter] = useState(false);
  const [zenFrontMatterAvailable, setZenFrontMatterAvailable] = useState(false);
  const [isSavingPlace, setIsSavingPlace] = useState(false);
  const [notes, setNotes] = useState<NoteDto[]>([]);
  const [selectionFeedback, setSelectionFeedback] = useState<string | null>(null);
  const [lyceumMessage, setLyceumMessage] = useState<string | null>(null);
  const [selectionPopover, setSelectionPopover] = useState<ReaderSelectionSnapshot | null>(null);
  const [activeSection, setActiveSection] = useState<ReaderCurrentPlace | null>(
    getDefaultCurrentPlace(descriptor),
  );
  const [liveReadingPosition, setLiveReadingPosition] = useState<ReaderPositionMetrics | null>(
    null,
  );
  const [sectionReadingPosition, setSectionReadingPosition] =
    useState<ReaderPositionMetrics | null>(null);
  const [readerSearchSession, setReaderSearchSession] = useState(() =>
    createIdleReaderSearchSession('', false),
  );
  const pendingSelectionRef = useRef<ReaderSelectionSnapshot | null>(null);
  const isSelectionGestureActiveRef = useRef(false);
  const readerBodyRef = useRef<HTMLElement | null>(null);
  const readerScrollContainerRef = useRef<HTMLElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);
  const savedViewportAnchorRef = useRef<ReaderViewportAnchor | null>(null);
  const didSaveScrollTopRef = useRef<boolean>(false);
  const isRestoringPositionRef = useRef<boolean>(false);

  return {
    activeSection,
    didSaveScrollTopRef,
    hideZenFrontMatter,
    isRestoringPositionRef,
    isSavingPlace,
    isSelectionGestureActiveRef,
    isZenMode,
    isZenSavedPlacesOpen,
    liveReadingPosition,
    lyceumMessage,
    notes,
    pendingSelectionRef,
    readerBodyRef,
    readerScrollContainerRef,
    readerPreferences,
    readerSearchSession,
    savedScrollTopRef,
    savedViewportAnchorRef,
    sectionReadingPosition,
    selectionFeedback,
    selectionPopover,
    setActiveSection,
    setHideZenFrontMatter,
    setIsSavingPlace,
    setIsZenMode,
    setIsZenSavedPlacesOpen,
    setLiveReadingPosition,
    setLyceumMessage,
    setNotes,
    setReaderPreferences,
    setReaderSearchSession,
    setSectionReadingPosition,
    setSelectionFeedback,
    setSelectionPopover,
    setZenFrontMatterAvailable,
    zenFrontMatterAvailable,
  };
}
