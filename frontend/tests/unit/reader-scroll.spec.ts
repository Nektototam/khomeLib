import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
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
});
