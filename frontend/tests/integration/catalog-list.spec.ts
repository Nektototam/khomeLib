import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listContentItems, getContentItemDetail, getContentItemTextStatus } = vi.hoisted(() => ({
  listContentItems: vi.fn(),
  getContentItemDetail: vi.fn(),
  getContentItemTextStatus: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  listContentItems,
  getContentItemDetail,
  getContentItemTextStatus,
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

describe('catalog list smoke flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
    globalThis.localStorage.clear();
  });

  it('renders list results, preserves search query, and builds pagination links', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Stoic Fiction',
          search_scope: 'catalog-metadata',
          language: 'en',
          publication_year: 1972,
          summary: 'Роман с философским оттенком.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'normalized',
          contributors: [{ person_id: 'person-1', display_name: 'Marcus Example', role: 'author' }],
          genres: ['philosophy'],
          keywords: ['stoic'],
          series_name: 'Stoic Cycle',
          series_position: 1,
          file_size_bytes: 524288,
          page_count: 321,
          primary_file: {
            id: 'file-1',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
        {
          id: 'item-2',
          content_type: 'book',
          title: 'Stoic Essays',
          search_scope: 'catalog-metadata',
          language: 'en',
          publication_year: 1975,
          summary: 'Отдельная книга автора вне серий.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [{ person_id: 'person-1', display_name: 'Marcus Example', role: 'author' }],
          genres: ['ethics'],
          keywords: ['discipline'],
          series_name: null,
          series_position: null,
          primary_file: {
            id: 'file-2',
            media_format: 'epub',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
      ],
      total: 45,
      limit: 20,
      offset: 20,
      facets: buildFacets({
        authors: [
          { value: 'marcus example', label: 'Marcus Example', count: 12 },
          { value: 'seneca example', label: 'Seneca Example', count: 5 },
        ],
        series: [
          { value: 'stoic cycle', label: 'Stoic Cycle', count: 8 },
          { value: 'roman school', label: 'Roman School', count: 3 },
        ],
        genres: [
          { value: 'philosophy', label: 'philosophy', count: 11 },
          { value: 'ethics', label: 'ethics', count: 5 },
        ],
        years: [
          { value: '1975', label: '1975', count: 4 },
          { value: '1972', label: '1972', count: 7 },
        ],
        languages: [
          { value: 'en', label: 'en', count: 14 },
          { value: 'ru', label: 'ru', count: 6 },
        ],
        formats: [
          { value: 'fb2', label: 'fb2', count: 9 },
          { value: 'epub', label: 'epub', count: 4 },
        ],
      }),
    });
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Stoic Fiction',
      search_scope: 'catalog-metadata',
      summary: 'Роман с философским оттенком.',
      annotation: 'Аннотация о стойкости и дисциплине.',
      description: null,
      metadata_quality: 'normalized',
      contributors: [{ person_id: 'person-1', display_name: 'Marcus Example', role: 'author' }],
      genres: ['philosophy'],
      keywords: ['stoic'],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: true,
      reader_status: 'ready',
      char_count: 4200,
      extraction_method: 'fb2-body',
      text_storage_strategy: 'metadata-plus-runtime',
    });

    await act(async () => {
      render(
        await CatalogPage({
          searchParams: Promise.resolve({
            q: 'Stoic',
            author: 'Marcus Example',
            series: 'Stoic Cycle',
            genre: 'philosophy',
            publication_year: '1972',
            limit: '20',
            offset: '20',
            content_type: 'book',
            language: 'en',
            media_format: 'fb2',
            has_text: 'true',
            metadata_quality: 'normalized',
            preview: 'split',
            selected: 'item-1',
          }),
        }),
      );
    });

    expect(listContentItems).toHaveBeenCalledWith({
      q: 'Stoic',
      author: 'Marcus Example',
      series: 'Stoic Cycle',
      genre: 'philosophy',
      publicationYear: 1972,
      contentType: 'book',
      language: 'en',
      mediaFormat: 'fb2',
      hasText: true,
      metadataQuality: 'normalized',
      limit: 20,
      offset: 20,
    });
    expect(screen.getByRole('searchbox', { name: 'Поиск по локальной библиотеке' })).toHaveValue('Stoic');
    expect(screen.getAllByDisplayValue('Marcus Example').length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('Stoic Cycle').length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('philosophy').length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('1972').length).toBeGreaterThan(0);
    expect(screen.getByText('45 записей в выдаче')).toBeInTheDocument();
    expect(screen.getAllByDisplayValue('en').length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('fb2').length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Тип: Книга')).length).toBeGreaterThan(0);
    expect(await screen.findByText('Где именно ищет каталог')).toBeInTheDocument();

    const semanticSection = (await screen.findByText('Где именно ищет каталог')).closest('section');
    expect(semanticSection).not.toBeNull();
    expect(within(semanticSection as HTMLElement).getByText(/Запрос «Stoic» применяется только к названиям/)).toBeInTheDocument();
    expect(within(semanticSection as HTMLElement).getByText('по названию, авторам и серии')).toBeInTheDocument();
    expect(screen.getByText('Как показать')).toBeInTheDocument();
    expect(screen.getByText('Плотный список')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Комфортный список' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&series=Stoic+Cycle&genre=philosophy&publication_year=1972&offset=20&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized&view=comfortable&preview=split&selected=item-1',
    );
    expect(screen.getByRole('link', { name: 'Библиография автора' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&series=Stoic+Cycle&genre=philosophy&publication_year=1972&offset=20&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized&preview=split&group=author&selected=item-1',
    );
    expect(screen.getByRole('link', { name: 'Обычный список' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&series=Stoic+Cycle&genre=philosophy&publication_year=1972&offset=20&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized&preview=split&group=list&selected=item-1',
    );
    expect(screen.getAllByText('Быстрый просмотр').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Панель справа' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&series=Stoic+Cycle&genre=philosophy&publication_year=1972&offset=20&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized&preview=split&selected=item-1',
    );
    expect(screen.getByRole('link', { name: 'Таблица' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&series=Stoic+Cycle&genre=philosophy&publication_year=1972&offset=20&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized&view=table&preview=split&selected=item-1',
    );

    const authorResultsHeadings = await screen.findAllByRole('heading', { name: 'Произведения автора: Marcus Example' });
    const catalogSection = authorResultsHeadings[1]?.closest('section');
    expect(catalogSection).not.toBeNull();
    expect(within(catalogSection as HTMLElement).getByText('по запросу «Stoic»')).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByText('плотный список')).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('heading', { name: 'Произведения автора: Marcus Example' })).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByText(/1 серий · 1 вне серий/i)).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getAllByText(/Stoic Cycle/).length).toBeGreaterThan(0);
    expect(within(catalogSection as HTMLElement).getByText(/1 · есть порядок серии/i)).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('heading', { name: 'Вне серий' })).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('heading', { name: 'Stoic Fiction' })).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('heading', { name: 'Stoic Essays' })).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getAllByText('Marcus Example')[0]).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByText(/321 стр\. · 512 КБ/i)).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getAllByText(/совпадение:/i).length).toBeGreaterThan(0);
    expect(within(catalogSection as HTMLElement).getByLabelText('Подробнее о группе Stoic Cycle')).toHaveAttribute(
      'title',
      'Книги внутри цикла показаны в порядке серии, чтобы проще выбрать, с чего читать.',
    );
    expect(within(catalogSection as HTMLElement).getByLabelText('Подробнее о группе Вне серий')).toHaveAttribute(
      'title',
      'Отдельные книги и документы автора без привязки к циклу.',
    );
    expect(within(catalogSection as HTMLElement).getByText('Раскрыто 1 из 1 серий')).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByLabelText('Подробнее об управлении сериями')).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('button', { name: 'Раскрыть все серии' })).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('button', { name: 'Свернуть все серии' })).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getAllByText('Читать').length).toBeGreaterThan(0);
    expect(document.querySelector('.catalog-bibliography-disclosure[open]')).not.toBeNull();

    const sidebar = (await screen.findByText('Сузить выдачу')).closest('aside');
    expect(sidebar).not.toBeNull();
    expect(within(sidebar as HTMLElement).queryByText('Тип материала')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByText('Текстовый слой')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByText('Качество метаданных')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByText('Сначала выберите')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByText('Автор')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByText('Серия')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByText('Год издания')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByText('Жанр')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByText('Язык')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByText('Формат файла')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByText('Потом уточните')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByLabelText('Подробнее об основном выборе')).toHaveAttribute(
      'title',
      'Автор и серия применяются автоматически после короткой паузы. Жанр, год, язык и формат работают ниже как уточнения по уже выбранной выдаче.',
    );
    expect(within(sidebar as HTMLElement).getByLabelText('Подробнее об уточнениях')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByLabelText('Подробнее об уточнении по авторам')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByLabelText('Подробнее об уточнении по сериям')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /Stoic Cycle · 8/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /Roman School · 3/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /philosophy · 11/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /ethics · 5/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /1975 · 4/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /ru · 6/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /epub · 4/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /Marcus Example · 12/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /Seneca Example · 5/i })).toBeInTheDocument();
    const seriesFilterInput = within(sidebar as HTMLElement).getByRole('textbox', { name: 'Серия' });
    fireEvent.change(seriesFilterInput, { target: { value: 'roman' } });
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /Roman School · 3/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /Stoic Cycle · 8/i })).toBeInTheDocument();
    fireEvent.change(seriesFilterInput, { target: { value: '' } });
    expect(within(sidebar as HTMLElement).queryByText('Поле серии пустое — список циклов пока скрыт.')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /Stoic Cycle · 8/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByRole('link', { name: /Roman School · 3/i })).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByPlaceholderText('Фильтр внутри жанров')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByPlaceholderText('Фильтр внутри языков')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByPlaceholderText('Фильтр внутри форматов')).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByLabelText('Подробнее об уточнении по жанрам')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByLabelText('Подробнее об уточнении по годам')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByLabelText('Подробнее об уточнении по языкам')).toBeInTheDocument();
    expect(within(sidebar as HTMLElement).getByLabelText('Подробнее об уточнении по форматам')).toBeInTheDocument();

    const previewHeading = await screen.findByRole('heading', { name: 'Быстрый просмотр' });
    const previewSection = previewHeading.closest('aside');
    expect(previewSection).not.toBeNull();
    expect(within(previewSection as HTMLElement).getByRole('heading', { name: 'Быстрый просмотр' })).toBeInTheDocument();
    expect(within(previewSection as HTMLElement).getByText('Marcus Example')).toBeInTheDocument();
    expect(within(previewSection as HTMLElement).queryByText('Чтение доступно')).not.toBeInTheDocument();
    expect(within(previewSection as HTMLElement).queryByLabelText('Подробнее о режиме чтения')).not.toBeInTheDocument();
    expect(
      within(previewSection as HTMLElement).getByText(
        (_content, node) =>
          node?.tagName.toLowerCase() === 'strong' && node.textContent?.trim() === '4 200 знаков • fb2-body',
      ),
    ).toBeInTheDocument();
    expect(within(previewSection as HTMLElement).getByLabelText('Подробнее о быстром просмотре')).toHaveAttribute(
      'title',
      'Здесь можно быстро проверить запись, не уходя со страницы результатов.',
    );
    expect(within(previewSection as HTMLElement).getByLabelText('Подробнее о состоянии текста')).toBeInTheDocument();
    expect(within(previewSection as HTMLElement).getByLabelText('Подробнее о поиске в каталоге')).toBeInTheDocument();
    expect(within(previewSection as HTMLElement).getByRole('link', { name: 'Закрыть просмотр' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&series=Stoic+Cycle&genre=philosophy&publication_year=1972&offset=20&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized',
    );

    const pagination = screen.getByRole('navigation', { name: 'Пагинация каталога' });
    expect(
      within(pagination).getByText('Страница 2 из 3 · всего 45 записей'),
    ).toBeInTheDocument();
    expect(within(pagination).getByRole('link', { name: 'Назад' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&series=Stoic+Cycle&genre=philosophy&publication_year=1972&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized&preview=split',
    );
    expect(within(pagination).getByRole('link', { name: 'Дальше' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&series=Stoic+Cycle&genre=philosophy&publication_year=1972&offset=40&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized&preview=split',
    );
  });

  it('skips semantic lookup when the keyword query is empty', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Catalog Only',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: null,
          summary: 'Обычный каталог без постоянного preview.',
          has_text: false,
          has_cover: false,
          metadata_quality: 'raw',
          contributors: [],
          genres: [],
          keywords: [],
          series_name: null,
          series_position: null,
          primary_file: null,
          cover_url: null,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
      facets: buildFacets(),
    });
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Catalog Only',
      search_scope: 'catalog-metadata',
      summary: 'Обычный каталог без постоянного preview.',
      annotation: null,
      description: null,
      metadata_quality: 'raw',
      contributors: [],
      genres: [],
      keywords: [],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: false,
      reader_status: 'pending',
      char_count: 0,
      extraction_method: null,
      text_storage_strategy: 'metadata-plus-runtime',
    });

    await act(async () => {
      render(await CatalogPage({ searchParams: Promise.resolve({}) }));
    });

    expect(await screen.findByText('1 записей в библиотеке')).toBeInTheDocument();
    expect((await screen.findAllByRole('heading', { name: 'Каталог библиотеки' })).length).toBeGreaterThan(0);
    expect(await screen.findByText('мрачная короткая фантастика')).toBeInTheDocument();
    expect(screen.queryByText('Плотный рабочий results view')).not.toBeInTheDocument();
    expect(screen.queryByText('Где именно ищет каталог')).not.toBeInTheDocument();
    expect(screen.queryByText('Быстрый просмотр')).not.toBeInTheDocument();
  });

  it('switches to comfortable list mode through url state', async () => {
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
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Calmer Catalog',
      search_scope: 'catalog-metadata',
      summary: 'Более спокойный режим для вдумчивого просмотра выдачи.',
      annotation: null,
      description: null,
      metadata_quality: 'verified',
      contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
      genres: ['essay'],
      keywords: ['slow reading'],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: true,
      reader_status: 'ready',
      char_count: 3000,
      extraction_method: 'fb2-body',
      text_storage_strategy: 'metadata-plus-runtime',
    });

    await act(async () => {
      render(
        await CatalogPage({
          searchParams: Promise.resolve({ q: 'Calmer', author: 'Quiet Author', view: 'comfortable', preview: 'split', selected: 'item-1' }),
        }),
      );
    });

    expect((await screen.findAllByText('комфортный список')).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Плотный список' })).toHaveAttribute('href', '/catalog?q=Calmer&author=Quiet+Author&preview=split&selected=item-1');
    expect(document.querySelector('.catalog-bibliography-row-comfortable')).not.toBeNull();
    expect(await screen.findByRole('heading', { name: 'Quiet Cycle' })).toBeInTheDocument();
  });

  it('lets author results fall back to the normal list through url state', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Quiet Series One',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: 1999,
          summary: 'Первая книга серии в обычном списке.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
          genres: ['essay'],
          keywords: ['series'],
          series_name: 'Quiet Cycle',
          series_position: 1,
          primary_file: {
            id: 'file-1',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
        {
          id: 'item-2',
          content_type: 'book',
          title: 'Quiet Standalone',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: 2001,
          summary: 'Отдельная книга автора в сплошном списке.',
          has_text: false,
          has_cover: false,
          metadata_quality: 'normalized',
          contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
          genres: ['essay'],
          keywords: ['standalone'],
          series_name: null,
          series_position: null,
          primary_file: {
            id: 'file-2',
            media_format: 'epub',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
      ],
      total: 2,
      limit: 20,
      offset: 0,
      facets: buildFacets({
        authors: [{ value: 'quiet author', label: 'Quiet Author', count: 2 }],
      }),
    });
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Quiet Series One',
      search_scope: 'catalog-metadata',
      summary: 'Первая книга серии в обычном списке.',
      annotation: null,
      description: null,
      metadata_quality: 'verified',
      contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
      genres: ['essay'],
      keywords: ['series'],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: true,
      reader_status: 'ready',
      char_count: 3000,
      extraction_method: 'fb2-body',
      text_storage_strategy: 'metadata-plus-runtime',
    });

    await act(async () => {
      render(
        await CatalogPage({
          searchParams: Promise.resolve({
            q: 'Quiet',
            author: 'Quiet Author',
            group: 'list',
            preview: 'split',
            selected: 'item-1',
          }),
        }),
      );
    });

    expect(await screen.findByRole('heading', { name: 'Результаты автора: Quiet Author' })).toBeInTheDocument();
    expect(document.querySelector('.catalog-compact-list')).not.toBeNull();
    expect(document.querySelector('.catalog-bibliography-list')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Вне серий' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Библиография автора' })).toHaveAttribute(
      'href',
      '/catalog?q=Quiet&author=Quiet+Author&preview=split&group=author&selected=item-1',
    );
    expect(screen.getByRole('link', { name: 'Обычный список' })).toHaveAttribute(
      'href',
      '/catalog?q=Quiet&author=Quiet+Author&preview=split&group=list&selected=item-1',
    );
  });

  it('persists expanded series state for author bibliography between remounts', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Series Alpha I',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: 1999,
          summary: 'Первая книга первой серии.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
          genres: ['essay'],
          keywords: ['alpha'],
          series_name: 'Series Alpha',
          series_position: 1,
          primary_file: {
            id: 'file-1',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
        {
          id: 'item-2',
          content_type: 'book',
          title: 'Series Beta I',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: 2001,
          summary: 'Первая книга второй серии.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'normalized',
          contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
          genres: ['essay'],
          keywords: ['beta'],
          series_name: 'Series Beta',
          series_position: 1,
          primary_file: {
            id: 'file-2',
            media_format: 'epub',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
      ],
      total: 2,
      limit: 20,
      offset: 0,
      facets: buildFacets({
        authors: [{ value: 'quiet author', label: 'Quiet Author', count: 2 }],
      }),
    });
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Series Alpha I',
      search_scope: 'catalog-metadata',
      summary: 'Первая книга первой серии.',
      annotation: null,
      description: null,
      metadata_quality: 'verified',
      contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
      genres: ['essay'],
      keywords: ['alpha'],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: true,
      reader_status: 'ready',
      char_count: 3000,
      extraction_method: 'fb2-body',
      text_storage_strategy: 'metadata-plus-runtime',
    });

    const firstRender = render(
      await CatalogPage({
        searchParams: Promise.resolve({ q: 'Series', author: 'Quiet Author' }),
      }),
    );

    const betaToggle = await screen.findByLabelText('Переключить серию Series Beta');
    const betaDetails = betaToggle.closest('details');
    expect(betaDetails).not.toBeNull();
    expect(betaDetails?.hasAttribute('open')).toBe(false);

    fireEvent.click(betaToggle);
    await waitFor(() => {
      expect(betaDetails?.hasAttribute('open')).toBe(true);
    });

    firstRender.unmount();

    render(
      await CatalogPage({
        searchParams: Promise.resolve({ q: 'Series', author: 'Quiet Author' }),
      }),
    );

    const persistedBetaToggle = await screen.findByLabelText('Переключить серию Series Beta');
    const persistedBetaDetails = persistedBetaToggle.closest('details');
    expect(persistedBetaDetails).not.toBeNull();
    await waitFor(() => {
      expect(persistedBetaDetails?.hasAttribute('open')).toBe(true);
    });
  });

  it('expands and collapses all author series on demand', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Series Alpha I',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: 1999,
          summary: 'Первая книга первой серии.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
          genres: ['essay'],
          keywords: ['alpha'],
          series_name: 'Series Alpha',
          series_position: 1,
          primary_file: {
            id: 'file-1',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
        {
          id: 'item-2',
          content_type: 'book',
          title: 'Series Beta I',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: 2001,
          summary: 'Первая книга второй серии.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'normalized',
          contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
          genres: ['essay'],
          keywords: ['beta'],
          series_name: 'Series Beta',
          series_position: 1,
          primary_file: {
            id: 'file-2',
            media_format: 'epub',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
        {
          id: 'item-3',
          content_type: 'book',
          title: 'Quiet Standalone',
          search_scope: 'catalog-metadata',
          language: 'ru',
          publication_year: 2002,
          summary: 'Вне серий.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'normalized',
          contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
          genres: ['essay'],
          keywords: ['standalone'],
          series_name: null,
          series_position: null,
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
      facets: buildFacets({
        authors: [{ value: 'quiet author', label: 'Quiet Author', count: 3 }],
      }),
    });
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Series Alpha I',
      search_scope: 'catalog-metadata',
      summary: 'Первая книга первой серии.',
      annotation: null,
      description: null,
      metadata_quality: 'verified',
      contributors: [{ person_id: 'person-1', display_name: 'Quiet Author', role: 'author' }],
      genres: ['essay'],
      keywords: ['alpha'],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: true,
      reader_status: 'ready',
      char_count: 3000,
      extraction_method: 'fb2-body',
      text_storage_strategy: 'metadata-plus-runtime',
    });

    await act(async () => {
      render(
        await CatalogPage({
          searchParams: Promise.resolve({ q: 'Quiet', author: 'Quiet Author' }),
        }),
      );
    });

    const alphaToggle = await screen.findByLabelText('Переключить серию Series Alpha');
    const betaToggle = await screen.findByLabelText('Переключить серию Series Beta');
    const alphaDetails = alphaToggle.closest('details');
    const betaDetails = betaToggle.closest('details');

    expect(alphaDetails?.hasAttribute('open')).toBe(true);
    expect(betaDetails?.hasAttribute('open')).toBe(false);
    expect(screen.getByText('Раскрыто 1 из 2 серий')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Раскрыть все серии' }));

    await waitFor(() => {
      expect(alphaDetails?.hasAttribute('open')).toBe(true);
      expect(betaDetails?.hasAttribute('open')).toBe(true);
    });
    expect(screen.getByText('Раскрыто 2 из 2 серий')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Свернуть все серии' }));

    await waitFor(() => {
      expect(alphaDetails?.hasAttribute('open')).toBe(false);
      expect(betaDetails?.hasAttribute('open')).toBe(false);
    });
    expect(screen.getByText('Раскрыто 0 из 2 серий')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Вне серий' })).toBeInTheDocument();
  });

  it('renders a real table view through url state', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Tabular Stoic Fiction',
          search_scope: 'catalog-metadata',
          language: 'en',
          publication_year: 1972,
          summary: 'Сравниваем записи уже в табличном формате.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [{ person_id: 'person-1', display_name: 'Marcus Example', role: 'author' }],
          genres: ['philosophy'],
          keywords: ['stoic'],
          series_name: 'Stoic Cycle',
          series_position: 1,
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
        authors: [{ value: 'marcus example', label: 'Marcus Example', count: 1 }],
      }),
    });
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Tabular Stoic Fiction',
      search_scope: 'catalog-metadata',
      summary: 'Сравниваем записи уже в табличном формате.',
      annotation: null,
      description: null,
      metadata_quality: 'verified',
      contributors: [{ person_id: 'person-1', display_name: 'Marcus Example', role: 'author' }],
      genres: ['philosophy'],
      keywords: ['stoic'],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: true,
      reader_status: 'ready',
      char_count: 4000,
      extraction_method: 'fb2-body',
      text_storage_strategy: 'metadata-plus-runtime',
    });

    await act(async () => {
      render(
        await CatalogPage({
          searchParams: Promise.resolve({ q: 'Stoic', view: 'table', preview: 'split', selected: 'item-1' }),
        }),
      );
    });

    expect(await screen.findByRole('heading', { name: 'Результаты каталога' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Название' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Авторы' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Совпадение' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'Tabular Stoic Fiction' }).length).toBeGreaterThan(0);
    expect(screen.getByText(/совпадение:/i)).toBeInTheDocument();
    expect(document.querySelector('.catalog-table')).not.toBeNull();
    expect(screen.queryByText('Табличный режим будет следующим этапом')).not.toBeInTheDocument();
  });
});