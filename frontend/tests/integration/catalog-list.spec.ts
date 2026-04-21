import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listContentItems } = vi.hoisted(() => ({
  listContentItems: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  listContentItems,
}));

import CatalogPage from '@/app/catalog/page';

function buildFacets(
  overrides?: Partial<{
    authors: Array<{ value: string; label: string; count: number }>;
    series: Array<{ value: string; label: string; count: number }>;
    genres: Array<{ value: string; label: string; count: number }>;
    years: Array<{ value: string; label: string; count: number }>;
    languages: Array<{ value: string; label: string; count: number }>;
    formats: Array<{ value: string; label: string; count: number }>;
  }>,
) {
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

  it('does not show the catalog list until a title, author, or series filter is selected', async () => {
    await renderCatalogPage({ offset: '20' });

    expect(listContentItems).not.toHaveBeenCalled();
    expect(await screen.findByText('Сначала задайте поиск, автора или серию')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Поиск по локальной библиотеке' })).toHaveValue('');
    expect(screen.queryByRole('heading', { name: 'English' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText('Быстрый просмотр')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Пагинация каталога' }),
    ).not.toBeInTheDocument();
  });

  it('renders catalog results for a title query without requiring an author filter', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Roadside Picnic',
          search_scope: 'catalog-metadata',
          language: 'en',
          publication_year: 1972,
          summary: 'Запрос по части названия тоже должен открывать каталог.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [
            { person_id: 'person-1', display_name: 'Arkady Strugatsky', role: 'author' },
          ],
          genres: ['sf'],
          keywords: ['zone'],
          series_name: null,
          series_position: null,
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
        authors: [{ value: 'arkady strugatsky', label: 'Arkady Strugatsky', count: 1 }],
      }),
    });

    await renderCatalogPage({ q: 'Roadside' });

    expect(listContentItems).toHaveBeenCalledWith(
      expect.objectContaining({
        q: 'Roadside',
        author: undefined,
        series: undefined,
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Результаты каталога' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Roadside Picnic' })).toBeInTheDocument();
    expect(screen.getByText('по запросу «Roadside»')).toBeInTheDocument();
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

    expect(
      (await screen.findAllByRole('heading', { name: 'Результаты автора: Quiet Author' })).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText('Более спокойный режим для вдумчивого просмотра выдачи.'),
    ).toBeInTheDocument();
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

    expect(
      (await screen.findAllByRole('heading', { name: 'Результаты автора: Marcus Example' })).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('columnheader', { name: 'Название' })).not.toBeInTheDocument();
    expect(
      screen.getByText('Сравниваем записи уже в подробном режиме вместо таблицы.'),
    ).toBeInTheDocument();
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

    const checkbox = screen.getByRole('checkbox', { name: /Выбрать вариант «Checked Book»/i });
    fireEvent.click(checkbox);
    expect(screen.getByText('Выбрано 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Снять выбор' }));
    expect(screen.getByText('Отмечайте книги для групповых операций')).toBeInTheDocument();
  });

  it('groups similar works under the most common title and expands variants on demand', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Roadside Picnic',
          original_title: 'Пикник на обочине',
          search_scope: 'catalog-metadata',
          language: 'en',
          publication_year: 1977,
          summary: 'Английский перевод классического романа.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [
            { person_id: 'person-1', display_name: 'Arkady Strugatsky', role: 'author' },
            { person_id: 'person-2', display_name: 'Boris Strugatsky', role: 'author' },
            { person_id: 'person-3', display_name: 'Antonina Bouis', role: 'translator' },
          ],
          genres: ['sf'],
          keywords: ['zone'],
          series_name: null,
          series_position: null,
          file_size_bytes: 512000,
          primary_file: {
            id: 'file-1',
            media_format: 'epub',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
        {
          id: 'item-2',
          content_type: 'book',
          title: 'Roadside Picnic',
          original_title: 'Пикник на обочине',
          search_scope: 'catalog-metadata',
          language: 'en',
          publication_year: 1977,
          summary: 'Тот же перевод, но в другом файловом формате.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [
            { person_id: 'person-1', display_name: 'Arkady Strugatsky', role: 'author' },
            { person_id: 'person-2', display_name: 'Boris Strugatsky', role: 'author' },
            { person_id: 'person-3', display_name: 'Antonina Bouis', role: 'translator' },
          ],
          genres: ['sf'],
          keywords: ['stalker'],
          series_name: null,
          series_position: null,
          file_size_bytes: 768000,
          primary_file: {
            id: 'file-2',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
        {
          id: 'item-3',
          content_type: 'book',
          title: 'Picnic by the Roadside',
          original_title: 'Пикник на обочине',
          search_scope: 'catalog-metadata',
          language: 'en',
          publication_year: 1991,
          summary: 'Альтернативное англоязычное название того же текста.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'normalized',
          contributors: [
            { person_id: 'person-1', display_name: 'Arkady Strugatsky', role: 'author' },
            { person_id: 'person-2', display_name: 'Boris Strugatsky', role: 'author' },
            { person_id: 'person-5', display_name: 'Olena Bormashenko', role: 'translator' },
          ],
          genres: ['sf'],
          keywords: ['zone'],
          series_name: null,
          series_position: null,
          file_size_bytes: 256000,
          primary_file: {
            id: 'file-3',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
      ],
      total: 3,
      limit: 20,
      offset: 0,
      facets: buildFacets(),
    });

    await renderCatalogPage({ author: 'Strugatsky' });

    expect(screen.getByRole('link', { name: 'Roadside Picnic' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Picnic by the Roadside' })).not.toBeInTheDocument();

    const toggleButton = screen.getByRole('button', { name: '2 издания · 3 варианта' });
    expect(toggleButton).toBeInTheDocument();
    expect(screen.getByText('3 варианта')).toBeInTheDocument();

    fireEvent.click(toggleButton);

    expect(await screen.findByRole('heading', { name: 'Издание 1977' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Издание 1991' })).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Подробнее об издании Издание 1977' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Подробнее об издании Издание 1991' }),
    ).toBeInTheDocument();
    expect(screen.getByText('2 формата')).toBeInTheDocument();
    expect(screen.getAllByText('1 пер.').length).toBeGreaterThan(0);
    expect(await screen.findByRole('link', { name: 'Picnic by the Roadside' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Выбрать вариант «Picnic by the Roadside»/)).toBeInTheDocument();
    expect(screen.getAllByText('пер. Antonina Bouis').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Roadside Picnic' }).length).toBeGreaterThanOrEqual(
      2,
    );

    fireEvent.click(screen.getByLabelText(/Выбрать вариант «Picnic by the Roadside»/));
    expect(screen.getByText('Выбрано 1')).toBeInTheDocument();
  });
});
