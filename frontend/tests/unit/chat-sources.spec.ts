import { describe, expect, it } from 'vitest';

import { buildChatSourceHref } from '@/lib/chat-sources';

describe('buildChatSourceHref', () => {
  it('links a metadata source to the catalog card', () => {
    expect(buildChatSourceHref({ content_item_id: 'book-1' })).toBe('/items/book-1');
  });

  it('opens the reader when a locator is present', () => {
    expect(
      buildChatSourceHref({
        content_item_id: 'book-1',
        locator: { segmentIndex: 4 },
      }),
    ).toBe(`/items/book-1/read?locator=${encodeURIComponent(JSON.stringify({ segmentIndex: 4 }))}`);
  });

  it('returns null when the source has no content item', () => {
    expect(buildChatSourceHref({ title: 'Unknown' } as { content_item_id?: string })).toBeNull();
  });
});
