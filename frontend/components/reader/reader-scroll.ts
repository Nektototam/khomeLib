'use client';

import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

import { annotateReaderParagraphElements, findReaderParagraphByIndex } from './reader-search';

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

function resolveResumeParagraphTarget(
  locator: Record<string, unknown> | null | undefined,
): { key: string; target: HTMLElement } | null {
  const paragraphIndex = coerceFiniteInteger(locator?.paragraph_index);
  if (paragraphIndex === null) {
    return null;
  }

  const existingParagraphTarget = findReaderParagraphByIndex(document, paragraphIndex);
  if (existingParagraphTarget) {
    return {
      key: `paragraph:${paragraphIndex}`,
      target: existingParagraphTarget,
    };
  }

  document.querySelectorAll<HTMLElement>('.reader-body').forEach((readerBody) => {
    annotateReaderParagraphElements(readerBody);
  });

  const annotatedParagraphTarget = findReaderParagraphByIndex(document, paragraphIndex);
  if (!annotatedParagraphTarget) {
    return null;
  }

  return {
    key: `paragraph:${paragraphIndex}`,
    target: annotatedParagraphTarget,
  };
}

function resolveResumeTarget(
  locator: Record<string, unknown> | null | undefined,
  scrollKey: string,
): { key: string; target: HTMLElement } | null {
  const paragraphTarget = resolveResumeParagraphTarget(locator);
  if (paragraphTarget) {
    return {
      key: `${scrollKey}:${paragraphTarget.key}`,
      target: paragraphTarget.target,
    };
  }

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

  return null;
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
  scrollContainerRef?: RefObject<HTMLElement | null>,
) {
  const didRestoreRef = useRef(false);
  const initialLocatorRef = useRef<Record<string, unknown> | null | undefined>(undefined);
  const activeScrollKeyRef = useRef(scrollKey);

  if (activeScrollKeyRef.current !== scrollKey) {
    activeScrollKeyRef.current = scrollKey;
    didRestoreRef.current = false;
    initialLocatorRef.current = undefined;
  }

  if (readerStateHydrated && initialLocatorRef.current === undefined) {
    initialLocatorRef.current = locator ?? null;
  }

  useLayoutEffect(() => {
    if (globalThis.window === undefined || !globalThis.history) {
      return;
    }

    const previousRestoration = globalThis.history.scrollRestoration;
    try {
      globalThis.history.scrollRestoration = 'manual';
    } catch {
      return;
    }

    return () => {
      try {
        globalThis.history.scrollRestoration = previousRestoration;
      } catch {
        // Some browsers expose scrollRestoration as read-only.
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (!readerStateHydrated || globalThis.window === undefined || didRestoreRef.current) {
      return;
    }

    const initialLocator = initialLocatorRef.current ?? null;
    const scrollContainer =
      scrollContainerRef?.current ??
      document.querySelector<HTMLElement>('[data-reader-scroll-container="true"]') ??
      document.querySelector<HTMLElement>('.reader-body');
    const resumeTarget = resolveResumeTarget(initialLocator, scrollKey);

    if (!resumeTarget) {
      if (locatorHasResumeHint(initialLocator)) {
        return;
      }

      if (scrollContainer) {
        scrollContainer.scrollTop = 0;
      }
      didRestoreRef.current = true;
      return;
    }

    const restoreContainer =
      scrollContainer ??
      resumeTarget.target.closest<HTMLElement>('[data-reader-scroll-container="true"]') ??
      resumeTarget.target.closest<HTMLElement>('.reader-body');
    if (!scrollReaderTargetIntoView(restoreContainer, resumeTarget.target)) {
      scrollElementIntoView(resumeTarget.target);
    }
    didRestoreRef.current = true;
  }, [locator, readerStateHydrated, scrollContainerRef, scrollKey]);
}

function locatorHasResumeHint(locator: Record<string, unknown> | null | undefined): boolean {
  if (!locator) {
    return false;
  }

  return coerceFiniteInteger(locator.paragraph_index) !== null || resolveResumeAnchorId(locator) !== null;
}
