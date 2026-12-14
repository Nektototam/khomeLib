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

function hasMeasurableRect(rect: DOMRect | DOMRectReadOnly): boolean {
  return [rect.top, rect.bottom, rect.height, rect.left, rect.right, rect.width].some(
    (value) => Number.isFinite(value) && value !== 0,
  );
}

export function isElementInternallyScrollable(
  container: HTMLElement | null | undefined,
): boolean {
  if (!container) {
    return false;
  }

  const computedStyle =
    typeof globalThis.getComputedStyle === 'function'
      ? globalThis.getComputedStyle(container)
      : null;
  const overflowY = computedStyle?.overflowY ?? '';

  if (overflowY === 'clip') {
    return false;
  }

  if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
    return true;
  }

  const clientHeight = getNormalizedExtent(container.clientHeight);
  const scrollHeight = getNormalizedExtent(container.scrollHeight);

  return clientHeight > 0 && scrollHeight > clientHeight + 1;
}

export function getStickyReaderViewportTopOffset(): number {
  if (globalThis.document === undefined || globalThis.window === undefined) {
    return 0;
  }

  const viewportHeight = getNormalizedExtent(
    globalThis.window.innerHeight || document.documentElement?.clientHeight || 0,
  );
  if (viewportHeight === 0) {
    return 0;
  }

  const maxStickyOffset = Math.round(viewportHeight * 0.35);
  let topOffset = 0;

  for (const selector of ['.app-shell-reader .app-topbar', '.reader-focus-chrome']) {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) {
      continue;
    }

    const position =
      typeof globalThis.getComputedStyle === 'function'
        ? globalThis.getComputedStyle(element).position
        : '';
    if (position !== 'sticky' && position !== 'fixed') {
      continue;
    }

    const rect = element.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > topOffset && rect.top <= maxStickyOffset) {
      topOffset = Math.min(maxStickyOffset, Math.ceil(rect.bottom));
    }
  }

  return topOffset;
}

export function getReaderViewportBounds(container: HTMLElement | null | undefined): {
  top: number;
  bottom: number;
  height: number;
  isWindowScroll: boolean;
} {
  if (container && isElementInternallyScrollable(container)) {
    const containerRect = container.getBoundingClientRect();
    const top = Number.isFinite(containerRect.top) ? containerRect.top : 0;
    const height = getNormalizedExtent(container.clientHeight);
    const bottom =
      Number.isFinite(containerRect.bottom) && containerRect.bottom > top
        ? containerRect.bottom
        : top + height;

    return {
      top,
      bottom,
      height: Math.max(0, bottom - top),
      isWindowScroll: false,
    };
  }

  const windowHeight =
    globalThis.window !== undefined
      ? getNormalizedExtent(
          globalThis.window.innerHeight || document.documentElement?.clientHeight || 0,
        )
      : 0;
  const stickyTop = getStickyReaderViewportTopOffset();

  if (windowHeight > 0) {
    return {
      top: stickyTop,
      bottom: windowHeight,
      height: Math.max(0, windowHeight - stickyTop),
      isWindowScroll: true,
    };
  }

  if (container) {
    const containerRect = container.getBoundingClientRect();
    const top = Number.isFinite(containerRect.top) ? containerRect.top : 0;
    const bottom =
      Number.isFinite(containerRect.bottom) && containerRect.bottom > top
        ? containerRect.bottom
        : top + getNormalizedExtent(container.clientHeight);
    return {
      top,
      bottom,
      height: Math.max(0, bottom - top),
      isWindowScroll: true,
    };
  }

  return { top: 0, bottom: 0, height: 0, isWindowScroll: true };
}

export function getReaderScrollTop(container: HTMLElement | null | undefined): number {
  if (container && isElementInternallyScrollable(container)) {
    return getNormalizedExtent(container.scrollTop);
  }

  const windowScrollY =
    globalThis.window !== undefined
      ? getNormalizedExtent(
          globalThis.window.scrollY ?? document.documentElement?.scrollTop ?? 0,
        )
      : 0;
  if (windowScrollY > 0) {
    return windowScrollY;
  }

  return getNormalizedExtent(container?.scrollTop ?? 0);
}

export function setReaderScrollTop(container: HTMLElement | null | undefined, top: number): void {
  const normalizedTop = Math.max(0, top);

  if (container && isElementInternallyScrollable(container)) {
    container.scrollTop = normalizedTop;
    return;
  }

  if (globalThis.window !== undefined && typeof globalThis.window.scrollTo === 'function') {
    globalThis.window.scrollTo({ top: normalizedTop, behavior: 'auto' });
  }

  if (container) {
    container.scrollTop = normalizedTop;
  }
}

function resolveScrollTop(
  container: HTMLElement,
  target: HTMLElement,
  center: boolean,
  offsetPx = 0,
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

  const desiredOffset = center
    ? targetOffsetTop - Math.max(0, (containerHeight - targetHeight) / 2)
    : targetOffsetTop - offsetPx;
  const rawNextScrollTop = Math.max(0, desiredOffset);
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
  options?: { center?: boolean; offsetPx?: number },
): boolean {
  if (!target) {
    return false;
  }

  const center = options?.center ?? false;
  const offsetPx = Number.isFinite(options?.offsetPx) ? (options?.offsetPx ?? 0) : 0;

  if (container && isElementInternallyScrollable(container)) {
    const nextScrollTop = resolveScrollTop(container, target, center, offsetPx);
    if (nextScrollTop === null) {
      return scrollElementIntoView(target, center);
    }

    container.scrollTop = nextScrollTop;
    return true;
  }

  if (
    globalThis.window !== undefined &&
    typeof globalThis.window.scrollTo === 'function' &&
    typeof target.getBoundingClientRect === 'function'
  ) {
    const targetRect = target.getBoundingClientRect();
    if (hasMeasurableRect(targetRect)) {
      const viewportHeight = getNormalizedExtent(
        globalThis.window.innerHeight || document.documentElement?.clientHeight || 0,
      );
      const stickyOffset = getStickyReaderViewportTopOffset();
      const targetDocumentTop = targetRect.top + getNormalizedExtent(globalThis.window.scrollY);
      const targetHeight = getNormalizedExtent(targetRect.height);
      const nextWindowTop = center
        ? Math.max(0, targetDocumentTop - Math.max(0, (viewportHeight - targetHeight) / 2))
        : Math.max(0, targetDocumentTop - stickyOffset - offsetPx - 12);

      globalThis.window.scrollTo({
        top: nextWindowTop,
        behavior: 'auto',
      });
      return true;
    }
  }

  return scrollElementIntoView(target, center);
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

      setReaderScrollTop(scrollContainer, 0);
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
