'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { AuthRequiredError, ApiError, redirectToLogin } from '@/lib/api/client';
import { getReaderState, saveReaderState } from '@/lib/api/personalization';
import type {
  ReaderContentWidth,
  ReaderFontFamily,
  ReaderLineHeight,
  ReaderLocator,
  ReaderPreferencesV1,
  ReaderState,
  ReaderTextScale,
  ReaderTheme,
} from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
  ReaderResumeTarget,
  ReaderSavedPlace,
} from '@/lib/types/reader';

import type { ReaderSelectionSnapshot } from './reader-selection';

export const STANDARD_READER_PAGE_CHAR_LIMIT = 1800;

const READER_PARAGRAPH_SELECTOR = 'p, li, h2, h3, h4, h5, h6, pre, .fb2-line';
const READER_SEARCH_BLOCK_DATASET_KEY = 'readerSearchBlockId';
const READER_SEARCH_ACTIVE_MATCH_DATASET_KEY = 'readerSearchActiveMatchId';
const READER_PREFERENCES_V1_KEY = 'reader_preferences_v1';

const READER_THEME_VALUES = ['light', 'sepia', 'dark'] as const;
const READER_FONT_FAMILY_VALUES = ['serif', 'sans'] as const;
const READER_TEXT_SCALE_VALUES = ['compact', 'default', 'relaxed'] as const;
const READER_LINE_HEIGHT_VALUES = ['compact', 'normal', 'relaxed'] as const;
const READER_CONTENT_WIDTH_VALUES = ['narrow', 'standard', 'wide'] as const;

export const DEFAULT_READER_PREFERENCES_V1: ReaderPreferencesV1 = {
  theme: 'light',
  font_family: 'serif',
  text_scale: 'default',
  line_height: 'normal',
  content_width: 'standard',
};

type NormalizedReaderCharacter = {
  startContainer: Text;
  startOffset: number;
  endContainer: Text;
  endOffset: number;
};

function isReaderPreferenceValue<TValue extends string>(
  value: unknown,
  allowedValues: readonly TValue[],
): value is TValue {
  return typeof value === 'string' && allowedValues.includes(value as TValue);
}

function coerceReaderTheme(value: unknown, fallback: ReaderTheme): ReaderTheme {
  return isReaderPreferenceValue(value, READER_THEME_VALUES) ? value : fallback;
}

function coerceReaderFontFamily(
  value: unknown,
  fallback: ReaderFontFamily,
): ReaderFontFamily {
  return isReaderPreferenceValue(value, READER_FONT_FAMILY_VALUES) ? value : fallback;
}

function coerceReaderTextScale(value: unknown, fallback: ReaderTextScale): ReaderTextScale {
  return isReaderPreferenceValue(value, READER_TEXT_SCALE_VALUES) ? value : fallback;
}

function coerceReaderLineHeight(
  value: unknown,
  fallback: ReaderLineHeight,
): ReaderLineHeight {
  return isReaderPreferenceValue(value, READER_LINE_HEIGHT_VALUES) ? value : fallback;
}

function coerceReaderContentWidth(
  value: unknown,
  fallback: ReaderContentWidth,
): ReaderContentWidth {
  return isReaderPreferenceValue(value, READER_CONTENT_WIDTH_VALUES) ? value : fallback;
}

export function normalizeReaderPreferencesV1(
  value: unknown,
  fallbackPreferences: Partial<ReaderPreferencesV1> | null = null,
): ReaderPreferencesV1 {
  const rawViewPreferences = isRecord(value) ? value : {};
  const rawCanonicalPreferences = isRecord(rawViewPreferences[READER_PREFERENCES_V1_KEY])
    ? rawViewPreferences[READER_PREFERENCES_V1_KEY]
    : {};

  return {
    theme: coerceReaderTheme(
      rawCanonicalPreferences.theme ?? rawViewPreferences.theme ?? fallbackPreferences?.theme,
      DEFAULT_READER_PREFERENCES_V1.theme,
    ),
    font_family: coerceReaderFontFamily(
      rawCanonicalPreferences.font_family ??
        rawViewPreferences.font_family ??
        fallbackPreferences?.font_family,
      DEFAULT_READER_PREFERENCES_V1.font_family,
    ),
    text_scale: coerceReaderTextScale(
      rawCanonicalPreferences.text_scale ??
        rawViewPreferences.text_scale ??
        fallbackPreferences?.text_scale,
      DEFAULT_READER_PREFERENCES_V1.text_scale,
    ),
    line_height: coerceReaderLineHeight(
      rawCanonicalPreferences.line_height ??
        rawViewPreferences.line_height ??
        fallbackPreferences?.line_height,
      DEFAULT_READER_PREFERENCES_V1.line_height,
    ),
    content_width: coerceReaderContentWidth(
      rawCanonicalPreferences.content_width ??
        rawViewPreferences.content_width ??
        fallbackPreferences?.content_width,
      DEFAULT_READER_PREFERENCES_V1.content_width,
    ),
  };
}

export function resolveEffectiveReaderPreferencesV1(
  currentViewPreferences: unknown,
  latestUserDefaults: Partial<ReaderPreferencesV1> | null = null,
): ReaderPreferencesV1 {
  return normalizeReaderPreferencesV1(currentViewPreferences, latestUserDefaults);
}

export function mergeReaderPreferencesIntoViewPreferences(
  viewPreferences: Record<string, unknown>,
  preferences: ReaderPreferencesV1,
): Record<string, unknown> {
  return {
    ...viewPreferences,
    [READER_PREFERENCES_V1_KEY]: {
      theme: preferences.theme,
      font_family: preferences.font_family,
      text_scale: preferences.text_scale,
      line_height: preferences.line_height,
      content_width: preferences.content_width,
    },
  };
}

export function areReaderPreferencesEqual(
  left: ReaderPreferencesV1,
  right: ReaderPreferencesV1,
): boolean {
  return (
    left.theme === right.theme &&
    left.font_family === right.font_family &&
    left.text_scale === right.text_scale &&
    left.line_height === right.line_height &&
    left.content_width === right.content_width
  );
}

export type ReaderSearchStatus = 'idle' | 'results' | 'no-results';
export type ReaderSearchBoundary = 'none' | 'start' | 'end';

export type ReaderPositionMetrics = {
  paragraphIndex: number | null;
  charOffset: number;
  chunkOffset: number;
  chunkLimit: number;
  pageNumber: number;
  totalPages: number;
  progressPercent: number;
};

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

      parent.removeChild(element);
      parent.normalize();
    });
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

export function scrollReaderTargetIntoView(
  container: HTMLElement | null | undefined,
  target: HTMLElement | null | undefined,
  options?: { center?: boolean },
): boolean {
  if (!container || !target) {
    return false;
  }

  const containerRect = container.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const containerTop = containerRect.top;
  const targetTop = targetRect.top;

  if (!Number.isFinite(containerTop) || !Number.isFinite(targetTop)) {
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({
        block: options?.center ? 'center' : 'start',
        behavior: 'auto',
      });
      return true;
    }

    return false;
  }

  const targetOffsetTop = targetTop - containerTop + container.scrollTop;
  const targetHeight = Number.isFinite(targetRect.height) ? Math.max(0, targetRect.height) : 0;
  const containerHeight = Number.isFinite(container.clientHeight)
    ? Math.max(0, container.clientHeight)
    : 0;
  const containerScrollHeight = Number.isFinite(container.scrollHeight)
    ? Math.max(0, container.scrollHeight)
    : 0;

  if (containerHeight === 0 && containerScrollHeight === 0) {
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({
        block: options?.center ? 'center' : 'start',
        behavior: 'auto',
      });
      return true;
    }

    return false;
  }

  const centeredOffset = options?.center
    ? targetOffsetTop - Math.max(0, (containerHeight - targetHeight) / 2)
    : targetOffsetTop;
  const rawNextScrollTop = Math.max(0, centeredOffset);
  const maxScrollTop = Math.max(
    0,
    (containerScrollHeight || rawNextScrollTop + containerHeight) - containerHeight,
  );

  container.scrollTop = Math.min(maxScrollTop, rawNextScrollTop);
  return true;
}

export function formatDateTime(value: string | null): string {
  if (!value) {
    return 'ещё нет активности';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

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

function getDefaultLocator(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
  preciseLocator: ReaderLocator | null = null,
): Record<string, unknown> {
  if (currentPlace?.anchorId) {
    const baseLocator = {
      anchor_id: currentPlace.anchorId,
      navigation_mode: 'chapters',
      navigation_label: currentPlace.label,
      navigation_hint: currentPlace.hint,
      reader_type: descriptor.reader_type,
    };

    return preciseLocator ? { ...baseLocator, ...preciseLocator } : baseLocator;
  }

  const baseLocator = {
    navigation_mode:
      descriptor.content?.mime_type === 'text/html' ? 'html-document' : 'full-document',
    navigation_label: currentPlace?.label ?? null,
    navigation_hint: currentPlace?.hint ?? null,
    reader_type: descriptor.reader_type,
  };

  return preciseLocator ? { ...baseLocator, ...preciseLocator } : baseLocator;
}

export function getStateCurrentPlace(state: ReaderState | null): ReaderCurrentPlace | null {
  if (!state) {
    return null;
  }

  const anchorId =
    typeof state.current_locator.anchor_id === 'string'
      ? state.current_locator.anchor_id.trim() || null
      : null;
  const label = state.current_place_label?.trim() || null;
  const hint = state.current_place_hint?.trim() || null;

  if (!label && !hint && !anchorId) {
    return null;
  }

  return {
    label: label ?? 'Последнее место',
    hint,
    anchorId,
  };
}

export function splitPlainText(text: string): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((segment) => segment.trim())
    .filter(Boolean);

  if (paragraphs.length > 0) {
    return paragraphs;
  }

  return text
    .split('\n')
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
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

function getReaderPositionMetricsForCharCount(
  totalChars: number,
  locator: Record<string, unknown> | null | undefined,
  fallbackProgressPercent: number | null = null,
): ReaderPositionMetrics {
  const chunkLimit = Math.max(
    1,
    coerceFiniteInteger(locator?.chunk_limit) ?? STANDARD_READER_PAGE_CHAR_LIMIT,
  );
  const totalPages = Math.max(1, Math.ceil(Math.max(totalChars, 1) / chunkLimit));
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
  const charOffset = Math.min(totalChars, rawCharOffset);
  const chunkOffset = Math.min(
    totalChars,
    Math.max(0, rawChunkOffset || buildChunkOffset(charOffset, chunkLimit)),
  );
  const pageNumber = Math.min(totalPages, Math.floor(chunkOffset / chunkLimit) + 1);
  const progressPercent =
    totalChars > 0
      ? clampProgressPercent((charOffset / totalChars) * 100)
      : clampProgressPercent(fallbackProgressPercent ?? 0);

  return {
    paragraphIndex: paragraphIndex !== null && paragraphIndex >= 0 ? paragraphIndex : null,
    charOffset,
    chunkOffset,
    chunkLimit,
    pageNumber,
    totalPages,
    progressPercent,
  };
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

export function formatReaderPageLabel(pageNumber: number, totalPages: number): string {
  return `Страница ${pageNumber} из ${totalPages}`;
}

export function buildReaderProgressLabel(metrics: ReaderPositionMetrics): string {
  return `${formatReaderPageLabel(metrics.pageNumber, metrics.totalPages)} · ${metrics.progressPercent}%`;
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

export function findVisibleReaderParagraph(
  container: HTMLElement,
  paragraphs: ReaderParagraphElement[],
): ReaderParagraphElement | null {
  if (paragraphs.length === 0) {
    return null;
  }

  const containerTop = container.getBoundingClientRect().top;
  const visibleParagraph = paragraphs.find(({ element }) => {
    const rect = element.getBoundingClientRect();
    return rect.bottom > containerTop + 12;
  });

  return visibleParagraph ?? paragraphs.at(-1) ?? null;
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

  return buildReaderPositionMetrics(
    descriptor,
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

export function buildSavedPlaceId(currentPlace: ReaderCurrentPlace): string {
  return currentPlace.anchorId ? `anchor:${currentPlace.anchorId}` : `label:${currentPlace.label}`;
}

function buildSelectionSavedPlaceId(
  currentPlace: ReaderCurrentPlace,
  selection: Pick<ReaderSelectionSnapshot, 'fullText' | 'fragment'>,
): string {
  const baseId = buildSavedPlaceId(currentPlace);
  const selectionKey = encodeURIComponent(
    selection.fullText.trim() || selection.fragment.trim() || currentPlace.label,
  ).slice(0, 160);
  return `selection:${baseId}:${selectionKey}`;
}

export function buildSavedPlaceFromSelection(
  currentPlace: ReaderCurrentPlace,
  selection: Pick<ReaderSelectionSnapshot, 'label' | 'fragment' | 'fullText'> | null,
): ReaderSavedPlace {
  if (!selection) {
    return {
      id: buildSavedPlaceId(currentPlace),
      label: currentPlace.label,
      hint: currentPlace.hint,
      anchorId: currentPlace.anchorId,
      chunkOffset: null,
      chunkLimit: null,
      createdAt: new Date().toISOString(),
    };
  }

  const hintParts = [currentPlace.label, currentPlace.hint].filter(
    (part, index, parts): part is string => Boolean(part) && parts.indexOf(part) === index,
  );

  return {
    id: buildSelectionSavedPlaceId(currentPlace, selection),
    label: selection.label,
    hint: hintParts.length > 0 ? hintParts.join(' · ') : null,
    anchorId: currentPlace.anchorId,
    chunkOffset: null,
    chunkLimit: null,
    createdAt: new Date().toISOString(),
  };
}

export function sanitizeSavedPlaces(places: ReaderSavedPlace[]): ReaderSavedPlace[] {
  const uniquePlaces = new Map<string, ReaderSavedPlace>();

  function buildSemanticPlaceKey(place: ReaderSavedPlace): string {
    return [
      place.anchorId ?? '',
      place.label.trim().toLocaleLowerCase(),
      place.hint?.trim().toLocaleLowerCase() ?? '',
      place.chunkOffset ?? '',
      place.chunkLimit ?? '',
    ].join('::');
  }

  for (const place of places) {
    if (!place.id.trim()) {
      continue;
    }

    uniquePlaces.set(buildSemanticPlaceKey(place), place);
  }

  return Array.from(uniquePlaces.values())
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, 100);
}

function parseSavedPlaces(viewPreferences: Record<string, unknown>): ReaderSavedPlace[] {
  const rawPlaces = viewPreferences.saved_places;
  if (!Array.isArray(rawPlaces)) {
    return [];
  }

  const parsedPlaces = rawPlaces.flatMap((rawPlace) => {
    if (!isRecord(rawPlace)) {
      return [];
    }

    const id = typeof rawPlace.id === 'string' ? rawPlace.id.trim() : '';
    const label = typeof rawPlace.label === 'string' ? rawPlace.label.trim() : '';
    const createdAt =
      typeof rawPlace.created_at === 'string' ? rawPlace.created_at : new Date(0).toISOString();
    const hint =
      typeof rawPlace.hint === 'string' && rawPlace.hint.trim() ? rawPlace.hint.trim() : null;
    const anchorId =
      typeof rawPlace.anchor_id === 'string' && rawPlace.anchor_id.trim()
        ? rawPlace.anchor_id.trim()
        : null;
    const rawChunkOffset = rawPlace.chunk_offset;
    const rawChunkLimit = rawPlace.chunk_limit;
    const chunkOffset =
      rawChunkOffset === null || rawChunkOffset === undefined || rawChunkOffset === ''
        ? null
        : Number(rawChunkOffset);
    const chunkLimit =
      rawChunkLimit === null || rawChunkLimit === undefined || rawChunkLimit === ''
        ? null
        : Number(rawChunkLimit);

    if (!id || !label) {
      return [];
    }

    return [
      {
        id,
        label,
        hint,
        anchorId,
        chunkOffset:
          typeof chunkOffset === 'number' && Number.isFinite(chunkOffset) ? chunkOffset : null,
        chunkLimit:
          typeof chunkLimit === 'number' && Number.isFinite(chunkLimit) && chunkLimit > 0
            ? chunkLimit
            : null,
        createdAt,
      } satisfies ReaderSavedPlace,
    ];
  });

  return sanitizeSavedPlaces(parsedPlaces);
}

function hasOwnViewPreference(viewPreferences: Record<string, unknown>, key: string): boolean {
  return Object.hasOwn(viewPreferences, key);
}

export function serializeSavedPlaces(places: ReaderSavedPlace[]): Array<Record<string, unknown>> {
  return places.map((place) => ({
    id: place.id,
    label: place.label,
    hint: place.hint,
    anchor_id: place.anchorId,
    chunk_offset: place.chunkOffset,
    chunk_limit: place.chunkLimit,
    created_at: place.createdAt,
  }));
}

function ensureSavedPlacesViewPreferences(
  viewPreferences: Record<string, unknown>,
  fallbackSavedPlaces: ReaderSavedPlace[],
): Record<string, unknown> {
  if (fallbackSavedPlaces.length === 0 || hasOwnViewPreference(viewPreferences, 'saved_places')) {
    return viewPreferences;
  }

  return {
    ...viewPreferences,
    saved_places: serializeSavedPlaces(fallbackSavedPlaces),
  };
}

export function mergeSavedPlaces(
  viewPreferences: Record<string, unknown>,
  fallbackSavedPlaces: ReaderSavedPlace[],
): ReaderSavedPlace[] {
  const remoteSavedPlaces = parseSavedPlaces(viewPreferences);

  if (fallbackSavedPlaces.length === 0) {
    return remoteSavedPlaces;
  }

  if (remoteSavedPlaces.length === 0) {
    return fallbackSavedPlaces;
  }

  return sanitizeSavedPlaces([...remoteSavedPlaces, ...fallbackSavedPlaces]);
}

export function buildSavedPlaceHref(basePath: string, place: ReaderSavedPlace): string {
  if (place.anchorId) {
    return `#${place.anchorId}`;
  }

  return basePath;
}

export function computeProgressPercent(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
): number {
  if (!currentPlace?.anchorId || descriptor.chapters.length === 0) {
    return 0;
  }

  const chapterIndex = descriptor.chapters.findIndex(
    (chapter) => chapter.id === currentPlace.anchorId,
  );
  if (chapterIndex <= 0) {
    return 0;
  }

  return Math.min(99, Math.round((chapterIndex / descriptor.chapters.length) * 100));
}

export function buildReaderStatePayload(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
  savedPlaces: ReaderSavedPlace[],
  existingViewPreferences: Record<string, unknown>,
  catalogReturnHref: string | null,
  preciseLocator: ReaderLocator | null = null,
  progressPercentOverride: number | null = null,
): {
  current_locator: Record<string, unknown>;
  progress_percent: number;
  view_preferences: Record<string, unknown>;
} {
  return {
    current_locator: getDefaultLocator(descriptor, currentPlace, preciseLocator),
    progress_percent: progressPercentOverride ?? computeProgressPercent(descriptor, currentPlace),
    view_preferences: {
      ...existingViewPreferences,
      reader_type: descriptor.reader_type,
      source_format: descriptor.source_format,
      ...(catalogReturnHref ? { catalog_return_href: catalogReturnHref } : {}),
      saved_places: serializeSavedPlaces(savedPlaces),
    },
  };
}

export function buildResumeTarget(
  basePath: string,
  descriptor: ReaderDescriptor,
  state: ReaderState | null,
): ReaderResumeTarget | null {
  const currentPlace = getStateCurrentPlace(state);
  if (!currentPlace || !state?.has_meaningful_progress) {
    return null;
  }

  if (!currentPlace.anchorId) {
    return {
      ...currentPlace,
      href: basePath,
    };
  }

  const hasKnownAnchor = descriptor.chapters.some(
    (chapter) => chapter.id === currentPlace.anchorId,
  );

  return {
    ...currentPlace,
    href: hasKnownAnchor ? `#${currentPlace.anchorId}` : basePath,
  };
}

export function useHydrateReaderState(
  contentItemId: string,
  setActiveSection: React.Dispatch<React.SetStateAction<ReaderCurrentPlace | null>>,
) {
  const [persistedReaderState, setPersistedReaderState] = useState<ReaderState | null>(null);
  const [readerStateHydrated, setReaderStateHydrated] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState<ReaderSavedPlace[]>([]);
  const savedPlacesRef = useRef<ReaderSavedPlace[]>([]);

  useEffect(() => {
    savedPlacesRef.current = savedPlaces;
  }, [savedPlaces]);

  useEffect(() => {
    let cancelled = false;

    async function hydrateReaderState() {
      try {
        const state = await getReaderState(contentItemId);
        if (cancelled) {
          return;
        }

        const savedPlace = getStateCurrentPlace(state);
        const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, savedPlacesRef.current);
        setPersistedReaderState({
          ...state,
          view_preferences: ensureSavedPlacesViewPreferences(
            state.view_preferences,
            mergedSavedPlaces,
          ),
        });
        setSavedPlaces(mergedSavedPlaces);
        if (savedPlace) {
          setActiveSection(savedPlace);
        }
      } catch (error) {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
          return;
        }

        if (!(error instanceof ApiError && error.status === 404) && !cancelled) {
          setPersistedReaderState(null);
          setSavedPlaces([]);
        }
      } finally {
        if (!cancelled) {
          setReaderStateHydrated(true);
        }
      }
    }

    void hydrateReaderState();

    return () => {
      cancelled = true;
    };
  }, [contentItemId, setActiveSection]);

  return {
    persistedReaderState,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  };
}

export function useTrackHtmlActiveSection(
  descriptor: ReaderDescriptor,
  setActiveSection: React.Dispatch<React.SetStateAction<ReaderCurrentPlace | null>>,
  isZenMode: boolean,
) {
  useEffect(() => {
    if (descriptor.content?.mime_type !== 'text/html' || !descriptor.content?.html) {
      return;
    }

    if (globalThis.window === undefined || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const sectionElements = Array.from(
      document.querySelectorAll<HTMLElement>('.reader-document-html [id]'),
    ).filter((element) => element.id.trim().length > 0);

    if (sectionElements.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries.filter((entry) => entry.isIntersecting);
        if (visibleEntries.length === 0) {
          return;
        }

        const sortedEntries = [...visibleEntries].sort(
          (left, right) => left.boundingClientRect.top - right.boundingClientRect.top,
        );
        const closestEntry = sortedEntries[0];
        const element = closestEntry.target as HTMLElement;
        const chapter = descriptor.chapters.find((item) => item.id === element.id);

        setActiveSection({
          label: chapter?.title ?? 'Последнее место',
          hint: chapter ? getChapterHint(descriptor, chapter.id) : null,
          anchorId: element.id,
        });
      },
      {
        rootMargin: '-18% 0px -60% 0px',
        threshold: [0, 0.15, 0.35, 0.65],
      },
    );

    sectionElements.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
    };
  }, [descriptor, isZenMode, setActiveSection]);
}

export function useResumeAnchorScroll(
  readerStateHydrated: boolean,
  locator: Record<string, unknown> | null | undefined,
  scrollKey = 'default',
) {
  const lastScrollKeyRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (!readerStateHydrated || globalThis.window === undefined) {
      return;
    }

    const paragraphIndex = coerceFiniteInteger(locator?.paragraph_index);
    const anchorId =
      typeof locator?.anchor_id === 'string' && locator.anchor_id.trim().length > 0
        ? locator.anchor_id.trim()
        : null;

    if (paragraphIndex === null && !anchorId) {
      return;
    }

    const anchorTarget = anchorId ? document.getElementById(anchorId) : null;
    const paragraphTarget = anchorTarget ? null : findReaderParagraphByIndex(document, paragraphIndex);
    const target = anchorTarget ?? paragraphTarget;
    const nextScrollKey = anchorTarget
      ? `${scrollKey}:anchor:${anchorId}`
      : `${scrollKey}:paragraph:${paragraphIndex}`;

    if (lastScrollKeyRef.current === nextScrollKey) {
      return;
    }

    if (!target || typeof target.scrollIntoView !== 'function') {
      return;
    }

    const scrollContainer = target.closest<HTMLElement>('.reader-body');
    if (!scrollReaderTargetIntoView(scrollContainer, target)) {
      target.scrollIntoView({ block: 'start', behavior: 'auto' });
    }
    lastScrollKeyRef.current = nextScrollKey;
  }, [locator, readerStateHydrated, scrollKey]);
}

export function usePersistReaderProgress({
  catalogReturnHref,
  contentItemId,
  currentLocator,
  currentLocationSignature,
  currentPlace,
  currentProgressPercent,
  defaultLocationSignature,
  descriptor,
  persistedReaderState,
  persistedViewPreferences,
  readerStateHydrated,
  savedPlaces,
  setPersistedReaderState,
  setSavedPlaces,
}: {
  catalogReturnHref: string | null;
  contentItemId: string;
  currentLocator: ReaderLocator | null;
  currentLocationSignature: string | null;
  currentPlace: ReaderCurrentPlace | null;
  currentProgressPercent: number;
  defaultLocationSignature: string | null;
  descriptor: ReaderDescriptor;
  persistedReaderState: ReaderState | null;
  persistedViewPreferences: Record<string, unknown>;
  readerStateHydrated: boolean;
  savedPlaces: ReaderSavedPlace[];
  setPersistedReaderState: React.Dispatch<React.SetStateAction<ReaderState | null>>;
  setSavedPlaces: React.Dispatch<React.SetStateAction<ReaderSavedPlace[]>>;
}) {
  const lastPersistedLocationRef = useRef<string | null>(null);
  const savedPlacesRef = useRef(savedPlaces);

  useEffect(() => {
    savedPlacesRef.current = savedPlaces;
  }, [savedPlaces]);

  useEffect(() => {
    lastPersistedLocationRef.current = buildLocationSignature(
      getStateCurrentPlace(persistedReaderState),
      buildReaderPositionMetrics(
        descriptor,
        persistedReaderState?.current_locator,
        persistedReaderState?.progress_percent ?? null,
      ),
    );
  }, [descriptor, persistedReaderState]);

  useEffect(() => {
    if (!readerStateHydrated || currentLocationSignature === null || !currentPlace) {
      return;
    }

    if (!persistedReaderState && currentLocationSignature === defaultLocationSignature) {
      return;
    }

    if (lastPersistedLocationRef.current === currentLocationSignature) {
      return;
    }

    const payload = buildReaderStatePayload(
      descriptor,
      currentPlace,
      savedPlaces,
      persistedViewPreferences,
      catalogReturnHref,
      currentLocator,
      currentProgressPercent,
    );

    void saveReaderState(contentItemId, payload)
      .then((state) => {
        const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, savedPlacesRef.current);
        const normalizedViewPreferences = ensureSavedPlacesViewPreferences(
          state.view_preferences,
          mergedSavedPlaces,
        );
        lastPersistedLocationRef.current = currentLocationSignature;
        setPersistedReaderState({
          ...state,
          current_locator: mergePreciseReaderLocator(state.current_locator, currentLocator),
          view_preferences: normalizedViewPreferences,
        });
        setSavedPlaces(mergedSavedPlaces);
      })
      .catch((error) => {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
        }
      });
  }, [
    catalogReturnHref,
    contentItemId,
    currentLocator,
    currentLocationSignature,
    currentPlace,
    currentProgressPercent,
    defaultLocationSignature,
    descriptor,
    persistedReaderState,
    persistedViewPreferences,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  ]);
}
