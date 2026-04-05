import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { getContentItemDetail, getContentItemFiles, getContentItemTextStatus } = vi.hoisted(() => ({
  getContentItemDetail: vi.fn(),
  getContentItemFiles: vi.fn(),
  getContentItemTextStatus: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  getContentItemDetail,
  getContentItemFiles,
  getContentItemTextStatus,
}));

import ContentItemPage from '@/app/items/[id]/page';

async function renderDetailWithStatus(status: {
  has_text: boolean;
  prepared_segment_count: number;
  chunk_count: number;
  embedding_status: 'not-indexed' | 'pending' | 'ready' | 'error' | 'partial';
  text_storage_strategy: 'metadata-only';
}) {
  getContentItemDetail.mockResolvedValue({
    id: 'item-1',
    content_type: 'document',
    title: 'Stoicism Notes',
    summary: 'Практики стоицизма.',
    annotation: null,
    description: null,
    metadata_quality: 'normalized',
    contributors: [],
    genres: [],
    tags: [],
    book_details: null,
    document_details: null,
    files: [],
  });
  getContentItemFiles.mockResolvedValue([]);
  getContentItemTextStatus.mockResolvedValue({
    content_item_id: 'item-1',
    ...status,
  });

  render(
    await ContentItemPage({
      params: Promise.resolve({ id: 'item-1' }),
    }),
  );
}

describe('content item text readiness', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows ready text state on the detail page', async () => {
    await renderDetailWithStatus({
      has_text: true,
      prepared_segment_count: 12,
      chunk_count: 12,
      embedding_status: 'ready',
      text_storage_strategy: 'metadata-only',
    });

    expect(screen.getByText('Подготовка текста для reader и AI')).toBeInTheDocument();
    expect(screen.getByText('Метаданные текста готовы')).toBeInTheDocument();
    expect(screen.getByText('доступен')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('metadata-only')).toBeInTheDocument();
  });

  it('shows pending text state on the detail page', async () => {
    await renderDetailWithStatus({
      has_text: false,
      prepared_segment_count: 0,
      chunk_count: 0,
      embedding_status: 'pending',
      text_storage_strategy: 'metadata-only',
    });

    expect(screen.getByText('Подготовка продолжается')).toBeInTheDocument();
    expect(screen.getByText('пока нет')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('metadata-only')).toBeInTheDocument();
  });
});