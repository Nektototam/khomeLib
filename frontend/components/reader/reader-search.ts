const READER_PARAGRAPH_SELECTOR = 'p, li, h2, h3, h4, h5, h6, pre, .fb2-line';
const READER_SEARCH_BLOCK_DATASET_KEY = 'readerSearchBlockId';
const READER_SEARCH_ACTIVE_MATCH_DATASET_KEY = 'readerSearchActiveMatchId';

type NormalizedReaderCharacter = {
  startContainer: Text;
  startOffset: number;
  endContainer: Text;
  endOffset: number;
};

export type ReaderSearchStatus = 'idle' | 'results' | 'no-results';
export type ReaderSearchBoundary = 'none' | 'start' | 'end';

export type ReaderParagraphElement = {
  element: HTMLElement;
  paragraphIndex: number;
  charOffset: number;
  textLength: number;
};

export type SearchableBlock = {
  blockId: string;
  paragraphIndex: number | null;
  anchorId: string | null;
  charOffsetStart: number;
  charOffsetEnd: number;
  normalizedText: string;
  previewText: string;
};

export type MatchResult = {
  id: string;
  blockId: string;
  paragraphIndex: number | null;
  anchorId: string | null;
  matchStart: number;
  matchEnd: number;
  absoluteCharOffset: number;
  excerptBefore: string;
  excerptMatch: string;
  excerptAfter: string;
  isActive: boolean;
};

export type ReaderSearchSession = {
  query: string;
  submittedQuery: string | null;
  normalizedQuery: string | null;
  status: ReaderSearchStatus;
  isOpen: boolean;
  activeMatchId: string | null;
  activeMatchIndex: number;
  totalMatches: number;
  boundary: ReaderSearchBoundary;
  results: MatchResult[];
};

export type SearchPresentationState = {
  countLabel: string | null;
  statusLabel: string | null;
  canGoPrevious: boolean;
  canGoNext: boolean;
  showResultsList: boolean;
  showHighlights: boolean;
};

export function normalizeReaderSearchQuery(value: string | null | undefined): string {
  return value?.replaceAll(/\s+/g, ' ').trim().toLocaleLowerCase() ?? '';
}

function normalizeReaderVisibleText(value: string | null | undefined): string {
  return value?.replaceAll(/\s+/g, ' ').trim() ?? '';
}

function buildReaderSearchPreviewText(value: string, maxLength = 160): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function resolveReaderSearchAnchorId(element: HTMLElement): string | null {
  let current: HTMLElement | null = element;

  while (current) {
    const nextId = current.id?.trim() ?? '';
    if (nextId && (current !== element || !nextId.startsWith('paragraph-'))) {
      return nextId;
    }

    current = current.parentElement;
  }

  return null;
}

function getReaderSearchBlockId(element: HTMLElement, paragraphIndex: number | null): string {
  const existingBlockId = element.dataset[READER_SEARCH_BLOCK_DATASET_KEY]?.trim();
  if (existingBlockId) {
    return existingBlockId;
  }

  let nextBlockId = `reader-search-block-${crypto.randomUUID()}`;
  if (paragraphIndex === null) {
    element.dataset[READER_SEARCH_BLOCK_DATASET_KEY] = nextBlockId;
    return nextBlockId;
  }

  nextBlockId = `reader-search-block-${paragraphIndex}`;
  element.dataset[READER_SEARCH_BLOCK_DATASET_KEY] = nextBlockId;
  return nextBlockId;
}

function buildReaderSearchExcerpt(
  normalizedText: string,
  matchStart: number,
  matchEnd: number,
  contextLength = 42,
): Pick<MatchResult, 'excerptBefore' | 'excerptMatch' | 'excerptAfter'> {
  const excerptStart = Math.max(0, matchStart - contextLength);
  const excerptEnd = Math.min(normalizedText.length, matchEnd + contextLength);
  const excerptBefore = normalizedText.slice(excerptStart, matchStart).trimStart();
  const excerptMatch = normalizedText.slice(matchStart, matchEnd);
  const excerptAfter = normalizedText.slice(matchEnd, excerptEnd).trimEnd();

  return {
    excerptBefore: excerptStart > 0 ? `…${excerptBefore}` : excerptBefore,
    excerptMatch,
    excerptAfter: excerptEnd < normalizedText.length ? `${excerptAfter}…` : excerptAfter,
  };
}

function getNormalizedTextLength(value: string | null | undefined): number {
  return normalizeReaderVisibleText(value).length;
}

export function annotateReaderParagraphElements(root: HTMLElement | null): ReaderParagraphElement[] {
  if (!root) {
    return [];
  }

  let cumulativeCharOffset = 0;
  return Array.from(root.querySelectorAll<HTMLElement>(READER_PARAGRAPH_SELECTOR))
    .filter((element) => getNormalizedTextLength(element.textContent) > 0)
    .map((element, index) => {
      const textLength = getNormalizedTextLength(element.textContent);
      element.dataset.readerParagraphIndex = String(index);
      element.dataset.readerCharOffset = String(cumulativeCharOffset);

      const paragraph = {
        element,
        paragraphIndex: index,
        charOffset: cumulativeCharOffset,
        textLength,
      } satisfies ReaderParagraphElement;

      cumulativeCharOffset += textLength;
      return paragraph;
    });
}

export function buildSearchableReaderBlocks(root: HTMLElement | null): SearchableBlock[] {
  const paragraphs = annotateReaderParagraphElements(root);

  return paragraphs.flatMap((paragraph) => {
    const normalizedText = normalizeReaderVisibleText(paragraph.element.textContent);
    if (!normalizedText) {
      return [];
    }

    return [
      {
        blockId: getReaderSearchBlockId(paragraph.element, paragraph.paragraphIndex),
        paragraphIndex: paragraph.paragraphIndex,
        anchorId: resolveReaderSearchAnchorId(paragraph.element),
        charOffsetStart: paragraph.charOffset,
        charOffsetEnd: paragraph.charOffset + paragraph.textLength,
        normalizedText,
        previewText: buildReaderSearchPreviewText(normalizedText),
      } satisfies SearchableBlock,
    ];
  });
}

export function setActiveReaderSearchResult(
  results: MatchResult[],
  activeMatchId: string | null,
): MatchResult[] {
  return results.map((result) => ({
    ...result,
    isActive: activeMatchId !== null && result.id === activeMatchId,
  }));
}

export function findReaderSearchMatches(
  blocks: SearchableBlock[],
  query: string | null | undefined,
): MatchResult[] {
  const normalizedQuery = normalizeReaderSearchQuery(query);
  if (!normalizedQuery) {
    return [];
  }

  const results: MatchResult[] = [];

  for (const block of blocks) {
    const normalizedBlockText = block.normalizedText.toLocaleLowerCase();
    let searchStartIndex = 0;

    while (searchStartIndex < normalizedBlockText.length) {
      const matchStart = normalizedBlockText.indexOf(normalizedQuery, searchStartIndex);
      if (matchStart < 0) {
        break;
      }

      const matchEnd = matchStart + normalizedQuery.length;
      const excerpt = buildReaderSearchExcerpt(block.normalizedText, matchStart, matchEnd);
      results.push({
        id: `${block.blockId}:${matchStart}`,
        blockId: block.blockId,
        paragraphIndex: block.paragraphIndex,
        anchorId: block.anchorId,
        matchStart,
        matchEnd,
        absoluteCharOffset: block.charOffsetStart + matchStart,
        excerptBefore: excerpt.excerptBefore,
        excerptMatch: excerpt.excerptMatch,
        excerptAfter: excerpt.excerptAfter,
        isActive: false,
      });

      searchStartIndex = matchEnd;
    }
  }

  return results;
}

export function buildReaderSearchBoundary(
  activeMatchIndex: number,
  totalMatches: number,
): ReaderSearchBoundary {
  if (totalMatches <= 1) {
    return 'none';
  }

  if (activeMatchIndex <= 0) {
    return 'start';
  }

  if (activeMatchIndex >= totalMatches - 1) {
    return 'end';
  }

  return 'none';
}

export function createIdleReaderSearchSession(
  query = '',
  isOpen = true,
): ReaderSearchSession {
  return {
    query,
    submittedQuery: null,
    normalizedQuery: null,
    status: 'idle',
    isOpen,
    activeMatchId: null,
    activeMatchIndex: 0,
    totalMatches: 0,
    boundary: 'none',
    results: [],
  };
}

export function createReaderSearchSession(
  query: string,
  results: MatchResult[],
  options?: {
    activeMatchIndex?: number;
    isOpen?: boolean;
    normalizedQuery?: string | null;
  },
): ReaderSearchSession {
  const normalizedQuery = options?.normalizedQuery ?? normalizeReaderSearchQuery(query);
  const isOpen = options?.isOpen ?? true;

  if (!normalizedQuery) {
    return createIdleReaderSearchSession(query, isOpen);
  }

  if (results.length === 0) {
    return {
      query,
      submittedQuery: query,
      normalizedQuery,
      status: 'no-results',
      isOpen,
      activeMatchId: null,
      activeMatchIndex: 0,
      totalMatches: 0,
      boundary: 'none',
      results: [],
    };
  }

  const boundedIndex = Math.max(0, Math.min(results.length - 1, options?.activeMatchIndex ?? 0));
  const activeResult = results[boundedIndex] ?? null;
  const nextResults = setActiveReaderSearchResult(results, activeResult?.id ?? null);

  return {
    query,
    submittedQuery: query,
    normalizedQuery,
    status: 'results',
    isOpen,
    activeMatchId: activeResult?.id ?? null,
    activeMatchIndex: boundedIndex,
    totalMatches: nextResults.length,
    boundary: buildReaderSearchBoundary(boundedIndex, nextResults.length),
    results: nextResults,
  };
}

export function activateReaderSearchResult(
  session: ReaderSearchSession,
  targetIndex: number,
): ReaderSearchSession {
  if (session.status !== 'results' || session.results.length === 0) {
    return session;
  }

  const boundedIndex = Math.max(0, Math.min(session.results.length - 1, targetIndex));
  const activeResult = session.results[boundedIndex] ?? null;

  return {
    ...session,
    activeMatchId: activeResult?.id ?? null,
    activeMatchIndex: boundedIndex,
    boundary: buildReaderSearchBoundary(boundedIndex, session.results.length),
    results: setActiveReaderSearchResult(session.results, activeResult?.id ?? null),
  };
}

export function moveReaderSearchSelection(
  session: ReaderSearchSession,
  direction: -1 | 1,
): ReaderSearchSession {
  if (session.status !== 'results' || session.results.length === 0) {
    return session;
  }

  const nextIndex = session.activeMatchIndex + direction;
  if (nextIndex < 0) {
    return {
      ...session,
      boundary: 'start',
    };
  }

  if (nextIndex >= session.results.length) {
    return {
      ...session,
      boundary: 'end',
    };
  }

  return activateReaderSearchResult(session, nextIndex);
}

export function setReaderSearchVisibility(
  session: ReaderSearchSession,
  isOpen: boolean,
): ReaderSearchSession {
  return {
    ...session,
    isOpen,
  };
}

export function areReaderSearchSessionsEquivalent(
  left: ReaderSearchSession,
  right: ReaderSearchSession,
): boolean {
  if (
    left.query !== right.query ||
    left.submittedQuery !== right.submittedQuery ||
    left.normalizedQuery !== right.normalizedQuery ||
    left.status !== right.status ||
    left.isOpen !== right.isOpen ||
    left.activeMatchId !== right.activeMatchId ||
    left.activeMatchIndex !== right.activeMatchIndex ||
    left.totalMatches !== right.totalMatches ||
    left.boundary !== right.boundary ||
    left.results.length !== right.results.length
  ) {
    return false;
  }

  return left.results.every((result, index) => {
    const other = right.results[index];
    return (
      result.id === other?.id &&
      result.blockId === other?.blockId &&
      result.paragraphIndex === other?.paragraphIndex &&
      result.anchorId === other?.anchorId &&
      result.matchStart === other?.matchStart &&
      result.matchEnd === other?.matchEnd &&
      result.absoluteCharOffset === other?.absoluteCharOffset &&
      result.excerptBefore === other?.excerptBefore &&
      result.excerptMatch === other?.excerptMatch &&
      result.excerptAfter === other?.excerptAfter &&
      result.isActive === other?.isActive
    );
  });
}

export function buildReaderSearchPresentationState(
  session: ReaderSearchSession,
): SearchPresentationState {
  if (!session.isOpen) {
    return {
      countLabel: null,
      statusLabel: null,
      canGoPrevious: false,
      canGoNext: false,
      showResultsList: false,
      showHighlights: false,
    };
  }

  if (session.status === 'no-results') {
    return {
      countLabel: null,
      statusLabel: 'Совпадений нет',
      canGoPrevious: false,
      canGoNext: false,
      showResultsList: false,
      showHighlights: false,
    };
  }

  if (session.status !== 'results' || session.totalMatches <= 0) {
    return {
      countLabel: null,
      statusLabel: null,
      canGoPrevious: false,
      canGoNext: false,
      showResultsList: false,
      showHighlights: false,
    };
  }

  let statusLabel: string | null = null;
  if (session.boundary === 'start') {
    statusLabel = 'Начало списка';
  } else if (session.boundary === 'end') {
    statusLabel = 'Конец списка';
  }

  return {
    countLabel: `${session.activeMatchIndex + 1} из ${session.totalMatches} совпадений`,
    statusLabel,
    canGoPrevious: session.activeMatchIndex > 0,
    canGoNext: session.activeMatchIndex < session.totalMatches - 1,
    showResultsList: true,
    showHighlights: true,
  };
}

export function findReaderSearchBlockElement(
  root: ParentNode,
  blockId: string | null,
): HTMLElement | null {
  if (!blockId) {
    return null;
  }

  return root.querySelector<HTMLElement>(`[data-reader-search-block-id="${blockId}"]`);
}

function isReaderWhitespace(value: string): boolean {
  return /\s/u.test(value);
}

function hasMeasurableReaderRect(rect: DOMRect | DOMRectReadOnly): boolean {
  return [rect.top, rect.bottom, rect.height, rect.left, rect.right, rect.width].some(
    (value) => Number.isFinite(value) && value !== 0,
  );
}

function buildNormalizedReaderCharacterMap(element: HTMLElement): NormalizedReaderCharacter[] {
  const characters: NormalizedReaderCharacter[] = [];
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let nextNode = walker.nextNode();
  let hasVisibleText = false;
  let pendingWhitespace: { node: Text; offset: number } | null = null;

  while (nextNode) {
    const textNode = nextNode as Text;
    const text = textNode.data;

    for (let index = 0; index < text.length; index += 1) {
      const character = text[index] ?? '';
      if (isReaderWhitespace(character)) {
        if (!hasVisibleText) {
          continue;
        }

        pendingWhitespace ??= {
          node: textNode,
          offset: index,
        };
        continue;
      }

      if (pendingWhitespace) {
        characters.push({
          startContainer: pendingWhitespace.node,
          startOffset: pendingWhitespace.offset,
          endContainer: textNode,
          endOffset: index,
        });
        pendingWhitespace = null;
      }

      characters.push({
        startContainer: textNode,
        startOffset: index,
        endContainer: textNode,
        endOffset: index + 1,
      });
      hasVisibleText = true;
    }

    nextNode = walker.nextNode();
  }

  return characters;
}

export function clearActiveReaderSearchResult(root: ParentNode | null | undefined): void {
  if (!root) {
    return;
  }

  root
    .querySelectorAll<HTMLElement>(`[data-reader-search-active-match-id]`)
    .forEach((element) => {
      const parent = element.parentNode;
      if (!parent) {
        return;
      }

      while (element.firstChild) {
        parent.insertBefore(element.firstChild, element);
      }

      element.remove();
      parent.normalize();
    });
}

export function findReaderParagraphByIndex(
  root: ParentNode,
  paragraphIndex: number | null,
): HTMLElement | null {
  if (paragraphIndex === null || paragraphIndex < 0) {
    return null;
  }

  return (
    root.querySelector<HTMLElement>(`[data-reader-paragraph-index="${paragraphIndex}"]`) ??
    root.querySelector<HTMLElement>(`#paragraph-${paragraphIndex}`)
  );
}

export function markActiveReaderSearchResult(
  root: ParentNode,
  result: MatchResult | null,
): HTMLElement | null {
  clearActiveReaderSearchResult(root);
  if (!result) {
    return null;
  }

  const blockElement =
    findReaderParagraphByIndex(root, result.paragraphIndex) ??
    findReaderSearchBlockElement(root, result.blockId);
  if (!blockElement) {
    return null;
  }

  const characters = buildNormalizedReaderCharacterMap(blockElement);
  const startCharacter = characters[result.matchStart];
  const endCharacter = characters[result.matchEnd - 1];
  if (!startCharacter || !endCharacter) {
    return blockElement;
  }

  const range = blockElement.ownerDocument.createRange();
  range.setStart(startCharacter.startContainer, startCharacter.startOffset);
  range.setEnd(endCharacter.endContainer, endCharacter.endOffset);
  if (range.collapsed) {
    return blockElement;
  }

  const marker = blockElement.ownerDocument.createElement('mark');
  marker.className = 'reader-search-active-hit';
  marker.dataset[READER_SEARCH_ACTIVE_MATCH_DATASET_KEY] = result.id;

  const fragment = range.extractContents();
  marker.append(fragment);
  range.insertNode(marker);

  if (!hasMeasurableReaderRect(marker.getBoundingClientRect())) {
    Object.defineProperty(marker, 'getBoundingClientRect', {
      configurable: true,
      value: () => blockElement.getBoundingClientRect(),
    });
  }

  return marker;
}
