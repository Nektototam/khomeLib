'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';

import type { NoteDto } from '@/lib/types/notes';
import type { ReaderPreferencesV1 } from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderPersonalCopy,
  ReaderResumeTarget,
  ReaderSavedPlace,
} from '@/lib/types/reader';

import type { ReaderSearchSession, SearchPresentationState } from './reader-state';
import type { ReaderSelectionSnapshot } from './reader-selection';

export type ReaderViewContentState = Readonly<{
  currentPlace: ReaderCurrentPlace | null;
  hasRenderableHtml: boolean;
  hasRenderableText: boolean;
  plainTextParagraphs: string[];
  readerBodyRef: RefObject<HTMLElement | null>;
  readerScrollContainerRef: RefObject<HTMLElement | null>;
  readerStateHydrated: boolean;
}>;

export type ReaderNavigationTarget = Readonly<{
  anchorId?: string | null;
  paragraphIndex?: number | null;
  charOffset?: number | null;
  place?: ReaderCurrentPlace | null;
}>;

export type ReaderViewNavigationState = Readonly<{
  canGoToNextPage: boolean;
  canGoToPreviousPage: boolean;
  currentProgressLabel: string;
  currentSavedPlaceId: string | null;
  goToNextPage: () => void;
  goToPreviousPage: () => void;
  isAtSavedPlace: boolean;
  lastOpenedAt: string | null;
  navigateToTarget?: (target: ReaderNavigationTarget) => void;
  normalModeProgressLabel: string;
  normalModeSecondaryProgressLabel: string | null;
  resumeTarget: ReaderResumeTarget | null;
  setActiveSection: Dispatch<SetStateAction<ReaderCurrentPlace | null>>;
}>;

export type ReaderViewPersonalCopyState = Readonly<{
  deleteError: string | null;
  isDeleting: boolean;
  onDeleteCopy: () => void;
  personalCopy: ReaderPersonalCopy | null;
}>;

export type ReaderViewPreferencesState = Readonly<{
  onContentWidthChange: (value: ReaderPreferencesV1['content_width']) => void;
  onFontFamilyChange: (value: ReaderPreferencesV1['font_family']) => void;
  onLineHeightChange: (value: ReaderPreferencesV1['line_height']) => void;
  onTextScaleChange: (value: ReaderPreferencesV1['text_scale']) => void;
  onThemeChange: (value: ReaderPreferencesV1['theme']) => void;
  values: ReaderPreferencesV1;
}>;

export type ReaderViewSearchState = Readonly<{
  onClear: () => void;
  onGoToNextMatch: () => void;
  onGoToPreviousMatch: () => void;
  onHide: () => void;
  onQueryChange: (value: string) => void;
  onSelectResult: (matchId: string) => void;
  onShow: () => void;
  onSubmit: () => void;
  presentation: SearchPresentationState;
  session: ReaderSearchSession;
}>;

export type ReaderViewSelectionState = Readonly<{
  captureSelectionSnapshot: () => void;
  currentSavedPlaceId: string | null;
  feedback: string | null;
  isSavingPlace: boolean;
  lyceumBookHref: string;
  lyceumMessage: string | null;
  notes: NoteDto[];
  onClosePopover: () => void;
  onCopySelection: () => void;
  onClearSavedPlaces: () => void;
  onDeleteNote: (noteId: string) => void;
  onExplainSelection: () => void;
  onSaveCurrentPlace: () => void;
  onSaveHighlight: () => void;
  onSaveMarkedPlace: () => void;
  onSaveNote: () => void;
  popover: ReaderSelectionSnapshot | null;
  preserveSelectionSnapshot?: () => void;
  savedPlaces: ReaderSavedPlace[];
}>;

export type ReaderViewZenState = Readonly<{
  close: () => void;
  fontScale: ReaderPreferencesV1['text_scale'];
  frontMatterAvailable: boolean;
  hideFrontMatter: boolean;
  isActive: boolean;
  isSavedPlacesOpen: boolean;
  open: () => void;
  toggleFrontMatter: () => void;
  toggleSavedPlaces: () => void;
}>;

export type ReaderViewStateResult = Readonly<{
  content: ReaderViewContentState;
  navigation: ReaderViewNavigationState;
  personalCopy: ReaderViewPersonalCopyState;
  preferences: ReaderViewPreferencesState;
  search: ReaderViewSearchState;
  selection: ReaderViewSelectionState;
  zen: ReaderViewZenState;
}>;
