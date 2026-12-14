'use client';

import type { ReaderDescriptor } from '@/lib/types/reader';

import type {
  ReaderChapterNavigationProps,
  ReaderLyceumCardProps,
  ReaderPageControlsProps,
  ReaderPersonalCopyCardProps,
  ReaderPreferencesControlsProps,
  ReaderReadingSurfaceProps,
  ReaderResumeBannerProps,
  ReaderSavedPlacesCardProps,
  ReaderSearchControlsProps,
  ReaderUtilityToolbarProps,
  ReaderZenToolbarProps,
} from './reader-panels';
import { buildZenToolbarProgress, getReaderLocationLabel } from './reader-progress-presentation';
import { formatDateTime } from './reader-state';
import type { ReaderViewPreferencesState, ReaderViewStateResult } from './reader-view-result';

export type ReaderDataAttributes = Readonly<{
  'data-reader-theme': ReaderViewPreferencesState['values']['theme'];
  'data-reader-font-family': ReaderViewPreferencesState['values']['font_family'];
  'data-reader-text-scale': ReaderViewPreferencesState['values']['text_scale'];
  'data-reader-line-height': ReaderViewPreferencesState['values']['line_height'];
  'data-reader-content-width': ReaderViewPreferencesState['values']['content_width'];
}>;

export type ReaderStandardLayoutProps = Readonly<{
  chapterNavigationProps: ReaderChapterNavigationProps;
  descriptor: ReaderDescriptor;
  headerMetaBadges: string[];
  inlineStatusLabel: string;
  inlinePageControlsProps: ReaderPageControlsProps;
  lyceumCardProps: ReaderLyceumCardProps;
  onEnterZen: () => void;
  personalCopyCardProps: ReaderPersonalCopyCardProps;
  preferencesControlsProps: ReaderPreferencesControlsProps;
  readerDataAttributes: ReaderDataAttributes;
  readingSurfaceProps: ReaderReadingSurfaceProps;
  resumeBannerProps: ReaderResumeBannerProps;
  savedPlacesCardProps: ReaderSavedPlacesCardProps;
  searchControlsProps: ReaderSearchControlsProps;
  showPreferencesPanel: boolean;
  showSearchPanel: boolean;
  utilityToolbarProps: ReaderUtilityToolbarProps;
}>;

export type ReaderZenLayoutProps = Readonly<{
  preferencesControlsProps: ReaderPreferencesControlsProps;
  readerDataAttributes: ReaderDataAttributes;
  readerScrollContainerRef: ReaderViewStateResult['content']['readerScrollContainerRef'];
  readingSurfaceProps: ReaderReadingSurfaceProps;
  savedPlacesCardProps: ReaderSavedPlacesCardProps;
  searchControlsProps: ReaderSearchControlsProps;
  showPreferencesPanel: boolean;
  showSavedPlacesPanel: boolean;
  showSearchPanel: boolean;
  toolbarProps: ReaderZenToolbarProps;
}>;

type ReaderStandardLayoutAdapterParams = Readonly<{
  basePath: string;
  descriptor: ReaderDescriptor;
  isPreferencesOpen: boolean;
  onEnterZen: () => void;
  onTogglePreferences: () => void;
  onToggleSearch: () => void;
  state: ReaderViewStateResult;
}>;

type ReaderZenLayoutAdapterParams = Readonly<{
  basePath: string;
  descriptor: ReaderDescriptor;
  isPreferencesOpen: boolean;
  onClosePreferences: () => void;
  onExitZen: () => void;
  onTogglePreferences: () => void;
  state: ReaderViewStateResult;
}>;

export function buildReaderDataAttributes(
  preferences: ReaderViewPreferencesState['values'],
): ReaderDataAttributes {
  return {
    'data-reader-theme': preferences.theme,
    'data-reader-font-family': preferences.font_family,
    'data-reader-text-scale': preferences.text_scale,
    'data-reader-line-height': preferences.line_height,
    'data-reader-content-width': preferences.content_width,
  };
}

export function buildReaderStandardLayoutProps({
  basePath,
  descriptor,
  isPreferencesOpen,
  onEnterZen,
  onTogglePreferences,
  onToggleSearch,
  state,
}: ReaderStandardLayoutAdapterParams): ReaderStandardLayoutProps {
  return {
    chapterNavigationProps: {
      chapters: descriptor.chapters,
      currentPlace: state.content.currentPlace,
      descriptor,
      onNavigateToTarget: state.navigation.navigateToTarget,
      onSelect: state.navigation.setActiveSection,
    },
    descriptor,
    headerMetaBadges: [
      descriptor.reader_type,
      descriptor.reader_status,
      descriptor.content ? `${descriptor.content.char_count.toLocaleString('ru-RU')} знаков` : null,
    ].filter((value): value is string => Boolean(value)),
    inlineStatusLabel: `Последний вход: ${formatDateTime(state.navigation.lastOpenedAt)}`,
    inlinePageControlsProps: {
      canGoToNextPage: state.navigation.canGoToNextPage,
      canGoToPreviousPage: state.navigation.canGoToPreviousPage,
      currentProgressLabel: state.navigation.normalModeProgressLabel,
      secondaryProgressLabel: state.navigation.normalModeSecondaryProgressLabel,
      showProgress: false,
      onGoToNextPage: state.navigation.goToNextPage,
      onGoToPreviousPage: state.navigation.goToPreviousPage,
    },
    lyceumCardProps: {
      bookHref: state.selection.lyceumBookHref,
      helperMessage: state.selection.lyceumMessage,
      isSubmitting: state.selection.isSavingPlace,
      onExplainSelection: state.selection.onExplainSelection,
    },
    onEnterZen,
    personalCopyCardProps: {
      deleteError: state.personalCopy.deleteError,
      isDeleting: state.personalCopy.isDeleting,
      personalCopy: state.personalCopy.personalCopy,
      onDeleteCopy: state.personalCopy.onDeleteCopy,
    },
    preferencesControlsProps: {
      preferences: state.preferences.values,
      onHide: onTogglePreferences,
      onContentWidthChange: state.preferences.onContentWidthChange,
      onFontFamilyChange: state.preferences.onFontFamilyChange,
      onLineHeightChange: state.preferences.onLineHeightChange,
      onTextScaleChange: state.preferences.onTextScaleChange,
      onThemeChange: state.preferences.onThemeChange,
    },
    readerDataAttributes: buildReaderDataAttributes(state.preferences.values),
    readingSurfaceProps: {
      currentPlace: state.content.currentPlace,
      currentProgressLabel: state.navigation.normalModeProgressLabel,
      secondaryProgressLabel: state.navigation.normalModeSecondaryProgressLabel,
      copyFeedback: state.selection.feedback,
      descriptor,
      hasRenderableHtml: state.content.hasRenderableHtml,
      hasRenderableText: state.content.hasRenderableText,
      isSavingPlace: state.selection.isSavingPlace,
      onGoToNextPage: state.navigation.goToNextPage,
      onGoToPreviousPage: state.navigation.goToPreviousPage,
      plainTextParagraphs: state.content.plainTextParagraphs,
      readerBodyRef: state.content.readerBodyRef,
      readerScrollContainerRef: state.content.readerScrollContainerRef,
      readerPreferences: state.preferences.values,
      readerStateHydrated: state.content.readerStateHydrated,
      selectionPopover: state.selection.popover,
      onCaptureSelection: state.selection.captureSelectionSnapshot,
      onPreserveSelection: state.selection.preserveSelectionSnapshot,
      onCloseSelectionPopover: state.selection.onClosePopover,
      onCopySelection: state.selection.onCopySelection,
      onExplainSelection: state.selection.onExplainSelection,
      onSaveHighlight: state.selection.onSaveHighlight,
      onSaveMarkedPlace: state.selection.onSaveMarkedPlace,
      onSaveNote: state.selection.onSaveNote,
    },
    resumeBannerProps: {
      isAtSavedPlace: state.navigation.isAtSavedPlace,
      onNavigateToTarget: state.navigation.navigateToTarget,
      resumeTarget: state.navigation.resumeTarget,
    },
    savedPlacesCardProps: {
      basePath,
      currentPlace: state.content.currentPlace,
      currentSavedPlaceId: state.selection.currentSavedPlaceId,
      feedback: state.selection.popover ? null : state.selection.feedback,
      isSavingPlace: state.selection.isSavingPlace,
      readerStateHydrated: state.content.readerStateHydrated,
      savedPlaces: state.selection.savedPlaces,
      notes: state.selection.notes,
      onCaptureSelection:
        state.selection.preserveSelectionSnapshot ?? state.selection.captureSelectionSnapshot,
      onClearSavedPlaces: state.selection.onClearSavedPlaces,
      onDeleteNote: state.selection.onDeleteNote,
      onNavigateToTarget: state.navigation.navigateToTarget,
      onSaveMarkedPlace: state.selection.onSaveCurrentPlace,
    },
    searchControlsProps: {
      isOpen: state.search.session.isOpen,
      presentation: state.search.presentation,
      query: state.search.session.query,
      results: state.search.session.results,
      submittedQuery: state.search.session.submittedQuery,
      onClear: state.search.onClear,
      onGoToNextMatch: state.search.onGoToNextMatch,
      onGoToPreviousMatch: state.search.onGoToPreviousMatch,
      onHide: state.search.onHide,
      onQueryChange: state.search.onQueryChange,
      onSelectResult: state.search.onSelectResult,
      onShow: state.search.onShow,
      onSubmit: state.search.onSubmit,
    },
    showPreferencesPanel: isPreferencesOpen,
    showSearchPanel: state.search.session.isOpen,
    utilityToolbarProps: {
      isPreferencesOpen,
      isSearchOpen: state.search.session.isOpen,
      onTogglePreferences,
      onToggleSearch,
    },
  };
}

export function buildReaderZenLayoutProps({
  basePath,
  descriptor,
  isPreferencesOpen,
  onClosePreferences,
  onExitZen,
  onTogglePreferences,
  state,
}: ReaderZenLayoutAdapterParams): ReaderZenLayoutProps {
  const zenProgress = buildZenToolbarProgress(
    getReaderLocationLabel(state.content.currentPlace?.label),
    state.navigation.normalModeProgressLabel,
  );

  return {
    preferencesControlsProps: {
      className: 'reader-preferences-panel-zen',
      title: 'Настройки чтения',
      description:
        'Zen-режим использует тот же comfort profile, что и обычная читалка — изменения применяются сразу и сохраняются без расхождения между режимами.',
      preferences: state.preferences.values,
      onHide: onClosePreferences,
      onContentWidthChange: state.preferences.onContentWidthChange,
      onFontFamilyChange: state.preferences.onFontFamilyChange,
      onLineHeightChange: state.preferences.onLineHeightChange,
      onTextScaleChange: state.preferences.onTextScaleChange,
      onThemeChange: state.preferences.onThemeChange,
    },
    readerDataAttributes: buildReaderDataAttributes(state.preferences.values),
    readerScrollContainerRef: state.content.readerScrollContainerRef,
    readingSurfaceProps: {
      currentPlace: state.content.currentPlace,
      currentProgressLabel: state.navigation.normalModeProgressLabel,
      secondaryProgressLabel: state.navigation.normalModeSecondaryProgressLabel,
      copyFeedback: state.selection.feedback,
      descriptor,
      hasRenderableHtml: state.content.hasRenderableHtml,
      hasRenderableText: state.content.hasRenderableText,
      hideZenFrontMatter: state.zen.hideFrontMatter,
      isSavingPlace: state.selection.isSavingPlace,
      onGoToNextPage: state.navigation.goToNextPage,
      onGoToPreviousPage: state.navigation.goToPreviousPage,
      plainTextParagraphs: state.content.plainTextParagraphs,
      readerBodyRef: state.content.readerBodyRef,
      readerScrollContainerRef: state.content.readerScrollContainerRef,
      readerPreferences: state.preferences.values,
      readerStateHydrated: state.content.readerStateHydrated,
      selectionPopover: state.selection.popover,
      zenFontScale: state.zen.fontScale,
      zenMode: true,
      onCaptureSelection: state.selection.captureSelectionSnapshot,
      onPreserveSelection: state.selection.preserveSelectionSnapshot,
      onCloseSelectionPopover: state.selection.onClosePopover,
      onCopySelection: state.selection.onCopySelection,
      onExplainSelection: state.selection.onExplainSelection,
      onSaveHighlight: state.selection.onSaveHighlight,
      onSaveMarkedPlace: state.selection.onSaveMarkedPlace,
      onSaveNote: state.selection.onSaveNote,
    },
    savedPlacesCardProps: {
      basePath,
      currentPlace: state.content.currentPlace,
      currentSavedPlaceId: state.selection.currentSavedPlaceId,
      feedback: state.selection.popover ? null : state.selection.feedback,
      isSavingPlace: state.selection.isSavingPlace,
      readerStateHydrated: state.content.readerStateHydrated,
      savedPlaces: state.selection.savedPlaces,
      notes: state.selection.notes,
      onCaptureSelection:
        state.selection.preserveSelectionSnapshot ?? state.selection.captureSelectionSnapshot,
      onClearSavedPlaces: state.selection.onClearSavedPlaces,
      onDeleteNote: state.selection.onDeleteNote,
      onNavigateToTarget: state.navigation.navigateToTarget,
      onSaveMarkedPlace: state.selection.onSaveCurrentPlace,
    },
    searchControlsProps: {
      isOpen: state.search.session.isOpen,
      presentation: state.search.presentation,
      query: state.search.session.query,
      results: state.search.session.results,
      submittedQuery: state.search.session.submittedQuery,
      zenMode: true,
      onClear: state.search.onClear,
      onGoToNextMatch: state.search.onGoToNextMatch,
      onGoToPreviousMatch: state.search.onGoToPreviousMatch,
      onHide: state.search.onHide,
      onQueryChange: state.search.onQueryChange,
      onSelectResult: state.search.onSelectResult,
      onShow: state.search.onShow,
      onSubmit: state.search.onSubmit,
    },
    showPreferencesPanel: isPreferencesOpen,
    showSavedPlacesPanel: state.zen.isSavedPlacesOpen,
    showSearchPanel: state.search.session.isOpen,
    toolbarProps: {
      fontScale: state.zen.fontScale,
      hasFrontMatterToggle: state.zen.frontMatterAvailable,
      hideFrontMatter: state.zen.hideFrontMatter,
      isPreferencesOpen,
      isSavedPlacesOpen: state.zen.isSavedPlacesOpen,
      isSearchOpen: state.search.session.isOpen,
      locationLabel: zenProgress.locationLabel,
      onExit: onExitZen,
      onFontScaleChange: state.preferences.onTextScaleChange,
      readingProgressLabel: zenProgress.pageLabel,
      onTogglePreferences,
      onToggleSavedPlaces: state.zen.toggleSavedPlaces,
      onToggleFrontMatter: state.zen.toggleFrontMatter,
      onToggleSearch: () => {
        if (state.search.session.isOpen) {
          state.search.onHide();
          return;
        }

        state.search.onShow();
      },
    },
  };
}
