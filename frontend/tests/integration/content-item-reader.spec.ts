import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { getContentItemReader } = vi.hoisted(() => ({
  getContentItemReader: vi.fn(),
}));

vi.mock('@/lib/api/reader', () => ({
  getContentItemReader,
}));

import ContentItemReaderPage from '@/app/items/[id]/read/page';

describe('content item reader smoke flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('renders first chunk page for a text-capable item and forwards query params', async () => {
    getContentItemReader.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_file_id: 'file-1',
      source_format: 'fb2',
      has_text: true,
      content_text_id: 'text-1',
      content: null,
      chunks: [
        {
          chunk_index: 0,
          section_label: 'Chapter 1',
          chunk_text: 'The road to the zone was quiet.',
          char_start: 0,
          char_end: 30,
        },
        {
          chunk_index: 1,
          section_label: null,
          chunk_text: 'Red knew better than to trust the silence.',
          char_start: 32,
          char_end: 77,
        },
      ],
      total_chunks: 40,
      chunk_offset: 0,
      chunk_limit: 20,
      locator_seeds: [
        {
          chunk_index: 0,
          label: 'Chapter 1',
          char_start: 0,
          char_end: 30,
          locator: { chunkIndex: 0 },
        },
      ],
      chapters: [],
      status_message: null,
    });

    render(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
        searchParams: Promise.resolve({ chunk_offset: '0', chunk_limit: '20' }),
      }),
    );

    expect(getContentItemReader).toHaveBeenCalledWith('item-1', {
      chunkOffset: 0,
      chunkLimit: 20,
    });
    expect(screen.getByRole('heading', { name: 'Roadside Picnic' })).toBeInTheDocument();
    expect(screen.getByText('Reader готов')).toBeInTheDocument();
    expect(screen.getByText('The road to the zone was quiet.')).toBeInTheDocument();
    expect(screen.getByText('Red knew better than to trust the silence.')).toBeInTheDocument();
    expect(screen.getAllByText('Chapter 1')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Следующая страница →' })).toHaveAttribute(
      'href',
      '/items/item-1/read?chunk_offset=20&chunk_limit=20',
    );
  });

  it('renders fallback full-text content when chunks are absent', async () => {
    getContentItemReader.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Stoicism Notes',
      reader_type: 'plain-text',
      reader_status: 'fallback',
      source_file_id: 'file-1',
      source_format: 'pdf',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/plain',
        text: 'Control what you can control.',
        char_count: 29,
        language: 'en',
        extraction_method: 'pdf-text',
      },
      chunks: [],
      total_chunks: 0,
      chunk_offset: 0,
      chunk_limit: 20,
      locator_seeds: [],
      chapters: [],
      status_message: 'Используется базовое текстовое представление из persisted text layer.',
    });

    render(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(screen.getByText('Control what you can control.')).toBeInTheDocument();
    expect(screen.queryByText('Следующая страница →')).not.toBeInTheDocument();
  });

  it('renders empty chunk page state for past-the-end offsets', async () => {
    getContentItemReader.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_file_id: 'file-1',
      source_format: 'fb2',
      has_text: true,
      content_text_id: 'text-1',
      content: null,
      chunks: [],
      total_chunks: 40,
      chunk_offset: 99,
      chunk_limit: 20,
      locator_seeds: [],
      chapters: [],
      status_message: null,
    });

    render(
      await ContentItemReaderPage({
        params: Promise.resolve({ id: 'item-1' }),
        searchParams: Promise.resolve({ chunk_offset: '99', chunk_limit: '20' }),
      }),
    );

    expect(screen.getByText('На этой странице больше нет подготовленных фрагментов.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Предыдущая страница' })).toHaveAttribute(
      'href',
      '/items/item-1/read?chunk_offset=79&chunk_limit=20',
    );
  });
});