import type { ReaderLocator } from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
} from '@/lib/types/reader';

import type { ReaderParagraphElement } from './reader-search';
import { getReaderViewportBounds, isElementInternallyScrollable } from './reader-scroll';

export const STANDARD_READER_PAGE_CHAR_LIMIT = 1800;

export type ReaderPositionMetrics = {
  paragraphIndex: number | null;
  charOffset: number;
  chunkOffset: number;
  chunkLimit: number;
  pageNumber: number;
  totalPages: number;
  progressPercent: number;
  totalChars: number;
};

export function getChapterHint(descriptor: ReaderDescriptor, chapterId: string): string | null {
  const chapterIndex = descriptor.chapters.findIndex((chapter) => chapter.id === chapterId);
  if (chapterIndex < 0) {
    return null;
  }

  const chapter = descriptor.chapters[chapterIndex];
  return chapter.depth > 1 ? `Подраздел · уровень ${chapter.depth}` : `Раздел ${chapterIndex + 1}`;
}

export function getDefaultCurrentPlace(descriptor: ReaderDescriptor): ReaderCurrentPlace | null {
  if (descriptor.chapters.length > 0) {
    const chapter = descriptor.chapters[0];
    return {
      label: chapter.title,
      hint: getChapterHint(descriptor, chapter.id),
      anchorId: chapter.id,
    };
  }

  if (descriptor.content) {
    return {
      label: 'Полный текст',
      hint: `${descriptor.content.char_count.toLocaleString('ru-RU')} знаков`,
      anchorId: null,
    };
  }

  return null;
}

export function resolveReaderPlaceFromElement(
  descriptor: ReaderDescriptor,
  element: HTMLElement | null | undefined,
): ReaderCurrentPlace | null {
  if (!element || descriptor.chapters.length === 0) {
    return null;
  }

  let current: HTMLElement | null = element;
  while (current) {
    const anchorId = current.id.trim();
    if (anchorId) {
      const chapter = descriptor.chapters.find((item) => item.id === anchorId);
      if (chapter) {
        return {
          label: chapter.title,
          hint: getChapterHint(descriptor, chapter.id),
          anchorId: chapter.id,
        };
      }
    }

    current = current.parentElement;
  }

  return null;
}

function coerceFiniteInteger(value: unknown): number | null {
  if (typeof value === 'boolean') {
    return null;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }

  return Math.trunc(numeric);
}

function getDescriptorCharCount(descriptor: ReaderDescriptor): number {
  return Math.max(0, descriptor.content?.char_count ?? descriptor.content?.text.length ?? 0);
}

function clampProgressPercent(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function buildChunkOffset(charOffset: number, chunkLimit: number): number {
  if (chunkLimit <= 0) {
    return 0;
  }

  return Math.max(0, Math.floor(charOffset / chunkLimit) * chunkLimit);
}

export { buildChunkOffset };

function getReaderPositionMetricsForCharCount(
  totalChars: number,
  locator: Record<string, unknown> | null | undefined,
  fallbackProgressPercent: number | null = null,
): ReaderPositionMetrics {
  const chunkLimit = Math.max(
    1,
    coerceFiniteInteger(locator?.chunk_limit) ?? STANDARD_READER_PAGE_CHAR_LIMIT,
  );
  const paragraphIndex = coerceFiniteInteger(locator?.paragraph_index);
  const rawChunkOffset = Math.max(0, coerceFiniteInteger(locator?.chunk_offset) ?? 0);
  const fallbackCharOffset =
    fallbackProgressPercent !== null && totalChars > 0
      ? Math.round((Math.min(100, Math.max(0, fallbackProgressPercent)) / 100) * totalChars)
      : 0;
  const rawCharOffset = Math.max(
    0,
    coerceFiniteInteger(locator?.char_offset) ?? (rawChunkOffset || fallbackCharOffset),
  );
  const boundedTotalChars = Math.max(0, totalChars);
  const totalPages = Math.max(1, Math.ceil(Math.max(boundedTotalChars, 1) / chunkLimit));
  const charOffset = Math.min(boundedTotalChars, rawCharOffset);
  const maxChunkOffset = Math.max(0, (totalPages - 1) * chunkLimit);
  const chunkOffset = Math.min(
    maxChunkOffset,
    rawChunkOffset > 0 ? buildChunkOffset(rawChunkOffset, chunkLimit) : buildChunkOffset(charOffset, chunkLimit),
  );
  const pageNumber = Math.min(totalPages, Math.floor(chunkOffset / chunkLimit) + 1);
  const progressPercent =
    boundedTotalChars > 0
      ? clampProgressPercent((charOffset / boundedTotalChars) * 100)
      : clampProgressPercent(fallbackProgressPercent ?? 0);

  return {
    paragraphIndex: paragraphIndex !== null && paragraphIndex >= 0 ? paragraphIndex : null,
    charOffset,
    chunkOffset,
    chunkLimit,
    pageNumber,
    totalPages,
    progressPercent,
    totalChars: boundedTotalChars,
  };
}

export function buildReaderPositionMetricsForTotalChars(
  totalChars: number,
  locator: Record<string, unknown> | null | undefined,
  fallbackProgressPercent: number | null = null,
): ReaderPositionMetrics {
  return getReaderPositionMetricsForCharCount(totalChars, locator, fallbackProgressPercent);
}

export function formatReaderPageLabel(pageNumber: number, totalPages: number): string {
  return `Страница ${pageNumber} из ${totalPages}`;
}

export function buildReaderProgressLabel(metrics: ReaderPositionMetrics): string {
  return `${formatReaderPageLabel(metrics.pageNumber, metrics.totalPages)} · ${metrics.progressPercent}%`;
}

export function isReaderCharacterCountHint(hint: string | null | undefined): boolean {
  if (!hint) {
    return false;
  }

  return /^\d[\d\s]*знаков$/iu.test(hint.trim());
}

export function buildReaderPositionMetrics(
  descriptor: ReaderDescriptor,
  locator: Record<string, unknown> | null | undefined,
  fallbackProgressPercent: number | null = null,
): ReaderPositionMetrics {
  const totalChars = getDescriptorCharCount(descriptor);
  return getReaderPositionMetricsForCharCount(totalChars, locator, fallbackProgressPercent);
}

function getReaderDescendantById(root: ParentNode, id: string): HTMLElement | null {
  const ownerDocument = root instanceof Document ? root : root.ownerDocument;
  const element = ownerDocument?.getElementById(id);
  if (!(element instanceof HTMLElement)) {
    return null;
  }

  if (root instanceof Document) {
    return element;
  }

  return root === element || ('contains' in root && root.contains(element)) ? element : null;
}

function isElementAtOrAfterAnchor(element: HTMLElement, anchorElement: HTMLElement): boolean {
  if (anchorElement === element || anchorElement.contains(element)) {
    return true;
  }

  return Boolean(anchorElement.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
}

export function buildChapterReaderPositionMetrics(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
  readingPosition: ReaderPositionMetrics,
  root: ParentNode | null,
  paragraphs: ReaderParagraphElement[],
): ReaderPositionMetrics | null {
  if (!root || !currentPlace?.anchorId || descriptor.chapters.length === 0 || paragraphs.length === 0) {
    return null;
  }

  const currentChapterIndex = descriptor.chapters.findIndex(
    (chapter) => chapter.id === currentPlace.anchorId,
  );
  if (currentChapterIndex < 0) {
    return null;
  }

  const currentAnchorElement = getReaderDescendantById(root, currentPlace.anchorId);
  if (!currentAnchorElement) {
    return null;
  }

  const chapterStartParagraphIndex = paragraphs.findIndex(({ element }) =>
    isElementAtOrAfterAnchor(element, currentAnchorElement),
  );
  if (chapterStartParagraphIndex < 0) {
    return null;
  }

  let chapterEndParagraphIndex = paragraphs.length;
  for (let index = currentChapterIndex + 1; index < descriptor.chapters.length; index += 1) {
    const nextAnchorId = descriptor.chapters[index]?.id;
    if (!nextAnchorId) {
      continue;
    }

    const nextAnchorElement = getReaderDescendantById(root, nextAnchorId);
    if (!nextAnchorElement) {
      continue;
    }

    const nextChapterParagraphIndex = paragraphs.findIndex(({ element }) =>
      isElementAtOrAfterAnchor(element, nextAnchorElement),
    );
    if (nextChapterParagraphIndex >= 0) {
      chapterEndParagraphIndex = nextChapterParagraphIndex;
      break;
    }
  }

  if (chapterEndParagraphIndex <= chapterStartParagraphIndex) {
    return null;
  }

  const chapterStartParagraph = paragraphs[chapterStartParagraphIndex];
  const lastParagraph = paragraphs.at(-1);
  if (!chapterStartParagraph || !lastParagraph) {
    return null;
  }

  const chapterStartCharOffset = chapterStartParagraph.charOffset;
  const chapterEndCharOffset =
    chapterEndParagraphIndex < paragraphs.length
      ? (paragraphs[chapterEndParagraphIndex]?.charOffset ?? lastParagraph.charOffset + lastParagraph.textLength)
      : lastParagraph.charOffset + lastParagraph.textLength;
  const chapterCharCount = Math.max(1, chapterEndCharOffset - chapterStartCharOffset);
  const scopedCharOffset = Math.max(0, Math.min(chapterCharCount, readingPosition.charOffset - chapterStartCharOffset));
  const scopedParagraphIndex =
    readingPosition.paragraphIndex === null
      ? null
      : Math.max(0, readingPosition.paragraphIndex - chapterStartParagraph.paragraphIndex);

  return getReaderPositionMetricsForCharCount(
    chapterCharCount,
    {
      paragraph_index: scopedParagraphIndex,
      char_offset: scopedCharOffset,
      chunk_offset: buildChunkOffset(scopedCharOffset, readingPosition.chunkLimit),
      chunk_limit: readingPosition.chunkLimit,
    },
    0,
  );
}

export function buildPreciseReaderLocator(metrics: ReaderPositionMetrics): ReaderLocator {
  return {
    paragraph_index: metrics.paragraphIndex,
    char_offset: metrics.charOffset,
    chunk_offset: metrics.chunkOffset,
    chunk_limit: metrics.chunkLimit,
  };
}

export function mergePreciseReaderLocator(
  persistedLocator: Record<string, unknown>,
  preciseLocator: ReaderLocator | null,
): ReaderLocator {
  if (!preciseLocator) {
    return persistedLocator;
  }

  const mergedLocator: ReaderLocator = { ...persistedLocator };
  for (const key of ['paragraph_index', 'char_offset', 'chunk_offset', 'chunk_limit'] as const) {
    const currentValue = persistedLocator[key];
    if (currentValue !== null && currentValue !== undefined && currentValue !== '') {
      continue;
    }

    const preciseValue = preciseLocator[key];
    if (preciseValue === null || preciseValue === undefined) {
      continue;
    }

    mergedLocator[key] = preciseValue;
  }

  return mergedLocator;
}

export function findVisibleReaderParagraph(
  container: HTMLElement,
  paragraphs: ReaderParagraphElement[],
): ReaderParagraphElement | null {
  if (paragraphs.length === 0) {
    return null;
  }

  const { top: viewportTop, bottom: viewportBottom, isWindowScroll } =
    getReaderViewportBounds(container);

  const visibleParagraph = paragraphs.find(({ element }) => {
    const rect = element.getBoundingClientRect();
    if (rect.height <= 0 && rect.width <= 0) {
      return false;
    }

    return rect.bottom > viewportTop + 12 && rect.top < viewportBottom - 12;
  });

  if (visibleParagraph) {
    return visibleParagraph;
  }

  if (isWindowScroll && globalThis.window !== undefined && globalThis.document !== undefined) {
    const scrollElement = document.scrollingElement ?? document.documentElement;
    const windowScrollTop = Math.max(0, globalThis.window.scrollY ?? scrollElement?.scrollTop ?? 0);
    const scrollableDistance = Math.max(
      0,
      (scrollElement?.scrollHeight ?? 0) - (globalThis.window.innerHeight || scrollElement?.clientHeight || 0),
    );
    if (windowScrollTop > 12 && scrollableDistance > 0 && paragraphs.length > 1) {
      const progress = Math.min(1, Math.max(0, windowScrollTop / scrollableDistance));
      const index = Math.min(paragraphs.length - 1, Math.round(progress * (paragraphs.length - 1)));
      return paragraphs[index] ?? paragraphs[0] ?? null;
    }
  } else if (isElementInternallyScrollable(container)) {
    const scrollableDistance = Math.max(0, container.scrollHeight - container.clientHeight);
    if (container.scrollTop > 12 && scrollableDistance > 0 && paragraphs.length > 1) {
      const progress = Math.min(1, Math.max(0, container.scrollTop / scrollableDistance));
      const index = Math.min(paragraphs.length - 1, Math.round(progress * (paragraphs.length - 1)));
      return paragraphs[index] ?? paragraphs[0] ?? null;
    }
  }

  return paragraphs[0] ?? null;
}

export function findReaderParagraphByCharOffset(
  paragraphs: ReaderParagraphElement[],
  charOffset: number,
): ReaderParagraphElement | null {
  if (paragraphs.length === 0) {
    return null;
  }

  const normalizedOffset = Math.max(0, charOffset);
  let candidate = paragraphs[0] ?? null;

  for (const paragraph of paragraphs) {
    if (paragraph.charOffset > normalizedOffset) {
      break;
    }

    candidate = paragraph;
  }

  return candidate;
}

export function buildAdjacentReaderPositionMetrics(
  descriptor: ReaderDescriptor,
  currentMetrics: ReaderPositionMetrics,
  direction: -1 | 1,
  targetParagraph: ReaderParagraphElement | null,
): ReaderPositionMetrics | null {
  const maxChunkOffset = Math.max(0, (currentMetrics.totalPages - 1) * currentMetrics.chunkLimit);
  const nextChunkOffset = Math.max(
    0,
    Math.min(maxChunkOffset, currentMetrics.chunkOffset + direction * currentMetrics.chunkLimit),
  );

  if (nextChunkOffset === currentMetrics.chunkOffset) {
    return null;
  }

  const totalChars = Math.max(
    currentMetrics.totalChars,
    getDescriptorCharCount(descriptor),
    targetParagraph?.charOffset ?? 0,
  );

  return getReaderPositionMetricsForCharCount(
    totalChars,
    {
      paragraph_index: targetParagraph?.paragraphIndex ?? currentMetrics.paragraphIndex,
      char_offset: targetParagraph?.charOffset ?? nextChunkOffset,
      chunk_offset: nextChunkOffset,
      chunk_limit: currentMetrics.chunkLimit,
    },
    currentMetrics.progressPercent,
  );
}

export function buildLocationSignature(
  currentPlace: ReaderCurrentPlace | null,
  metrics: ReaderPositionMetrics | null,
): string | null {
  if (!currentPlace && !metrics) {
    return null;
  }

  return [
    currentPlace?.anchorId ?? '',
    currentPlace?.label ?? '',
    currentPlace?.hint ?? '',
    metrics?.paragraphIndex ?? '',
    metrics?.charOffset ?? '',
    metrics?.chunkOffset ?? '',
    metrics?.chunkLimit ?? '',
  ].join('::');
}
