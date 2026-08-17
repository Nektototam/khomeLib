import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ReaderStandardLayout } from '@/components/reader/reader-standard-layout';
import { buildReaderStandardLayoutProps } from '@/components/reader/reader-view-adapters';
import type { ReaderViewStateResult } from '@/components/reader/reader-view-result';
import type { ReaderDescriptor } from '@/lib/types/reader';

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    ...props
  }: {
    children: ReactNode;
    href: string;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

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
      html: '<p>The road to the zone was quiet.</p>',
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
      resumeTarget: null,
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
        canGoNext: false,
        canGoPrevious: false,
        countLabel: null,
        showHighlights: false,
        showResultsList: false,
        statusLabel: null,
      },
      session: {
        activeMatchId: null,
        activeMatchIndex: -1,
        boundary: 'none',
        isOpen: false,
        normalizedQuery: '',
        query: '',
        results: [],
        status: 'idle',
        submittedQuery: '',
        totalMatches: 0,
      },
    },
    selection: {
      captureSelectionSnapshot: vi.fn(),
      currentSavedPlaceId: null,
      feedback: null,
      isSavingPlace: false,
      lyceumBookHref: '/lyceum?mode=book&contentItemId=item-1',
      lyceumMessage: null,
      onClearSavedPlaces: vi.fn(),
      onClosePopover: vi.fn(),
      onCopySelection: vi.fn(),
      onDeleteNote: vi.fn(),
      onExplainSelection: vi.fn(),
      notes: [],
      onSaveCurrentPlace: vi.fn(),
      onSaveHighlight: vi.fn(),
      onSaveMarkedPlace: vi.fn(),
      onSaveNote: vi.fn(),
      popover: null,
      savedPlaces: [],
    },
    zen: {
      close: vi.fn(),
      fontScale: 'default',
      frontMatterAvailable: false,
      hideFrontMatter: false,
      isActive: false,
      isSavedPlacesOpen: false,
      open: vi.fn(),
      toggleFrontMatter: vi.fn(),
      toggleSavedPlaces: vi.fn(),
    },
  };
}

describe('reader standard layout', () => {
  it('keeps page navigation, tools and zen entry in the sticky reading chrome', () => {
    const onEnterZen = vi.fn();
    const layout = buildReaderStandardLayoutProps({
      basePath: '/items/item-1/read',
      descriptor: makeDescriptor(),
      isPreferencesOpen: false,
      onEnterZen,
      onTogglePreferences: vi.fn(),
      onToggleSearch: vi.fn(),
      state: makeState(),
    });

    const { container } = render(<ReaderStandardLayout {...layout} />);
    const chrome = container.querySelector('.reader-focus-chrome');
    const header = container.querySelector('.reader-header');

    expect(chrome).not.toBeNull();
    expect(header).not.toBeNull();

    const readingControls = screen.getByLabelText('Текущий контекст чтения');
    expect(chrome).toContainElement(readingControls);
    expect(within(readingControls).getByRole('button', { name: 'Предыдущая страница' })).toBeEnabled();
    expect(within(readingControls).getByRole('button', { name: 'Следующая страница' })).toBeEnabled();
    expect(within(readingControls).getByRole('toolbar', { name: 'Инструменты чтения' })).toBeInTheDocument();
    expect(within(readingControls).getByRole('button', { name: 'Дзен-режим' })).toBeInTheDocument();
    expect(within(header as HTMLElement).queryByRole('button', { name: 'Дзен-режим' })).not.toBeInTheDocument();
    expect(screen.getByText(/^Последний вход:/)).toBeInTheDocument();
    expect(screen.getByRole('article')).toHaveAttribute('lang', 'en');
  });
});
