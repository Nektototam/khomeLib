import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  findVisibleReaderParagraph,
  isElementInternallyScrollable,
  scrollReaderTargetIntoView,
  useResumeAnchorScroll,
} from '@/components/reader/reader-state';

function makeRect(top: number, bottom: number): DOMRect {
  return {
    x: 0,
    y: top,
    width: 720,
    height: bottom - top,
    top,
    right: 720,
    bottom,
    left: 0,
    toJSON: () => '',
  } as DOMRect;
}

describe('reader scroll helpers', () => {
  it('scrollReaderTargetIntoView scrolls the reader container to the target offset', () => {
    const container = document.createElement('div');
    const target = document.createElement('p');
    let currentScrollTop = 40;

    Object.defineProperty(container, 'scrollTop', {
      configurable: true,
      get: () => currentScrollTop,
      set: (value: number) => {
        currentScrollTop = value;
      },
    });
    Object.defineProperty(container, 'clientHeight', {
      configurable: true,
      value: 400,
    });
    Object.defineProperty(container, 'scrollHeight', {
      configurable: true,
      value: 1600,
    });
    Object.defineProperty(container, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(100, 500),
    });
    Object.defineProperty(target, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(620, 700),
    });

    const didScroll = scrollReaderTargetIntoView(container, target);

    expect(didScroll).toBe(true);
    expect(currentScrollTop).toBe(560);
  });

  it('useResumeAnchorScroll prefers precise paragraph restoration over chapter anchor', () => {
    const container = document.createElement('article');
    container.className = 'reader-body';

    const anchorTarget = document.createElement('section');
    anchorTarget.id = 'chapter-anchor';
    const anchorScrollIntoView = vi.fn();
    anchorTarget.scrollIntoView = anchorScrollIntoView;

    const paragraphTarget = document.createElement('p');
    paragraphTarget.id = 'paragraph-7';
    const paragraphScrollIntoView = vi.fn();
    paragraphTarget.scrollIntoView = paragraphScrollIntoView;

    container.appendChild(anchorTarget);
    container.appendChild(paragraphTarget);
    document.body.appendChild(container);

    renderHook(() =>
      useResumeAnchorScroll(
        true,
        {
          anchor_id: 'chapter-anchor',
          paragraph_index: 7,
        },
        'reader-surface',
      ),
    );

    expect(paragraphScrollIntoView).toHaveBeenCalledTimes(1);
    expect(anchorScrollIntoView).not.toHaveBeenCalled();

    container.remove();
  });

  it('useResumeAnchorScroll starts at the top when there is no saved locator', () => {
    const container = document.createElement('article');
    container.className = 'reader-body';
    container.setAttribute('data-reader-scroll-container', 'true');
    let currentScrollTop = 640;
    Object.defineProperty(container, 'scrollTop', {
      configurable: true,
      get: () => currentScrollTop,
      set: (value: number) => {
        currentScrollTop = value;
      },
    });
    document.body.appendChild(container);

    renderHook(() => useResumeAnchorScroll(true, null, 'reader-surface'));

    expect(currentScrollTop).toBe(0);
    container.remove();
  });

  it('useResumeAnchorScroll does not repeat scrolling for the same restore key', () => {
    const container = document.createElement('article');
    container.className = 'reader-body';

    const anchorTarget = document.createElement('section');
    anchorTarget.id = 'chapter-anchor';
    const anchorScrollIntoView = vi.fn();
    anchorTarget.scrollIntoView = anchorScrollIntoView;

    container.appendChild(anchorTarget);
    document.body.appendChild(container);

    const { rerender } = renderHook(
      ({ locator }: { locator: Record<string, unknown> | null }) =>
        useResumeAnchorScroll(true, locator, 'reader-surface'),
      {
        initialProps: {
          locator: {
            anchor_id: 'chapter-anchor',
          },
        },
      },
    );

    expect(anchorScrollIntoView).toHaveBeenCalledTimes(1);

    rerender({
      locator: {
        anchor_id: 'chapter-anchor',
      },
    });

    expect(anchorScrollIntoView).toHaveBeenCalledTimes(1);

    container.remove();
  });

  it('useResumeAnchorScroll does not keep snapping to autosaved paragraphs', () => {
    const container = document.createElement('article');
    container.className = 'reader-body';

    const firstParagraph = document.createElement('p');
    firstParagraph.id = 'paragraph-2';
    const firstScrollIntoView = vi.fn();
    firstParagraph.scrollIntoView = firstScrollIntoView;

    const secondParagraph = document.createElement('p');
    secondParagraph.id = 'paragraph-5';
    const secondScrollIntoView = vi.fn();
    secondParagraph.scrollIntoView = secondScrollIntoView;

    container.appendChild(firstParagraph);
    container.appendChild(secondParagraph);
    document.body.appendChild(container);

    const { rerender } = renderHook(
      ({ locator }: { locator: Record<string, unknown> | null }) =>
        useResumeAnchorScroll(true, locator, 'reader-surface'),
      {
        initialProps: {
          locator: {
            paragraph_index: 2,
          },
        },
      },
    );

    expect(firstScrollIntoView).toHaveBeenCalledTimes(1);
    expect(secondScrollIntoView).not.toHaveBeenCalled();

    rerender({
      locator: {
        paragraph_index: 5,
      },
    });

    expect(firstScrollIntoView).toHaveBeenCalledTimes(1);
    expect(secondScrollIntoView).not.toHaveBeenCalled();

    container.remove();
  });

  it('scrolls window instead of clamping to 0 when container is expanded for tablet viewport', () => {
    const container = document.createElement('article');
    const target = document.createElement('p');
    const scrollToSpy = vi.fn();
    const originalScrollTo = window.scrollTo;
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      value: scrollToSpy,
    });
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: 500,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });

    Object.defineProperty(container, 'clientHeight', { configurable: true, value: 4000 });
    Object.defineProperty(container, 'scrollHeight', { configurable: true, value: 4000 });
    Object.defineProperty(target, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(900, 980),
    });

    expect(isElementInternallyScrollable(container)).toBe(false);
    const didScroll = scrollReaderTargetIntoView(container, target);

    expect(didScroll).toBe(true);
    expect(scrollToSpy).toHaveBeenCalledWith({
      top: 1388,
      behavior: 'auto',
    });

    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      value: originalScrollTo,
    });
  });

  it('finds visible paragraph using window viewport bounds when container is not internally scrollable', () => {
    const container = document.createElement('article');
    Object.defineProperty(container, 'clientHeight', { configurable: true, value: 4000 });
    Object.defineProperty(container, 'scrollHeight', { configurable: true, value: 4000 });
    Object.defineProperty(container, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(-1200, 2800),
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

    const p0 = document.createElement('p');
    const p1 = document.createElement('p');
    const p2 = document.createElement('p');
    Object.defineProperty(p0, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(-1100, -900),
    });
    Object.defineProperty(p1, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(-300, -100),
    });
    Object.defineProperty(p2, 'getBoundingClientRect', {
      configurable: true,
      value: () => makeRect(120, 280),
    });

    const visible = findVisibleReaderParagraph(container, [
      { element: p0, paragraphIndex: 0, charOffset: 0, textLength: 500 },
      { element: p1, paragraphIndex: 1, charOffset: 500, textLength: 500 },
      { element: p2, paragraphIndex: 2, charOffset: 1000, textLength: 500 },
    ]);

    expect(visible?.paragraphIndex).toBe(2);
  });
});
