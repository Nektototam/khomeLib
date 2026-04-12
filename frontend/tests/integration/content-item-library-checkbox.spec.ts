import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { addPersonalCopy, deletePersonalCopy } = vi.hoisted(() => ({
  addPersonalCopy: vi.fn(),
  deletePersonalCopy: vi.fn(),
}));

vi.mock('@/lib/api/personalization', () => ({
  addPersonalCopy,
  deletePersonalCopy,
}));

import { ContentItemLibraryCheckbox } from '@/components/catalog/content-item-library-checkbox';

describe('content item library checkbox', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows checked state when the book is already in personal library', () => {
    render(
      React.createElement(ContentItemLibraryCheckbox, {
        contentItemId: 'item-1',
        isAuthenticated: true,
        personalCopy: {
          content_item_id: 'item-1',
          source_file_id: 'file-1',
          storage_scope: 'user-library',
          availability_status: 'ready',
          can_search_full_text: true,
          char_count: 12345,
          stored_at: '2026-04-06T00:00:00Z',
          last_accessed_at: null,
        },
      }),
    );

    expect(screen.getByRole('checkbox', { name: 'В личной библиотеке' })).toBeChecked();
  });

  it('adds a book to personal library when the checkbox is enabled', async () => {
    addPersonalCopy.mockResolvedValue({
      content_item_id: 'item-2',
      source_file_id: 'file-2',
      storage_scope: 'user-library',
      availability_status: 'ready',
      can_search_full_text: true,
      char_count: 54321,
      stored_at: '2026-04-06T00:00:00Z',
      last_accessed_at: null,
    });

    render(
      React.createElement(ContentItemLibraryCheckbox, {
        contentItemId: 'item-2',
        isAuthenticated: true,
        personalCopy: null,
      }),
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'В личной библиотеке' }));

    await waitFor(() => {
      expect(addPersonalCopy).toHaveBeenCalledWith('item-2');
      expect(screen.getByRole('checkbox', { name: 'В личной библиотеке' })).toBeChecked();
    });
  });

  it('removes a book from personal library when the checkbox is disabled', async () => {
    deletePersonalCopy.mockResolvedValue(undefined);

    render(
      React.createElement(ContentItemLibraryCheckbox, {
        contentItemId: 'item-3',
        isAuthenticated: true,
        personalCopy: {
          content_item_id: 'item-3',
          source_file_id: 'file-3',
          storage_scope: 'user-library',
          availability_status: 'stale',
          can_search_full_text: true,
          char_count: 100,
          stored_at: '2026-04-06T00:00:00Z',
          last_accessed_at: null,
        },
      }),
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'В личной библиотеке' }));

    await waitFor(() => {
      expect(deletePersonalCopy).toHaveBeenCalledWith('item-3');
      expect(screen.getByRole('checkbox', { name: 'В личной библиотеке' })).not.toBeChecked();
    });
  });
});
