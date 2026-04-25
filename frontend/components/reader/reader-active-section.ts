'use client';

import { useEffect } from 'react';

import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
} from '@/lib/types/reader';

import { getChapterHint } from './reader-navigation';

function getObservedReaderSections(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.reader-document-html [id]')).filter(
    (element) => element.id.trim().length > 0,
  );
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
) {
  useEffect(() => {
    if (descriptor.content?.mime_type !== 'text/html' || !descriptor.content?.html) {
      return;
    }

    if (globalThis.window === undefined || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const sectionElements = getObservedReaderSections();
    if (sectionElements.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const closestEntry = getClosestVisibleEntry(entries);
        if (!closestEntry) {
          return;
        }

        setActiveSection(buildActiveSection(descriptor, closestEntry.target as HTMLElement));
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
