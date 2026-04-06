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

function hasTextContent(fragment: string) {
  return (_content: string, node: Element | null) => {
    if (!node || node.tagName.toLowerCase() !== 'p') {
      return false;
    }

    return node.textContent?.trim() === fragment;
  };
}

async function renderDetailWithStatus(status: {
  has_text: boolean;
  reader_status: 'ready' | 'pending' | 'unavailable';
  char_count: number;
  extraction_method: string | null;
  text_storage_strategy: 'metadata-plus-runtime';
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
      reader_status: 'ready',
      char_count: 12000,
      extraction_method: 'fb2-body',
      text_storage_strategy: 'metadata-plus-runtime',
    });

    expect(screen.getByText('Чтение и личная библиотека')).toBeInTheDocument();
    expect(screen.getByText('Можно открыть')).toBeInTheDocument();
    expect(screen.getByText(hasTextContent('Текст: 12 000 знаков • fb2-body'))).toBeInTheDocument();
    expect(screen.queryByText('metadata-only text pipeline')).not.toBeInTheDocument();
    expect(screen.queryByText('metadata-only')).not.toBeInTheDocument();
    expect(screen.queryByText('Reader')).not.toBeInTheDocument();
  });

  it('shows pending text state on the detail page', async () => {
    await renderDetailWithStatus({
      has_text: false,
      reader_status: 'pending',
      char_count: 0,
      extraction_method: null,
      text_storage_strategy: 'metadata-plus-runtime',
    });

    expect(screen.getByText('Подготовка ещё идёт')).toBeInTheDocument();
    expect(screen.queryByText(/Текст:/)).not.toBeInTheDocument();
    expect(screen.queryByText('metadata-only')).not.toBeInTheDocument();
  });

  it('shows ready state whenever text is already available', async () => {
    await renderDetailWithStatus({
      has_text: true,
      reader_status: 'ready',
      char_count: 517000,
      extraction_method: 'txt-plain',
      text_storage_strategy: 'metadata-plus-runtime',
    });

    expect(screen.getByText('Можно открыть')).toBeInTheDocument();
    expect(screen.getByText('Книгу уже можно читать через личную копию или runtime-reader.')).toBeInTheDocument();
    expect(screen.getByText(hasTextContent('Текст: 517 000 знаков • txt-plain'))).toBeInTheDocument();
  });
});