'use client';

function normalizeReaderText(text: string): string {
  return text.replaceAll(/\s+/g, ' ').trim();
}

function shortenReaderText(text: string, maxLength = 88): string | null {
  const normalized = normalizeReaderText(text);
  if (!normalized) {
    return null;
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }

  const shortened = normalized.slice(0, maxLength);
  const lastSpace = shortened.lastIndexOf(' ');
  const preview = lastSpace > 24 ? shortened.slice(0, lastSpace) : shortened;
  return `${preview}…`;
}

function isNodeWithinElement(node: Node | null, element: HTMLElement | null): boolean {
  if (!node || !element) {
    return false;
  }

  const candidate = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;
  return candidate instanceof Node ? element.contains(candidate) : false;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export type ZenFontScale = 'compact' | 'default' | 'relaxed';

export type ReaderSelectionSnapshot = {
  label: string;
  fragment: string;
  fullText: string;
  paragraphIndex?: number | null;
  charOffset?: number | null;
  position: {
    top: number;
    left: number;
    placement: 'above' | 'below';
  } | null;
};

export function clearZenFrontMatterMarks(element: HTMLElement | null) {
  element?.querySelectorAll<HTMLElement>('[data-zen-frontmatter="true"]').forEach((node) => {
    node.hidden = false;
    delete node.dataset.zenFrontmatter;
  });
}

export function syncZenFrontMatterVisibility(element: HTMLElement | null, isHidden: boolean) {
  element?.querySelectorAll<HTMLElement>('[data-zen-frontmatter="true"]').forEach((node) => {
    node.hidden = isHidden;
  });
}

export function markZenFrontMatter(element: HTMLElement | null): boolean {
  if (!element) {
    return false;
  }

  clearZenFrontMatterMarks(element);

  const children = Array.from(element.children) as HTMLElement[];
  let markedCount = 0;

  for (const child of children) {
    const tagName = child.tagName.toLowerCase();
    const text = normalizeReaderText(child.textContent ?? '');
    const paragraphTexts = Array.from(child.querySelectorAll('p'))
      .map((node) => normalizeReaderText(node.textContent ?? ''))
      .filter(Boolean);
    const containsHeading =
      /^h[1-6]$/.test(tagName) || child.querySelector('h1, h2, h3, h4, h5, h6') !== null;
    const containsBlockquote =
      tagName === 'blockquote' || child.querySelector('blockquote') !== null;
    const hasLongParagraph = paragraphTexts.some((paragraph) => paragraph.length >= 160);
    const hasManyParagraphs = paragraphTexts.length > 1;
    const looksLikeLongSection = text.length >= 220 || hasLongParagraph || hasManyParagraphs;
    const isShortParagraph = tagName === 'p' && text.length > 0 && text.length <= 140;
    const isShortContainer = text.length > 0 && text.length <= 120 && paragraphTexts.length <= 1;
    const looksLikeFrontMatter =
      containsHeading ||
      containsBlockquote ||
      isShortParagraph ||
      isShortContainer ||
      child.classList.contains('fb2-spacer');

    if (tagName === 'section' && looksLikeLongSection) {
      break;
    }

    if (!looksLikeFrontMatter) {
      break;
    }

    child.dataset.zenFrontmatter = 'true';
    markedCount += 1;

    if (markedCount >= 6) {
      break;
    }
  }

  return markedCount > 0;
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof globalThis.navigator?.clipboard?.writeText === 'function') {
    await globalThis.navigator.clipboard.writeText(text);
    return;
  }

  throw new Error('Clipboard is unavailable.');
}

export function readSelectionSnapshotFromElement(
  element: HTMLElement | null,
): ReaderSelectionSnapshot | null {
  if (!element || typeof globalThis.getSelection !== 'function') {
    return null;
  }

  const selection = globalThis.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return null;
  }

  const normalizedText = normalizeReaderText(selection.toString());
  if (!normalizedText) {
    return null;
  }

  const range = selection.getRangeAt(0);
  if (
    !isNodeWithinElement(range.commonAncestorContainer, element) ||
    !isNodeWithinElement(selection.anchorNode, element) ||
    !isNodeWithinElement(selection.focusNode, element)
  ) {
    return null;
  }

  let position: ReaderSelectionSnapshot['position'] = null;
  if (
    typeof globalThis.window !== 'undefined' &&
    typeof range.getBoundingClientRect === 'function'
  ) {
    const rect = range.getBoundingClientRect();
    const hasRect = [rect.top, rect.left, rect.bottom, rect.right, rect.width, rect.height].some(
      (value) => Number.isFinite(value) && value !== 0,
    );

    if (hasRect) {
      const padding = 16;
      const prefersAbove = rect.top > 180;
      position = {
        top: prefersAbove
          ? clamp(rect.top - 10, padding, globalThis.window.innerHeight - padding)
          : clamp(rect.bottom + 10, padding, globalThis.window.innerHeight - padding),
        left: clamp(rect.left + rect.width / 2, padding, globalThis.window.innerWidth - padding),
        placement: prefersAbove ? 'above' : 'below',
      };
    }
  }

  const label = shortenReaderText(normalizedText, 72);
  const fragment = shortenReaderText(normalizedText, 280);
  if (!label || !fragment) {
    return null;
  }

  let paragraphIndex: number | null = null;
  let charOffset: number | null = null;
  const startNode = range.startContainer ?? selection.anchorNode ?? range.commonAncestorContainer;
  const startElement = startNode
    ? startNode.nodeType === Node.ELEMENT_NODE
      ? (startNode as HTMLElement)
      : startNode.parentElement
    : null;
  const paragraphElement = startElement?.closest<HTMLElement>('[data-reader-paragraph-index]');
  if (paragraphElement && element.contains(paragraphElement)) {
    const parsedIndex = Number(paragraphElement.dataset.readerParagraphIndex);
    const parsedOffset = Number(paragraphElement.dataset.readerCharOffset);
    if (Number.isFinite(parsedIndex) && parsedIndex >= 0) {
      paragraphIndex = Math.trunc(parsedIndex);
    }
    if (Number.isFinite(parsedOffset) && parsedOffset >= 0) {
      charOffset = Math.trunc(parsedOffset);
    }
  }

  return {
    label,
    fragment,
    fullText: normalizedText,
    paragraphIndex,
    charOffset,
    position,
  };
}

export function clearBrowserSelection() {
  if (typeof globalThis.getSelection !== 'function') {
    return;
  }

  globalThis.getSelection()?.removeAllRanges?.();
}
