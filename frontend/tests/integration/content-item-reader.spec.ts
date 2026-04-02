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
  });

  it('renders readable persisted text for a text-capable item', async () => {
    getContentItemReader.mockResolvedValue({
      content_item_id: 'item-1',
      title: 'Roadside Picnic',
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_file_id: 'file-1',
      source_format: 'fb2',
      has_text: true,
      content_text_id: 'text-1',
      content: {
        mime_type: 'text/plain',
        text: 'The road to the zone was quiet.\n\nRed knew better than to trust the silence.',
        char_count: 78,
        language: 'en',
        extraction_method: 'fb2-body',
      },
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
      }),
    );

    expect(screen.getByRole('heading', { name: 'Roadside Picnic' })).toBeInTheDocument();
    expect(screen.getByText('Reader готов')).toBeInTheDocument();
    expect(screen.getByText('The road to the zone was quiet.')).toBeInTheDocument();
    expect(screen.getByText('Red knew better than to trust the silence.')).toBeInTheDocument();
    expect(screen.getByText('Chapter 1')).toBeInTheDocument();
  });
});