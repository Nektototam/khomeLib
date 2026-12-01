import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';
import { useTrackHtmlActiveSection } from '@/components/reader/reader-state';

function makeDescriptor(overrides?: Partial<ReaderDescriptor>): ReaderDescriptor {
  return {
    content_item_id: 'item-1',
    title: 'Test Book',
    reader_type: 'fb2-html',
    reader_status: 'ready',
    source_file_id: null,
    source_format: null,
    has_text: true,
    content_text_id: null,
    content: {
      mime_type: 'text/html',
      text: '',
      html: '<div id="ch1">Chapter 1</div><div id="ch2">Chapter 2</div>',
      char_count: 40,
      language: 'ru',
      extraction_method: null,
    },
    chapters: [
      { id: 'ch1', title: 'Глава 1', depth: 1 },
      { id: 'ch2', title: 'Глава 2', depth: 1 },
    ],
    personal_copy: null,
    status_message: null,
    ...overrides,
  };
}

function addHtmlElements() {
  const container = document.createElement('div');
  container.className = 'reader-document-html';

  const ch1 = document.createElement('div');
  ch1.id = 'ch1';
  const ch2 = document.createElement('div');
  ch2.id = 'ch2';

  container.appendChild(ch1);
  container.appendChild(ch2);
  document.body.appendChild(container);

  return () => container.remove();
}

describe('useTrackHtmlActiveSection', () => {
  let observeMock: ReturnType<typeof vi.fn>;
  let disconnectMock: ReturnType<typeof vi.fn>;
  let intersectionCallback: IntersectionObserverCallback;

  beforeEach(() => {
    observeMock = vi.fn();
    disconnectMock = vi.fn();

    vi.stubGlobal(
      'IntersectionObserver',
      vi.fn(function IntersectionObserverMock(callback: IntersectionObserverCallback) {
        intersectionCallback = callback;
        return {
          observe: observeMock,
          disconnect: disconnectMock,
        };
      }),
    );
  });

  it('наблюдает за элементами при монтировании', () => {
    const cleanup = addHtmlElements();
    const setActiveSection = vi.fn();

    renderHook(() =>
      useTrackHtmlActiveSection(makeDescriptor(), setActiveSection, false),
    );

    expect(observeMock).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it('не создаёт observer для не-HTML контента', () => {
    const setActiveSection = vi.fn();
    const descriptor = makeDescriptor({
      content: {
        mime_type: 'text/plain',
        text: 'plain text',
        char_count: 10,
        language: null,
        extraction_method: null,
      },
    });

    renderHook(() => useTrackHtmlActiveSection(descriptor, setActiveSection, false));

    expect(observeMock).not.toHaveBeenCalled();
  });

  it('пересоздаёт observer при смене режима (zen ↔ обычный)', () => {
    const cleanup = addHtmlElements();
    const setActiveSection = vi.fn();
    const descriptor = makeDescriptor();

    const { rerender } = renderHook(
      ({ isZenMode }: { isZenMode: boolean }) =>
        useTrackHtmlActiveSection(descriptor, setActiveSection, isZenMode),
      { initialProps: { isZenMode: false } },
    );

    // После монтирования — первый observer
    expect(observeMock).toHaveBeenCalledTimes(2);
    expect(disconnectMock).toHaveBeenCalledTimes(0);

    // Переключаем в zen-режим
    rerender({ isZenMode: true });

    // Старый observer должен быть отключён, новый — подключён
    expect(disconnectMock).toHaveBeenCalledTimes(1);
    expect(observeMock).toHaveBeenCalledTimes(4); // 2 + 2

    // Переключаем обратно
    rerender({ isZenMode: false });

    expect(disconnectMock).toHaveBeenCalledTimes(2);
    expect(observeMock).toHaveBeenCalledTimes(6);

    cleanup();
  });

  it('вызывает setActiveSection при входе секции в viewport', () => {
    const cleanup = addHtmlElements();
    const setActiveSection = vi.fn();

    renderHook(() =>
      useTrackHtmlActiveSection(makeDescriptor(), setActiveSection, false),
    );

    const ch1El = document.getElementById('ch1')!;

    act(() => {
      intersectionCallback(
        [
          {
            isIntersecting: true,
            target: ch1El,
            boundingClientRect: { top: 100 } as DOMRectReadOnly,
            intersectionRatio: 1,
            intersectionRect: {} as DOMRectReadOnly,
            rootBounds: null,
            time: 0,
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver,
      );
    });

    expect(setActiveSection).toHaveBeenCalledWith<[ReaderCurrentPlace]>({
      label: 'Глава 1',
      hint: 'Раздел 1',
      anchorId: 'ch1',
    });

    cleanup();
  });

  it('отключает observer при размонтировании', () => {
    const cleanup = addHtmlElements();
    const setActiveSection = vi.fn();

    const { unmount } = renderHook(() =>
      useTrackHtmlActiveSection(makeDescriptor(), setActiveSection, false),
    );

    unmount();

    expect(disconnectMock).toHaveBeenCalledTimes(1);
    cleanup();
  });
});
