import { describe, expect, it } from 'vitest';

import { buildNoteHref, buildNoteLocatorFromSelection } from '@/components/reader/reader-notes';
import type { NoteDto } from '@/lib/types/notes';

function makeNote(overrides?: Partial<NoteDto>): NoteDto {
  return {
    id: 'note-1',
    content_item_id: 'book-1',
    kind: 'highlight',
    body: 'road to the zone',
    locator: null,
    source: 'reader',
    created_at: '2026-04-06T10:00:00Z',
    updated_at: '2026-04-06T10:00:00Z',
    ...overrides,
  };
}

describe('reader notes helpers', () => {
  it('builds a locator from the current place and selected quote', () => {
    expect(
      buildNoteLocatorFromSelection(
        { label: 'Chapter 1', hint: 'Раздел 1', anchorId: 'fb2-section-1' },
        { label: 'road to the zone', fullText: 'The road to the zone was quiet.' },
      ),
    ).toEqual({
      anchor_id: 'fb2-section-1',
      place_label: 'Chapter 1',
      quote: 'road to the zone',
    });
  });

  it('omits empty locator fields', () => {
    expect(buildNoteLocatorFromSelection(null, null)).toEqual({});
  });

  it('links a note to its chapter anchor when present', () => {
    expect(
      buildNoteHref(
        '/items/book-1/read',
        makeNote({ locator: { anchor_id: 'fb2-section-1' } }),
      ),
    ).toBe('#fb2-section-1');
  });

  it('includes precise paragraph and char offsets when provided', () => {
    expect(
      buildNoteLocatorFromSelection(
        { label: 'Chapter 1', hint: 'Раздел 1', anchorId: 'fb2-section-1' },
        { label: 'road to the zone', fullText: 'The road to the zone was quiet.' },
        { paragraph_index: 12, char_offset: 3400 },
      ),
    ).toEqual({
      anchor_id: 'fb2-section-1',
      place_label: 'Chapter 1',
      quote: 'road to the zone',
      paragraph_index: 12,
      char_offset: 3400,
    });
  });

  it('falls back to the reader path when the note has no anchor', () => {
    expect(buildNoteHref('/items/book-1/read', makeNote())).toBe('/items/book-1/read');
  });
});
