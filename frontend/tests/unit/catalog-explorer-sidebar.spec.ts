import React from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CatalogExplorerSidebar } from '@/components/catalog/catalog-explorer-sidebar';
import { getDefaultCatalogSearchParams } from '@/lib/formatters/catalog-query';
import type { ContentItemsFacetsDto } from '@/lib/types/content-items';

const { replaceMock } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
}));

vi.mock('next/navigation', async () => {
  const actual = await vi.importActual<typeof import('next/navigation')>('next/navigation');

  return {
    ...actual,
    useRouter: vi.fn(() => ({
      refresh: vi.fn(),
      push: vi.fn(),
      replace: replaceMock,
      prefetch: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
    })),
  };
});

function buildFacets(): ContentItemsFacetsDto {
  return {
    authors: [{ value: 'author one', label: 'Author One', count: 2 }],
    series: [{ value: 'series one', label: 'Series One', count: 2 }],
    genres: [{ value: 'essay', label: 'essay', count: 3 }],
    years: [{ value: '1972', label: '1972', count: 3 }],
    languages: [{ value: 'ru', label: 'ru', count: 3 }],
    formats: [{ value: 'fb2', label: 'fb2', count: 3 }],
  };
}

describe('catalog explorer sidebar', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    replaceMock.mockReset();
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('syncs title, author and series inputs when url-backed params change', () => {
    const { rerender } = render(
      React.createElement(CatalogExplorerSidebar, {
        currentParams: {
          ...getDefaultCatalogSearchParams(),
          q: 'Roadside',
          author: 'Author One',
          series: 'Series One',
        },
        facets: buildFacets(),
      }),
    );

    expect(screen.getByRole('searchbox', { name: 'Название' })).toHaveValue('Roadside');
    expect(screen.getByRole('textbox', { name: 'Автор' })).toHaveValue('Author One');
    expect(screen.getByRole('textbox', { name: 'Серия' })).toHaveValue('Series One');

    rerender(
      React.createElement(CatalogExplorerSidebar, {
        currentParams: {
          ...getDefaultCatalogSearchParams(),
          q: 'Picnic',
          author: 'Author Two',
          series: 'Series Two',
        },
        facets: buildFacets(),
      }),
    );

    expect(screen.getByRole('searchbox', { name: 'Название' })).toHaveValue('Picnic');
    expect(screen.getByRole('textbox', { name: 'Автор' })).toHaveValue('Author Two');
    expect(screen.getByRole('textbox', { name: 'Серия' })).toHaveValue('Series Two');
  });

  it('applies main selection reactively after a short pause', () => {
    const { rerender } = render(
      React.createElement(CatalogExplorerSidebar, {
        currentParams: {
          ...getDefaultCatalogSearchParams(),
          q: 'Stoic',
          genre: 'essay',
          language: 'ru',
          previewMode: 'split',
        },
        facets: buildFacets(),
      }),
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Автор' }), {
      target: { value: 'Marcus Example' },
    });

    expect(screen.getByRole('status')).toHaveTextContent('Обновляем подборку…');

    act(() => {
      vi.advanceTimersByTime(349);
    });
    expect(replaceMock).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(replaceMock).toHaveBeenCalledWith(
      '/catalog?q=Stoic&author=Marcus+Example&genre=essay&language=ru',
    );

    rerender(
      React.createElement(CatalogExplorerSidebar, {
        currentParams: {
          ...getDefaultCatalogSearchParams(),
          q: 'Stoic',
          author: 'Marcus Example',
          genre: 'essay',
          language: 'ru',
          previewMode: 'split',
        },
        facets: buildFacets(),
      }),
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('applies title search reactively without requiring an author', () => {
    const { rerender } = render(
      React.createElement(CatalogExplorerSidebar, {
        currentParams: {
          ...getDefaultCatalogSearchParams(),
          language: 'ru',
        },
        facets: buildFacets(),
      }),
    );

    fireEvent.change(screen.getByRole('searchbox', { name: 'Название' }), {
      target: { value: 'Roadside Picnic' },
    });

    expect(screen.getByRole('status')).toHaveTextContent('Обновляем подборку…');

    act(() => {
      vi.advanceTimersByTime(350);
    });

    expect(replaceMock).toHaveBeenCalledWith('/catalog?q=Roadside+Picnic&language=ru');

    rerender(
      React.createElement(CatalogExplorerSidebar, {
        currentParams: {
          ...getDefaultCatalogSearchParams(),
          q: 'Roadside Picnic',
          language: 'ru',
        },
        facets: buildFacets(),
      }),
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('hides all refinements until a main selection is applied', () => {
    render(
      React.createElement(CatalogExplorerSidebar, {
        currentParams: getDefaultCatalogSearchParams(),
        facets: buildFacets(),
      }),
    );

    expect(screen.getAllByText('Появится после основного выбора.')).toHaveLength(6);
    expect(screen.queryByRole('link', { name: /Author One · 2/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /essay · 3/i })).not.toBeInTheDocument();
  });

  it('shows refinements after a title query is applied', () => {
    render(
      React.createElement(CatalogExplorerSidebar, {
        currentParams: {
          ...getDefaultCatalogSearchParams(),
          q: 'Picnic',
        },
        facets: buildFacets(),
      }),
    );

    expect(screen.queryByText('Появится после основного выбора.')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Author One · 2/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /essay · 3/i })).toBeInTheDocument();
  });
});
