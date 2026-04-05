import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listContentItems, searchSemanticContent, getContentItemDetail, getContentItemTextStatus } = vi.hoisted(() => ({
  listContentItems: vi.fn(),
  searchSemanticContent: vi.fn(),
  getContentItemDetail: vi.fn(),
  getContentItemTextStatus: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  listContentItems,
  searchSemanticContent,
  getContentItemDetail,
  getContentItemTextStatus,
}));

import CatalogPage from '@/app/catalog/page';

describe('catalog list smoke flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders list results, preserves search query, and builds pagination links', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Stoic Fiction',
          language: 'en',
          publication_year: 1972,
          summary: 'Роман с философским оттенком.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'normalized',
          contributors: [{ person_id: 'person-1', display_name: 'Marcus Example', role: 'author' }],
          series_name: 'Stoic Cycle',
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
          title: 'Stoic Fiction II',
          language: 'en',
          publication_year: 1975,
          summary: 'Продолжение стоического цикла.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          contributors: [{ person_id: 'person-1', display_name: 'Marcus Example', role: 'author' }],
          series_name: 'Stoic Cycle',
          series_position: 2,
          primary_file: {
            id: 'file-2',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
      ],
      total: 45,
      limit: 20,
      offset: 20,
    });
    searchSemanticContent.mockResolvedValue({
      query: 'Stoic',
      total: 1,
      items: [
        {
          content_item_id: 'item-1',
          title: 'Stoic Fiction',
          content_type: 'book',
          source_file_id: 'file-1',
          chunk_id: 'chunk-1',
          semantic_score: 0.9412,
          reason: 'Matched semantic similarity with title-aware reranking',
          snippet: 'Смыслово близкий фрагмент о стойкости и дисциплине.',
          locator: { chunkIndex: 7 },
        },
      ],
    });
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Stoic Fiction',
      summary: 'Роман с философским оттенком.',
      annotation: 'Аннотация о стойкости и дисциплине.',
      description: null,
      metadata_quality: 'normalized',
      contributors: [{ person_id: 'person-1', display_name: 'Marcus Example', role: 'author' }],
      genres: ['philosophy'],
      tags: ['stoic'],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: true,
      prepared_segment_count: 42,
      chunk_count: 42,
      embedding_status: 'ready',
      text_storage_strategy: 'metadata-only',
    });

    await act(async () => {
      render(
        await CatalogPage({
          searchParams: Promise.resolve({
            q: 'Stoic',
            author: 'Marcus Example',
            limit: '20',
            offset: '20',
            content_type: 'book',
            language: 'en',
            media_format: 'fb2',
            has_text: 'true',
            metadata_quality: 'normalized',
            selected: 'item-1',
          }),
        }),
      );
    });

    expect(listContentItems).toHaveBeenCalledWith({
      q: 'Stoic',
      author: 'Marcus Example',
      contentType: 'book',
      language: 'en',
      mediaFormat: 'fb2',
      hasText: true,
      metadataQuality: 'normalized',
      limit: 20,
      offset: 20,
    });
    expect(searchSemanticContent).toHaveBeenCalledWith({ query: 'Stoic', limit: 4 });
    expect(screen.getByRole('searchbox', { name: 'Поиск по локальной библиотеке' })).toHaveValue('Stoic');
    expect(screen.getByDisplayValue('Marcus Example')).toBeInTheDocument();
    expect(screen.getByText('45 записей в выдаче')).toBeInTheDocument();
    expect(screen.getByDisplayValue('en')).toBeInTheDocument();
    expect(screen.getByDisplayValue('fb2')).toBeInTheDocument();
    expect(await screen.findByText('Тип: Книга')).toBeInTheDocument();
    expect(await screen.findByText('Текст: Готов к чтению')).toBeInTheDocument();
    expect(await screen.findByText('semantic assist')).toBeInTheDocument();
    expect(await screen.findByText('1 совпадений')).toBeInTheDocument();
    expect(await screen.findByText('semantic score 0.941')).toBeInTheDocument();

    const semanticSection = (await screen.findByText('semantic assist')).closest('section');
    expect(semanticSection).not.toBeNull();
    expect(within(semanticSection as HTMLElement).getByText(/запросу «Stoic»/)).toBeInTheDocument();
    expect(within(semanticSection as HTMLElement).getByRole('heading', { name: 'Stoic Fiction' })).toBeInTheDocument();

    const catalogSection = (await screen.findByText('catalog explorer')).closest('section');
    expect(catalogSection).not.toBeNull();
    expect(within(catalogSection as HTMLElement).getByText('по запросу «Stoic»')).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByText('Stoic Cycle')).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('heading', { name: 'Stoic Fiction' })).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('heading', { name: 'Stoic Fiction II' })).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getAllByText('Marcus Example')[0]).toBeInTheDocument();

    const previewSection = (await screen.findByText('Быстрый просмотр')).closest('aside');
    expect(previewSection).not.toBeNull();
    expect(within(previewSection as HTMLElement).getByText('Быстрый просмотр')).toBeInTheDocument();
    expect(within(previewSection as HTMLElement).getByText('Marcus Example')).toBeInTheDocument();
    expect(within(previewSection as HTMLElement).getByText('Чтение доступно')).toBeInTheDocument();
    expect(within(previewSection as HTMLElement).getByText('42 опорных мест')).toBeInTheDocument();

    const pagination = screen.getByRole('navigation', { name: 'Пагинация каталога' });
    expect(
      within(pagination).getByText('Страница 2 из 3 · всего 45 записей'),
    ).toBeInTheDocument();
    expect(within(pagination).getByRole('link', { name: 'Назад' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized',
    );
    expect(within(pagination).getByRole('link', { name: 'Дальше' })).toHaveAttribute(
      'href',
      '/catalog?q=Stoic&author=Marcus+Example&offset=40&content_type=book&language=en&media_format=fb2&has_text=true&metadata_quality=normalized',
    );
  });

  it('skips semantic lookup when the keyword query is empty', async () => {
    listContentItems.mockResolvedValue({
      items: [
        {
          id: 'item-1',
          content_type: 'book',
          title: 'Catalog Only',
          language: 'ru',
          publication_year: null,
          summary: 'Обычный каталог без semantic preview.',
          has_text: false,
          has_cover: false,
          metadata_quality: 'raw',
          contributors: [],
          series_name: null,
          series_position: null,
          primary_file: null,
          cover_url: null,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Catalog Only',
      summary: 'Обычный каталог без semantic preview.',
      annotation: null,
      description: null,
      metadata_quality: 'raw',
      contributors: [],
      genres: [],
      tags: [],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: false,
      prepared_segment_count: 0,
      chunk_count: 0,
      embedding_status: 'not-indexed',
      text_storage_strategy: 'metadata-only',
    });

    await act(async () => {
      render(await CatalogPage({ searchParams: Promise.resolve({}) }));
    });

    expect(searchSemanticContent).not.toHaveBeenCalled();
    expect(await screen.findByText('1 записей в корпусе')).toBeInTheDocument();
    expect(await screen.findByText('catalog explorer')).toBeInTheDocument();
    expect(screen.queryByText('semantic assist')).not.toBeInTheDocument();
  });
});