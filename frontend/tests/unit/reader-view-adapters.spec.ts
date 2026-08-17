import { describe, expect, it, vi } from 'vitest';

import type { ReaderDescriptor } from '@/lib/types/reader';

import {
  buildReaderStandardLayoutProps,
  buildReaderZenLayoutProps,
} from '@/components/reader/reader-view-adapters';
import type { ReaderViewStateResult } from '@/components/reader/reader-view-result';

function makeDescriptor(overrides?: Partial<ReaderDescriptor>): ReaderDescriptor {
  return {
    content_item_id: 'item-1',
    title: 'Roadside Picnic',
    reader_type: 'plain-text',
    reader_status: 'fallback',
    source_file_id: 'file-1',
    source_format: 'txt',
    has_text: true,
    content_text_id: 'text-1',
    content: {
      mime_type: 'text/plain',
      text: 'The road to the zone was quiet.',
      char_count: 31,
      language: 'en',
      extraction_method: 'plain-text',
    },
    chapters: [],
    personal_copy: null,
    status_message: null,
    ...overrides,
  };
}

function makeState(): ReaderViewStateResult {
  return {
    content: {
      currentPlace: {
        label: 'Chapter 2',
        hint: 'Раздел 2',
        anchorId: 'chapter-2',
      },
      hasRenderableHtml: true,
      hasRenderableText: false,
      plainTextParagraphs: [],
      readerBodyRef: { current: null },
      readerScrollContainerRef: { current: null },
      readerStateHydrated: true,
    },
    navigation: {
      canGoToNextPage: true,
      canGoToPreviousPage: true,
      currentProgressLabel: 'Страница 2 из 2 · 50%',
      currentSavedPlaceId: 'saved-1',
      goToNextPage: vi.fn(),
      goToPreviousPage: vi.fn(),
      isAtSavedPlace: false,
      lastOpenedAt: '2026-04-25T08:15:00Z',
      normalModeProgressLabel: 'В разделе: Страница 1 из 2 · 0%',
      normalModeSecondaryProgressLabel: 'По книге: Страница 2 из 2 · 50%',
      resumeTarget: {
        anchorId: 'chapter-2',
        label: 'Вернуться к месту',
        href: '#chapter-2',
        hint: 'Раздел 2',
      },
      setActiveSection: vi.fn(),
    },
    personalCopy: {
      deleteError: null,
      isDeleting: false,
      onDeleteCopy: vi.fn(),
      personalCopy: null,
    },
    preferences: {
      onContentWidthChange: vi.fn(),
      onFontFamilyChange: vi.fn(),
      onLineHeightChange: vi.fn(),
      onTextScaleChange: vi.fn(),
      onThemeChange: vi.fn(),
      values: {
        theme: 'dark',
        font_family: 'sans',
        text_scale: 'relaxed',
        line_height: 'compact',
        content_width: 'wide',
      },
    },
    search: {
      onClear: vi.fn(),
      onGoToNextMatch: vi.fn(),
      onGoToPreviousMatch: vi.fn(),
      onHide: vi.fn(),
      onQueryChange: vi.fn(),
      onSelectResult: vi.fn(),
      onShow: vi.fn(),
      onSubmit: vi.fn(),
      presentation: {
        canGoNext: true,
        canGoPrevious: false,
        countLabel: '2 из 3 совпадений',
        showHighlights: true,
        showResultsList: true,
        statusLabel: null,
      },
      session: {
        activeMatchId: 'match-2',
        activeMatchIndex: 1,
        boundary: 'none',
        isOpen: true,
        normalizedQuery: 'зона',
        query: 'зона',
        results: [
          {
            id: 'match-2',
            blockId: 'block-2',
            paragraphIndex: 2,
            anchorId: 'chapter-2',
            matchStart: 0,
            matchEnd: 4,
            absoluteCharOffset: 1800,
            excerptBefore: '',
            excerptMatch: 'зона',
            excerptAfter: '',
            isActive: true,
          },
        ],
        status: 'results',
        submittedQuery: 'зона',
        totalMatches: 1,
      },
    },
    selection: {
      captureSelectionSnapshot: vi.fn(),
      currentSavedPlaceId: 'saved-1',
      feedback: 'Сохранено',
      isSavingPlace: false,
      lyceumBookHref: '/lyceum?mode=book&contentItemId=item-1',
      lyceumMessage: null,
      onClearSavedPlaces: vi.fn(),
      onClosePopover: vi.fn(),
      onCopySelection: vi.fn(),
      onExplainSelection: vi.fn(),
      notes: [],
      onDeleteNote: vi.fn(),
      onSaveCurrentPlace: vi.fn(),
      onSaveHighlight: vi.fn(),
      onSaveMarkedPlace: vi.fn(),
      onSaveNote: vi.fn(),
      popover: null,
      savedPlaces: [
        {
          id: 'saved-1',
          label: 'Граница зоны',
          hint: 'Chapter 2 · Раздел 2',
          anchorId: 'chapter-2',
          chunkOffset: 1800,
          chunkLimit: 1800,
          createdAt: '2026-04-25T08:15:00Z',
        },
      ],
    },
    zen: {
      close: vi.fn(),
      fontScale: 'relaxed',
      frontMatterAvailable: true,
      hideFrontMatter: true,
      isActive: true,
      isSavedPlacesOpen: true,
      open: vi.fn(),
      toggleFrontMatter: vi.fn(),
      toggleSavedPlaces: vi.fn(),
    },
  };
}

describe('reader view adapters', () => {
  it('maps normal-mode layout props to the section-scoped status model', () => {
    const descriptor = makeDescriptor();
    const state = makeState();
    const onEnterZen = vi.fn();
    const onTogglePreferences = vi.fn();
    const onToggleSearch = vi.fn();

    const layout = buildReaderStandardLayoutProps({
      basePath: '/items/item-1/read',
      descriptor,
      isPreferencesOpen: true,
      onEnterZen,
      onTogglePreferences,
      onToggleSearch,
      state,
    });

    expect(layout.inlinePageControlsProps.currentProgressLabel).toBe('В разделе: Страница 1 из 2 · 0%');
    expect(layout.inlinePageControlsProps.secondaryProgressLabel).toBe('По книге: Страница 2 из 2 · 50%');
    expect(layout.readingSurfaceProps.currentProgressLabel).toBe('В разделе: Страница 1 из 2 · 0%');
    expect(layout.readingSurfaceProps.secondaryProgressLabel).toBe('По книге: Страница 2 из 2 · 50%');
    expect(layout.resumeBannerProps.resumeTarget?.href).toBe('#chapter-2');
    expect(layout.utilityToolbarProps.isSearchOpen).toBe(true);
    expect(layout.showSearchPanel).toBe(true);
    expect(layout.showPreferencesPanel).toBe(true);
    expect(layout.inlineStatusLabel).toMatch(/^Последний вход:/);
    expect(layout.readerDataAttributes['data-reader-theme']).toBe('dark');
    expect(layout.onEnterZen).toBe(onEnterZen);
    expect(layout.savedPlacesCardProps.onClearSavedPlaces).toBe(state.selection.onClearSavedPlaces);
    expect(layout.savedPlacesCardProps.notes).toBe(state.selection.notes);
    expect(layout.savedPlacesCardProps.feedback).toBe(state.selection.feedback);
    expect(layout.readingSurfaceProps.onSaveHighlight).toBe(state.selection.onSaveHighlight);
    expect(layout.readingSurfaceProps.onSaveNote).toBe(state.selection.onSaveNote);
  });

  it('maps zen layout props to the same primary progress label as normal mode', () => {
    const descriptor = makeDescriptor();
    const state = makeState();
    const onTogglePreferences = vi.fn();
    const onClosePreferences = vi.fn();

    const layout = buildReaderZenLayoutProps({
      basePath: '/items/item-1/read',
      descriptor,
      isPreferencesOpen: false,
      onClosePreferences,
      onExitZen: vi.fn(),
      onTogglePreferences,
      state,
    });

    expect(layout.toolbarProps.locationLabel).toBe('Chapter 2');
    expect(layout.toolbarProps.readingProgressLabel).toBe('Страница 1 из 2 · 0%');
    expect(layout.toolbarProps.onTogglePreferences).toBe(onTogglePreferences);
    expect(layout.preferencesControlsProps.onHide).toBe(onClosePreferences);
    expect(layout.preferencesControlsProps.preferences).toBe(state.preferences.values);
    expect(layout.searchControlsProps.zenMode).toBe(true);
    expect(layout.readingSurfaceProps.zenMode).toBe(true);
    expect(layout.readingSurfaceProps.currentProgressLabel).toBe('В разделе: Страница 1 из 2 · 0%');
    expect(layout.readingSurfaceProps.secondaryProgressLabel).toBe('По книге: Страница 2 из 2 · 50%');
    expect(layout.readingSurfaceProps.readerPreferences).toBe(state.preferences.values);
    expect(layout.savedPlacesCardProps.onClearSavedPlaces).toBe(state.selection.onClearSavedPlaces);
    expect(layout.savedPlacesCardProps.notes).toBe(state.selection.notes);
    expect(layout.savedPlacesCardProps.feedback).toBe(state.selection.feedback);
    expect(layout.readingSurfaceProps.onSaveHighlight).toBe(state.selection.onSaveHighlight);
    expect(layout.readingSurfaceProps.onSaveNote).toBe(state.selection.onSaveNote);
    expect(layout.showSavedPlacesPanel).toBe(true);
    expect(layout.showSearchPanel).toBe(true);
    expect(layout.toolbarProps.isSearchOpen).toBe(true);
    expect(layout.readerDataAttributes['data-reader-content-width']).toBe('wide');
  });
});
