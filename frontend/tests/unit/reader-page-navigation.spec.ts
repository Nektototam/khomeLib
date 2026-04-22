import { describe, expect, it } from 'vitest';

import type { ReaderDescriptor } from '@/lib/types/reader';
import {
  annotateReaderParagraphElements,
  buildAdjacentReaderPositionMetrics,
  buildChapterReaderPositionMetrics,
  buildReaderPositionMetrics,
  findReaderParagraphByCharOffset,
  type ReaderParagraphElement,
} from '@/components/reader/reader-state';

function makeDescriptor(overrides?: Partial<ReaderDescriptor>): ReaderDescriptor {
  return {
    content_item_id: 'item-1',
    title: 'Test Book',
    reader_type: 'plain-text',
    reader_status: 'fallback',
    source_file_id: 'file-1',
    source_format: 'txt',
    has_text: true,
    content_text_id: 'text-1',
    content: {
      mime_type: 'text/plain',
      text: ['А'.repeat(900), 'Б'.repeat(900), 'В'.repeat(900), 'Г'.repeat(900)].join('\n\n'),
      char_count: 3600,
      language: 'ru',
      extraction_method: 'plain-text',
    },
    chapters: [],
    personal_copy: null,
    status_message: null,
    ...overrides,
  };
}

function makeParagraph(paragraphIndex: number, charOffset: number): ReaderParagraphElement {
  return {
    element: document.createElement('p'),
    paragraphIndex,
    charOffset,
    textLength: 900,
  };
}

describe('reader page navigation helpers', () => {
  it('finds the nearest paragraph for a page boundary offset', () => {
    const paragraphs = [
      makeParagraph(0, 0),
      makeParagraph(1, 900),
      makeParagraph(2, 1800),
      makeParagraph(3, 2700),
    ];

    expect(findReaderParagraphByCharOffset(paragraphs, 0)?.paragraphIndex).toBe(0);
    expect(findReaderParagraphByCharOffset(paragraphs, 1800)?.paragraphIndex).toBe(2);
    expect(findReaderParagraphByCharOffset(paragraphs, 9999)?.paragraphIndex).toBe(3);
  });

  it('builds adjacent page metrics and clamps at book boundaries', () => {
    const descriptor = makeDescriptor();
    const currentMetrics = buildReaderPositionMetrics(
      descriptor,
      {
        paragraph_index: 0,
        char_offset: 0,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      0,
    );
    const targetParagraph = makeParagraph(2, 1800);

    const nextMetrics = buildAdjacentReaderPositionMetrics(
      descriptor,
      currentMetrics,
      1,
      targetParagraph,
    );

    expect(nextMetrics).not.toBeNull();
    expect(nextMetrics?.pageNumber).toBe(2);
    expect(nextMetrics?.totalPages).toBe(2);
    expect(nextMetrics?.progressPercent).toBe(50);
    expect(nextMetrics?.chunkOffset).toBe(1800);
    expect(nextMetrics?.paragraphIndex).toBe(2);

    if (!nextMetrics) {
      throw new Error('Expected next page metrics to be created.');
    }

    const noFurtherPage = buildAdjacentReaderPositionMetrics(
      descriptor,
      nextMetrics,
      1,
      makeParagraph(3, 2700),
    );

    expect(noFurtherPage).toBeNull();
  });

  it('derives chapter-relative page metrics from the rendered document flow', () => {
    const descriptor = makeDescriptor({
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_format: 'fb2',
      content: {
        mime_type: 'text/html',
        text: 'Chapter 1 Chapter 2',
        html: null,
        char_count: 3600,
        language: 'ru',
        extraction_method: 'fb2-body',
      },
      chapters: [
        { id: 'chapter-1', title: 'Chapter 1', depth: 1 },
        { id: 'chapter-2', title: 'Chapter 2', depth: 1 },
      ],
    });
    const root = document.createElement('article');
    root.innerHTML = `
      <section id="chapter-1">
        <h2>Chapter 1</h2>
        <p>${'А'.repeat(900)}</p>
        <p>${'Б'.repeat(900)}</p>
      </section>
      <section id="chapter-2">
        <h2>Chapter 2</h2>
        <p>${'В'.repeat(900)}</p>
        <p>${'Г'.repeat(900)}</p>
      </section>
    `;
    document.body.append(root);

    const paragraphs = annotateReaderParagraphElements(root);
    const chapterStart = paragraphs.find((paragraph) => paragraph.element.closest('#chapter-2'));

    expect(chapterStart).not.toBeNull();

    if (!chapterStart) {
      throw new Error('Expected the second chapter to resolve to an annotated paragraph.');
    }

    const currentMetrics = buildReaderPositionMetrics(
      descriptor,
      {
        paragraph_index: chapterStart.paragraphIndex,
        char_offset: chapterStart.charOffset,
        chunk_offset: 1800,
        chunk_limit: 1800,
      },
      50,
    );

    const chapterMetrics = buildChapterReaderPositionMetrics(
      descriptor,
      {
        label: 'Chapter 2',
        hint: 'Раздел 2',
        anchorId: 'chapter-2',
      },
      currentMetrics,
      root,
      paragraphs,
    );

    expect(chapterMetrics).not.toBeNull();
    expect(chapterMetrics?.pageNumber).toBe(1);
    expect(chapterMetrics?.totalPages).toBe(2);
    expect(chapterMetrics?.progressPercent).toBe(0);
  });
});
