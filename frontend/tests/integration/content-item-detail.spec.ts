import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const {
  getContentItemDetail,
  getContentItemFiles,
  getPersonalCopy,
  getCurrentSessionUser,
} = vi.hoisted(() => ({
  getContentItemDetail: vi.fn(),
  getContentItemFiles: vi.fn(),
  getPersonalCopy: vi.fn(),
  getCurrentSessionUser: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  getContentItemDetail,
  getContentItemFiles,
}));

vi.mock('@/lib/server/personalization', () => ({
  getPersonalCopy,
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
    getCurrentSessionUser.mockResolvedValue({
      id: 'user-1',
      email: 'reader@example.com',
      role: 'reader',
      display_name: 'Reader',
    });
    getPersonalCopy.mockResolvedValue({
      content_item_id: 'item-1',
      source_file_id: 'file-1',
      storage_scope: 'user-library',
      availability_status: 'ready',
      can_search_full_text: true,
      char_count: 2000,
      stored_at: '2026-04-06T00:00:00Z',
      last_accessed_at: null,
    });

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
      file_size_bytes: 524288,
      page_count: 321,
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

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(screen.getByRole('heading', { name: 'Roadside Picnic' })).toBeInTheDocument();
    expect(screen.getAllByText('Тихая и тревожная классика научной фантастики.').length).toBeGreaterThan(0);
    expect(screen.getByText('Путешествия в Зону меняют человека.')).toBeInTheDocument();
    expect(screen.getByText('по метаданным')).toBeInTheDocument();
    expect(screen.getByText('321 стр. · 512 КБ')).toBeInTheDocument();
    expect(screen.getByText('roadside-picnic.fb2')).toBeInTheDocument();
    expect(screen.getByText('можно скачать')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'В личной библиотеке' })).toBeChecked();
    expect(screen.queryByText('Чтение и личная библиотека')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Скачать' })).toHaveAttribute(
      'href',
      'http://127.0.0.1:8000/api/v1/content-files/file-1/download',
    );
  });

  it('shows friendly waiting state for files without download yet', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    getCurrentSessionUser.mockResolvedValue(null);
    getPersonalCopy.mockResolvedValue(null);

    getContentItemDetail.mockResolvedValue({
      id: 'item-2',
      content_type: 'book',
      title: 'Archive Copy',
      search_scope: 'catalog-metadata',
      summary: null,
      annotation: null,
      description: null,
      metadata_quality: 'normalized',
      contributors: [],
      genres: [],
      keywords: [],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([
      {
        id: 'file-2',
        storage_root_id: 'root-1',
        file_name: 'archive-copy.fb2',
        media_format: 'fb2',
        mime_type: 'application/x-fictionbook+xml',
        is_primary: true,
        is_available: false,
      },
    ]);

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-2' }),
      }),
    );

    expect(
      screen.getByText('Запись уже есть в библиотеке. Можно открыть карточку, перейти к чтению или посмотреть файлы.'),
    ).toBeInTheDocument();
    expect(screen.getByText('скачивание появится позже')).toBeInTheDocument();
    expect(screen.getByText('Скачивание появится позже')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'В личной библиотеке' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Скачать' })).not.toBeInTheDocument();
  });
});