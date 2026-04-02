import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listContentItems, searchSemanticContent } = vi.hoisted(() => ({
  listContentItems: vi.fn(),
  searchSemanticContent: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  listContentItems,
  searchSemanticContent,
}));

import CatalogPage from '@/app/page';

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
          primary_file: {
            id: 'file-1',
            media_format: 'fb2',
            storage_root_id: 'root-1',
          },
          cover_url: null,
        },
        {
          id: 'item-2',
          content_type: 'document',
          title: 'Stoicism Notes',
          language: 'en',
          publication_year: null,
          summary: 'Практики стоицизма.',
          has_text: true,
          has_cover: false,
          metadata_quality: 'verified',
          primary_file: {
            id: 'file-2',
            media_format: 'txt',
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

    render(
      await CatalogPage({
        searchParams: Promise.resolve({ q: 'Stoic', limit: '20', offset: '20' }),
      }),
    );

    expect(listContentItems).toHaveBeenCalledWith({ q: 'Stoic', limit: 20, offset: 20 });
    expect(searchSemanticContent).toHaveBeenCalledWith({ query: 'Stoic', limit: 4 });
    expect(screen.getByDisplayValue('Stoic')).toBeInTheDocument();
    expect(screen.getByText('semantic preview')).toBeInTheDocument();
    expect(screen.getByText('1 смысловых совпадений')).toBeInTheDocument();
    expect(screen.getByText('score 0.9412')).toBeInTheDocument();

    const semanticSection = screen.getByText('semantic preview').closest('section');
    expect(semanticSection).not.toBeNull();
    expect(within(semanticSection as HTMLElement).getByText('query: Stoic')).toBeInTheDocument();
    expect(within(semanticSection as HTMLElement).getByRole('heading', { name: 'Stoic Fiction' })).toBeInTheDocument();

    const catalogSection = screen.getByText('catalog').closest('section');
    expect(catalogSection).not.toBeNull();
    expect(within(catalogSection as HTMLElement).getByText('query: Stoic')).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('heading', { name: 'Stoic Fiction' })).toBeInTheDocument();
    expect(within(catalogSection as HTMLElement).getByRole('heading', { name: 'Stoicism Notes' })).toBeInTheDocument();

    const pagination = screen.getByRole('navigation', { name: 'Пагинация каталога' });
    expect(
      within(pagination).getByText('Страница 2 из 3 · всего 45 записей'),
    ).toBeInTheDocument();
    expect(within(pagination).getByRole('link', { name: 'Назад' })).toHaveAttribute(
      'href',
      '/?q=Stoic',
    );
    expect(within(pagination).getByRole('link', { name: 'Дальше' })).toHaveAttribute(
      'href',
      '/?q=Stoic&offset=40',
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
          primary_file: null,
          cover_url: null,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });

    render(await CatalogPage({ searchParams: Promise.resolve({}) }));

    expect(searchSemanticContent).not.toHaveBeenCalled();
    expect(screen.queryByText('semantic preview')).not.toBeInTheDocument();
  });
});