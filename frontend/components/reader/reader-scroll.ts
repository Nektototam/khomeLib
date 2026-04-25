'use client';

import { useLayoutEffect, useRef } from 'react';

import { findReaderParagraphByIndex } from './reader-search';

function scrollElementIntoView(target: HTMLElement, center = false): boolean {
  if (typeof target.scrollIntoView !== 'function') {
    return false;
  }

  target.scrollIntoView({
    block: center ? 'center' : 'start',
    behavior: 'auto',
  });
  return true;
}

function getNormalizedExtent(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function resolveScrollTop(
  container: HTMLElement,
  target: HTMLElement,
  center: boolean,
): number | null {
  const containerRect = container.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const containerTop = containerRect.top;
  const targetTop = targetRect.top;

  if (!Number.isFinite(containerTop) || !Number.isFinite(targetTop)) {
    return null;
  }

  const targetOffsetTop = targetTop - containerTop + container.scrollTop;
  const targetHeight = getNormalizedExtent(targetRect.height);
  const containerHeight = getNormalizedExtent(container.clientHeight);
  const containerScrollHeight = getNormalizedExtent(container.scrollHeight);

  if (containerHeight === 0 && containerScrollHeight === 0) {
    return null;
  }

  const centeredOffset = center
    ? targetOffsetTop - Math.max(0, (containerHeight - targetHeight) / 2)
    : targetOffsetTop;
  const rawNextScrollTop = Math.max(0, centeredOffset);
  const maxScrollTop = Math.max(
    0,
    (containerScrollHeight || rawNextScrollTop + containerHeight) - containerHeight,
  );

  return Math.min(maxScrollTop, rawNextScrollTop);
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

function resolveResumeAnchorId(locator: Record<string, unknown> | null | undefined): string | null {
  if (typeof locator?.anchor_id !== 'string') {
    return null;
  }

  const anchorId = locator.anchor_id.trim();
  return anchorId.length > 0 ? anchorId : null;
}

function resolveResumeTarget(
  locator: Record<string, unknown> | null | undefined,
  scrollKey: string,
): { key: string; target: HTMLElement } | null {
  const anchorId = resolveResumeAnchorId(locator);
  if (anchorId) {
    const anchorTarget = document.getElementById(anchorId);
    if (anchorTarget) {
      return {
        key: `${scrollKey}:anchor:${anchorId}`,
        target: anchorTarget,
      };
    }
  }

  const paragraphIndex = coerceFiniteInteger(locator?.paragraph_index);
  if (paragraphIndex === null) {
    return null;
  }

  const paragraphTarget = findReaderParagraphByIndex(document, paragraphIndex);
  if (!paragraphTarget) {
    return null;
  }

  return {
    key: `${scrollKey}:paragraph:${paragraphIndex}`,
    target: paragraphTarget,
  };
}

export function scrollReaderTargetIntoView(
  container: HTMLElement | null | undefined,
  target: HTMLElement | null | undefined,
  options?: { center?: boolean },
): boolean {
  if (!container || !target) {
    return false;
  }

  const center = options?.center ?? false;
  const nextScrollTop = resolveScrollTop(container, target, center);
  if (nextScrollTop === null) {
    return scrollElementIntoView(target, center);
  }

  container.scrollTop = nextScrollTop;
  return true;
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

    const resumeTarget = resolveResumeTarget(locator, scrollKey);
    if (!resumeTarget || lastScrollKeyRef.current === resumeTarget.key) {
      return;
    }

    const scrollContainer = resumeTarget.target.closest<HTMLElement>('.reader-body');
    if (!scrollReaderTargetIntoView(scrollContainer, resumeTarget.target)) {
      scrollElementIntoView(resumeTarget.target);
    }
    lastScrollKeyRef.current = resumeTarget.key;
  }, [locator, readerStateHydrated, scrollKey]);
}
