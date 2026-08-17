import { describe, expect, it } from 'vitest';

import type { ReaderDescriptor } from '@/lib/types/reader';
import {
  activateReaderSearchResult,
  annotateReaderParagraphElements,
  buildSearchableReaderBlocks,
  buildAdjacentReaderPositionMetrics,
  buildChapterReaderPositionMetrics,
  DEFAULT_READER_PREFERENCES_V1,
  buildReaderPositionMetrics,
  buildReaderPositionMetricsForTotalChars,
  createReaderSearchSession,
  findReaderParagraphByCharOffset,
  findVisibleReaderParagraph,
  findReaderSearchMatches,
  isReaderCharacterCountHint,
  mergeReaderPreferencesIntoViewPreferences,
  markActiveReaderSearchResult,
  moveReaderSearchSelection,
  normalizeReaderSearchQuery,
  normalizeReaderPreferencesV1,
  resolveEffectiveReaderPreferencesV1,
  resolveReaderPlaceFromElement,
  type MatchResult,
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

function makeMatchResult(id: string, paragraphIndex: number, match: string): MatchResult {
  return {
    id,
    blockId: `block-${paragraphIndex}`,
    paragraphIndex,
    anchorId: null,
    matchStart: 0,
    matchEnd: match.length,
    absoluteCharOffset: paragraphIndex * 900,
    excerptBefore: '',
    excerptMatch: match,
    excerptAfter: '',
    isActive: false,
  };
}

describe('reader page navigation helpers', () => {
  it('normalizes search queries and ignores whitespace-only values', () => {
    expect(normalizeReaderSearchQuery('  Roadside   Picnic  ')).toBe('roadside picnic');
    expect(normalizeReaderSearchQuery('\n\t   ')).toBe('');
  });

  it('finds search matches in plain-text reader paragraphs', () => {
    const root = document.createElement('article');
    root.innerHTML = `
      <p>Первая сцена без ключа.</p>
      <p>Зона рядом, и снова зона зовёт.</p>
    `;

    const blocks = buildSearchableReaderBlocks(root);
    const matches = findReaderSearchMatches(blocks, '  ЗОНА ');

    expect(blocks).toHaveLength(2);
    expect(matches).toHaveLength(2);
    expect(matches[0]?.paragraphIndex).toBe(1);
    expect(matches[0]?.excerptMatch).toBe('Зона');
    expect(matches[1]?.paragraphIndex).toBe(1);
  });

  it('finds search matches across inline markup within a single rich-text block', () => {
    const root = document.createElement('article');
    root.innerHTML = `
      <section id="chapter-1">
        <p>The road to <em>the zone</em> was quiet.</p>
      </section>
    `;

    const blocks = buildSearchableReaderBlocks(root);
    const matches = findReaderSearchMatches(blocks, 'to the zone');

    expect(blocks).toHaveLength(1);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.anchorId).toBe('chapter-1');
    expect(matches[0]?.excerptMatch.toLocaleLowerCase()).toBe('to the zone');
  });

  it('marks the exact active search match when multiple results share one paragraph', () => {
    const root = document.createElement('article');
    root.innerHTML = `
      <p>
        Зона у входа долго молчала, а потом, спустя много слов и пауз,
        зона у выхода ответила снова.
      </p>
    `;

    const blocks = buildSearchableReaderBlocks(root);
    const matches = findReaderSearchMatches(blocks, 'зона');

    expect(matches).toHaveLength(2);

    const firstTarget = markActiveReaderSearchResult(root, matches[0] ?? null);
    expect(firstTarget).not.toBeNull();
    expect(
      root.querySelector<HTMLElement>('[data-reader-search-active-match-id]')?.dataset
        .readerSearchActiveMatchId,
    ).toBe(matches[0]?.id);

    const secondTarget = markActiveReaderSearchResult(root, matches[1] ?? null);
    expect(secondTarget).not.toBeNull();
    expect(secondTarget).not.toBe(firstTarget);
    expect(root.querySelectorAll('[data-reader-search-active-match-id]')).toHaveLength(1);
    expect(
      root.querySelector<HTMLElement>('[data-reader-search-active-match-id]')?.dataset
        .readerSearchActiveMatchId,
    ).toBe(matches[1]?.id);
    expect(root.textContent).toContain('Зона у входа');
    expect(root.textContent).toContain('зона у выхода');
  });

  it('activates a specific search result and derives the correct boundary state', () => {
    const session = createReaderSearchSession('зона', [
      makeMatchResult('first', 1, 'Зона'),
      makeMatchResult('second', 2, 'зона'),
      makeMatchResult('third', 3, 'зона'),
    ]);

    const activated = activateReaderSearchResult(session, 2);

    expect(activated.status).toBe('results');
    expect(activated.activeMatchIndex).toBe(2);
    expect(activated.activeMatchId).toBe('third');
    expect(activated.boundary).toBe('end');
    expect(activated.results[2]?.isActive).toBe(true);
    expect(activated.results[0]?.isActive).toBe(false);
  });

  it('moves between search results without silent wrap-around and keeps boundary feedback', () => {
    const session = createReaderSearchSession('зона', [
      makeMatchResult('first', 1, 'Зона'),
      makeMatchResult('second', 2, 'зона'),
      makeMatchResult('third', 3, 'зона'),
    ]);

    const movedForward = moveReaderSearchSelection(session, 1);
    expect(movedForward.activeMatchIndex).toBe(1);
    expect(movedForward.activeMatchId).toBe('second');
    expect(movedForward.boundary).toBe('none');

    const reachedEnd = moveReaderSearchSelection(movedForward, 1);
    expect(reachedEnd.activeMatchIndex).toBe(2);
    expect(reachedEnd.boundary).toBe('end');

    const staysAtEnd = moveReaderSearchSelection(reachedEnd, 1);
    expect(staysAtEnd.activeMatchIndex).toBe(2);
    expect(staysAtEnd.boundary).toBe('end');

    const reachedStart = moveReaderSearchSelection(session, -1);
    expect(reachedStart.activeMatchIndex).toBe(0);
    expect(reachedStart.boundary).toBe('start');
  });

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

  it('clamps a locator past the book length to the last page instead of inventing extra pages', () => {
    const descriptor = makeDescriptor({
      content: {
        mime_type: 'text/plain',
        text: ['А'.repeat(900), 'Б'.repeat(900), 'В'.repeat(900), 'Г'.repeat(900)].join('\n\n'),
        char_count: 1100,
        language: 'ru',
        extraction_method: 'plain-text',
      },
    });

    const metrics = buildReaderPositionMetrics(
      descriptor,
      {
        paragraph_index: 2,
        char_offset: 1800,
        chunk_offset: 1800,
        chunk_limit: 1800,
      },
      100,
    );

    expect(metrics.pageNumber).toBe(1);
    expect(metrics.totalPages).toBe(1);
    expect(metrics.progressPercent).toBe(100);
    expect(metrics.charOffset).toBe(1100);
    expect(metrics.chunkOffset).toBe(0);
  });

  it('keeps page windows on chunk boundaries when the visible character is mid-page', () => {
    const descriptor = makeDescriptor();
    const metrics = buildReaderPositionMetrics(
      descriptor,
      {
        paragraph_index: 2,
        char_offset: 2500,
        chunk_offset: 2500,
        chunk_limit: 1800,
      },
      0,
    );

    expect(metrics.pageNumber).toBe(2);
    expect(metrics.totalPages).toBe(2);
    expect(metrics.chunkOffset).toBe(1800);
    expect(metrics.charOffset).toBe(2500);
    expect(metrics.progressPercent).toBe(69);
  });

  it('keeps live page windows when turning pages even if descriptor char count is stale', () => {
    const descriptor = makeDescriptor({
      content: {
        mime_type: 'text/plain',
        text: ['А'.repeat(900), 'Б'.repeat(900), 'В'.repeat(900), 'Г'.repeat(900)].join('\n\n'),
        char_count: 1100,
        language: 'ru',
        extraction_method: 'plain-text',
      },
    });
    const currentMetrics = buildReaderPositionMetricsForTotalChars(
      3600,
      {
        paragraph_index: 0,
        char_offset: 0,
        chunk_offset: 0,
        chunk_limit: 1800,
      },
      0,
    );

    const nextMetrics = buildAdjacentReaderPositionMetrics(
      descriptor,
      currentMetrics,
      1,
      makeParagraph(2, 1800),
    );

    expect(nextMetrics).not.toBeNull();
    expect(nextMetrics?.pageNumber).toBe(2);
    expect(nextMetrics?.totalPages).toBe(2);
    expect(nextMetrics?.progressPercent).toBe(50);
    expect(nextMetrics?.totalChars).toBe(3600);
  });

  it('hides character-count location hints from the reading footer', () => {
    expect(isReaderCharacterCountHint('3 600 знаков')).toBe(true);
    expect(isReaderCharacterCountHint('Раздел 2')).toBe(false);
    expect(isReaderCharacterCountHint(null)).toBe(false);
  });

  it('resolves the current chapter from the visible paragraph', () => {
    const descriptor = makeDescriptor({
      reader_type: 'fb2-html',
      reader_status: 'ready',
      source_format: 'fb2',
      chapters: [
        { id: 'chapter-1', title: 'Chapter 1', depth: 1 },
        { id: 'chapter-2', title: 'Chapter 2', depth: 1 },
      ],
    });
    const section = document.createElement('section');
    section.id = 'chapter-2';
    const paragraph = document.createElement('p');
    section.append(paragraph);

    expect(resolveReaderPlaceFromElement(descriptor, paragraph)).toEqual({
      label: 'Chapter 2',
      hint: 'Раздел 2',
      anchorId: 'chapter-2',
    });
  });

  it('picks the first visible paragraph and never falls back to the last one', () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'scrollTop', { configurable: true, value: 0 });
    Object.defineProperty(container, 'clientHeight', { configurable: true, value: 400 });
    Object.defineProperty(container, 'getBoundingClientRect', {
      configurable: true,
      value: () =>
        ({
          top: 0,
          bottom: 400,
          left: 0,
          right: 720,
          width: 720,
          height: 400,
          x: 0,
          y: 0,
          toJSON: () => '',
        }) as DOMRect,
    });

    const first = makeParagraph(0, 0);
    const last = makeParagraph(3, 2700);
    Object.defineProperty(first.element, 'getBoundingClientRect', {
      configurable: true,
      value: () =>
        ({
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          width: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => '',
        }) as DOMRect,
    });
    Object.defineProperty(last.element, 'getBoundingClientRect', {
      configurable: true,
      value: () =>
        ({
          top: 800,
          bottom: 1200,
          left: 0,
          right: 720,
          width: 720,
          height: 400,
          x: 0,
          y: 800,
          toJSON: () => '',
        }) as DOMRect,
    });

    expect(findVisibleReaderParagraph(container, [first, last])?.paragraphIndex).toBe(0);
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

  it('normalizes reader preferences from canonical and legacy fields with safe fallbacks', () => {
    expect(
      normalizeReaderPreferencesV1({
        reader_preferences_v1: {
          theme: 'dark',
          font_family: 'sans',
          text_scale: 'relaxed',
          line_height: 'relaxed',
          content_width: 'wide',
        },
      }),
    ).toEqual({
      theme: 'dark',
      font_family: 'sans',
      text_scale: 'relaxed',
      line_height: 'relaxed',
      content_width: 'wide',
    });

    expect(
      normalizeReaderPreferencesV1({
        theme: 'sepia',
        font_family: 'sans',
        text_scale: 'compact',
        line_height: 'way-too-loose',
        content_width: 'ultra-wide',
      }),
    ).toEqual({
      ...DEFAULT_READER_PREFERENCES_V1,
      theme: 'sepia',
      font_family: 'sans',
      text_scale: 'compact',
    });
  });

  it('prefers current-book preferences over user defaults and preserves unrelated view-preference fields', () => {
    const effectivePreferences = resolveEffectiveReaderPreferencesV1(
      {
        reader_preferences_v1: {
          theme: 'dark',
          text_scale: 'relaxed',
        },
      },
      {
        theme: 'sepia',
        font_family: 'sans',
        text_scale: 'compact',
        line_height: 'relaxed',
        content_width: 'wide',
      },
    );

    expect(effectivePreferences).toEqual({
      theme: 'dark',
      font_family: 'sans',
      text_scale: 'relaxed',
      line_height: 'relaxed',
      content_width: 'wide',
    });

    expect(
      mergeReaderPreferencesIntoViewPreferences(
        {
          saved_places: [
            {
              id: 'anchor:chapter-1',
              label: 'Важное место',
              anchor_id: 'chapter-1',
              created_at: '2026-04-24T10:00:00Z',
            },
          ],
          catalog_return_href: '/catalog?selected=book-1',
        },
        effectivePreferences,
      ),
    ).toEqual({
      saved_places: [
        {
          id: 'anchor:chapter-1',
          label: 'Важное место',
          anchor_id: 'chapter-1',
          created_at: '2026-04-24T10:00:00Z',
        },
      ],
      catalog_return_href: '/catalog?selected=book-1',
      reader_preferences_v1: effectivePreferences,
    });
  });
});
