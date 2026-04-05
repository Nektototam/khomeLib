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

async function renderDetailWithStatus(status: {
  has_text: boolean;
  prepared_segment_count: number;
  chunk_count: number;
  embedding_status: 'not-indexed' | 'pending' | 'ready' | 'error' | 'partial';
  text_storage_strategy: 'metadata-only';
}) {
  getCurrentSessionUser.mockResolvedValue(null);
  getContentItemDetail.mockResolvedValue({
    id: 'item-1',
    content_type: 'document',
    title: 'Stoicism Notes',
    search_scope: 'catalog-metadata',
    summary: 'Практики стоицизма.',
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

    expect(screen.getByText('Чтение и личная библиотека')).toBeInTheDocument();
    expect(screen.getByText('Можно открыть')).toBeInTheDocument();
    expect(screen.getByText('Навигация по тексту: 12 опорных мест')).toBeInTheDocument();
    expect(screen.queryByText('metadata-only text pipeline')).not.toBeInTheDocument();
    expect(screen.queryByText('metadata-only')).not.toBeInTheDocument();
    expect(screen.queryByText('Reader')).not.toBeInTheDocument();
  });

  it('shows pending text state on the detail page', async () => {
    await renderDetailWithStatus({
      has_text: false,
      prepared_segment_count: 0,
      chunk_count: 0,
      embedding_status: 'pending',
      text_storage_strategy: 'metadata-only',
    });

    expect(screen.getByText('Подготовка ещё идёт')).toBeInTheDocument();
    expect(screen.queryByText(/Навигация по тексту:/)).not.toBeInTheDocument();
    expect(screen.queryByText('metadata-only')).not.toBeInTheDocument();
  });

  it('does not conflict when reader is already available during pending enrichment', async () => {
    await renderDetailWithStatus({
      has_text: true,
      prepared_segment_count: 517,
      chunk_count: 517,
      embedding_status: 'pending',
      text_storage_strategy: 'metadata-only',
    });

    expect(screen.getByText('Можно открыть')).toBeInTheDocument();
    expect(screen.getByText('Книгу уже можно читать. Навигация по тексту и подсказки станут точнее чуть позже.')).toBeInTheDocument();
    expect(screen.getByText('Навигация по тексту: 517 опорных мест')).toBeInTheDocument();
  });
});