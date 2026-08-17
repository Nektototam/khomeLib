'use client';

import { useEffect } from 'react';
import type { RefObject } from 'react';

import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
} from '@/lib/types/reader';

import { getChapterHint } from './reader-navigation';

function getObservedReaderSections(descriptor: ReaderDescriptor): HTMLElement[] {
  return descriptor.chapters.flatMap((chapter) => {
    const element = document.getElementById(chapter.id);
    return element instanceof HTMLElement ? [element] : [];
  });
}

function getClosestVisibleEntry(entries: IntersectionObserverEntry[]): IntersectionObserverEntry | null {
  const visibleEntries = entries.filter((entry) => entry.isIntersecting);
  if (visibleEntries.length === 0) {
    return null;
  }

  return [...visibleEntries].sort(
    (left, right) => left.boundingClientRect.top - right.boundingClientRect.top,
  )[0] ?? null;
}

function buildActiveSection(
  descriptor: ReaderDescriptor,
  element: HTMLElement,
): ReaderCurrentPlace {
  const chapter = descriptor.chapters.find((item) => item.id === element.id);

  return {
    label: chapter?.title ?? 'Последнее место',
    hint: chapter ? getChapterHint(descriptor, chapter.id) : null,
    anchorId: element.id,
  };
}

export function useTrackHtmlActiveSection(
  descriptor: ReaderDescriptor,
  setActiveSection: React.Dispatch<React.SetStateAction<ReaderCurrentPlace | null>>,
  isZenMode: boolean,
  scrollContainerRef?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (descriptor.content?.mime_type !== 'text/html' || !descriptor.content?.html) {
      return;
    }

    if (globalThis.window === undefined || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const sectionElements = getObservedReaderSections(descriptor);
    if (sectionElements.length === 0) {
      return;
    }

    const visibility = new Map<Element, IntersectionObserverEntry>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visibility.set(entry.target, entry);
        }

        const closestEntry = getClosestVisibleEntry([...visibility.values()]);
        if (!closestEntry) {
          return;
        }

        setActiveSection(buildActiveSection(descriptor, closestEntry.target as HTMLElement));
      },
      {
        root:
          scrollContainerRef?.current ??
          document.querySelector<HTMLElement>('[data-reader-scroll-container="true"]') ??
          document.querySelector<HTMLElement>('.reader-body'),
        rootMargin: '-12% 0px -70% 0px',
        threshold: [0, 0.05, 0.2, 0.5],
      },
    );

    sectionElements.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
    };
  }, [descriptor, isZenMode, scrollContainerRef, setActiveSection]);
}
