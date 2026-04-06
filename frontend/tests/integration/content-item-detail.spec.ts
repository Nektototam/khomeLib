import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const {
  getContentItemDetail,
  getContentItemFiles,
  getContentItemTextStatus,
  getCurrentSessionUser,
} = vi.hoisted(() => ({
  getContentItemDetail: vi.fn(),
  getContentItemFiles: vi.fn(),
  getContentItemTextStatus: vi.fn(),
  getCurrentSessionUser: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  getContentItemDetail,
  getContentItemFiles,
  getContentItemTextStatus,
}));

vi.mock('@/lib/server/session', () => ({
  getCurrentSessionUser,
}));

import ContentItemPage from '@/app/items/[id]/page';

describe('content item detail smoke flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
  });

  it('renders detail metadata and available download links', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    getCurrentSessionUser.mockResolvedValue(null);

    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Roadside Picnic',
      search_scope: 'catalog-metadata',
      summary: 'Тихая и тревожная классика научной фантастики.',
      annotation: 'Путешествия в Зону меняют человека.',
      description: null,
      metadata_quality: 'verified',
      contributors: [],
      genres: ['science-fiction'],
      keywords: ['zone'],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([
      {
        id: 'file-1',
        storage_root_id: 'root-1',
        file_name: 'roadside-picnic.fb2',
        media_format: 'fb2',
        mime_type: 'application/x-fictionbook+xml',
        is_primary: true,
        is_available: true,
      },
    ]);
    getContentItemTextStatus.mockResolvedValue({
      content_item_id: 'item-1',
      has_text: true,
      reader_status: 'ready',
      char_count: 2000,
      extraction_method: 'fb2-body',
      text_storage_strategy: 'metadata-plus-runtime',
    });

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(screen.getByRole('heading', { name: 'Roadside Picnic' })).toBeInTheDocument();
    expect(screen.getAllByText('Тихая и тревожная классика научной фантастики.').length).toBeGreaterThan(0);
    expect(screen.getByText('Путешествия в Зону меняют человека.')).toBeInTheDocument();
    expect(screen.getByText('catalog-metadata')).toBeInTheDocument();
    expect(screen.getByText('roadside-picnic.fb2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Скачать' })).toHaveAttribute(
      'href',
      'http://127.0.0.1:8000/api/v1/content-files/file-1/download',
    );
  });
});