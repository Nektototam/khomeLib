import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listContentItems } = vi.hoisted(() => ({
  listContentItems: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  listContentItems,
}));

import CatalogPage from '@/app/catalog/page';

function buildFacets(overrides?: Partial<{
  authors: Array<{ value: string; label: string; count: number }>;
  series: Array<{ value: string; label: string; count: number }>;
  genres: Array<{ value: string; label: string; count: number }>;
  years: Array<{ value: string; label: string; count: number }>;
  languages: Array<{ value: string; label: string; count: number }>;
  formats: Array<{ value: string; label: string; count: number }>;
}>) {
  return {
    authors: [],
    series: [],
    genres: [],
    years: [],
    languages: [],
    formats: [],
    ...overrides,
  };
}

async function renderCatalogPage(searchParams: Record<string, string> = {}) {
  await act(async () => {
    render(await CatalogPage({ searchParams: Promise.resolve(searchParams) }));
  });
}

describe('catalog list smoke flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('does not show the catalog list until an author filter is selected', async () => {
    await renderCatalogPage({ q: 'Stoic', offset: '20' });

    expect(listContentItems).not.toHaveBeenCalled();
    expect(await screen.findByText('Сначала выберите автора')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Поиск по локальной библиотеке' })).toHaveValue('Stoic');
    expect(screen.queryByRole('heading', { name: 'English' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText('Быстрый просмотр')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Пагинация каталога' })).not.toBeInTheDocument();
  });

  it('renders detailed mode with summary and hides author chip when author filter is set', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Calmer Catalog',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: 1999,
          summary: 'Более спокойный режим для вдумчивого просмотра выдачи.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
          genres: ['essay'],
          keywords: ['slow reading'],
          series_name: 'Quiet Cycle',
          series_position: 1,
          file_size_bytes: 262144,
          primary_file: {
            id: 'file-1',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
      facets: buildFacets({
        authors: [{ value: 'quiet author', label: 'Quiet Author', count: 1 }],
      }),
    });

    await renderCatalogPage({ q: 'Calmer', author: 'Quiet Author', view: 'comfortable' });

    expect((await screen.findAllByRole('heading', { name: 'Результаты автора: Quiet Author' })).length).toBeGreaterThan(0);
    expect(screen.getByText('Более спокойный режим для вдумчивого просмотра выдачи.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Компактный список' })).toHaveAttribute(
      'href',
      '/catalog?q=Calmer&author=Quiet+Author',
    );

    const bookRow = screen.getByRole('link', { name: 'Calmer Catalog' }).closest('article');
    expect(bookRow).not.toBeNull();
    expect(within(bookRow as HTMLElement).queryByText('Quiet Author')).not.toBeInTheDocument();
    expect(within(bookRow as HTMLElement).getByText('Эссе')).toBeInTheDocument();
  });

  it('normalizes legacy table view to the detailed grouped list', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Tabular Stoic Fiction',
          search_scope: 'catalog-metadata',
          language: 'en',
          publication_year: 1972,
          summary: 'Сравниваем записи уже в подробном режиме вместо таблицы.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [{ person_id: 'person-1', display_name: 'Marcus Example', role: 'author' }],
          genres: ['philosophy'],
          keywords: ['stoic'],
          series_name: 'Stoic Cycle',
          series_position: 1,
          file_size_bytes: 102400,
          primary_file: {
            id: 'file-1',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
      facets: buildFacets(),
    });

    await renderCatalogPage({ q: 'Stoic', author: 'Marcus Example', view: 'table' });

    expect((await screen.findAllByRole('heading', { name: 'Результаты автора: Marcus Example' })).length).toBeGreaterThan(0);
    expect(screen.queryByRole('columnheader', { name: 'Название' })).not.toBeInTheDocument();
    expect(screen.getByText('Сравниваем записи уже в подробном режиме вместо таблицы.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'English' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Stoic Cycle' })).toBeInTheDocument();
  });

  it('toggles row checkboxes for batch selection', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Checked Book',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: 2001,
          summary: 'Для проверки выбора.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
          genres: ['essay'],
          keywords: [],
          series_name: null,
          series_position: null,
          file_size_bytes: 4096,
          primary_file: null,
          cover_url: null,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
      facets: buildFacets(),
    });

    await renderCatalogPage({ author: 'Quiet Author' });

    const checkbox = screen.getByRole('checkbox', { name: 'Выбрать Checked Book' });
    fireEvent.click(checkbox);
    expect(screen.getByText('Выбрано 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Снять выбор' }));
    expect(screen.getByText('Отмечайте книги для групповых операций')).toBeInTheDocument();
  });
});