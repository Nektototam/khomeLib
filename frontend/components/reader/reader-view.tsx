'use client';

import Link from 'next/link';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useRouter } from 'next/navigation';

import {
  AuthRequiredError,
  ApiError,
  redirectToLogin,
} from '@/lib/api/client';
import { getCatalogReturnHrefFromSearchParams } from '@/lib/formatters/catalog-navigation';
import {
  deletePersonalCopy,
  getReaderState,
  saveReaderState,
} from '@/lib/api/personalization';
import type { ReaderState } from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
  ReaderResumeTarget,
  ReaderSavedPlace,
} from '@/lib/types/reader';
import {
  buildLyceumBookHref,
  buildLyceumPassageHref,
} from '@/lib/lyceum';

import { Button } from '@/components/ui/button';

type ZenFontScale = 'compact' | 'default' | 'relaxed';

type ReaderViewProps = {
  descriptor: ReaderDescriptor;
  basePath: string;
};

type ReaderChapterNavigationProps = {
  chapters: ReaderDescriptor['chapters'];
  currentPlace: ReaderCurrentPlace | null;
  descriptor: ReaderDescriptor;
  onSelect: (place: ReaderCurrentPlace) => void;
};

type ReaderSavedPlacesCardProps = {
  basePath: string;
  currentPlace: ReaderCurrentPlace | null;
  currentSavedPlaceId: string | null;
  isSavingPlace: boolean;
  readerStateHydrated: boolean;
  savedPlaces: ReaderSavedPlace[];
  onCaptureSelection: () => void;
  onSaveMarkedPlace: () => void;
};

type ReaderPersonalCopyCardProps = {
  deleteError: string | null;
  isDeleting: boolean;
  personalCopy: ReaderDescriptor['personal_copy'];
  onDeleteCopy: () => void;
};

type ReaderResumeBannerProps = {
  isAtSavedPlace: boolean;
  resumeTarget: ReaderResumeTarget | null;
};

type ReaderLyceumCardProps = {
  bookHref: string;
  helperMessage: string | null;
  isSubmitting: boolean;
  onExplainSelection: () => void;
};

type ReaderContentProps = {
  descriptor: ReaderDescriptor;
  hasRenderableHtml: boolean;
  hasRenderableText: boolean;
  onSelectionGestureStart: () => void;
  plainTextParagraphs: string[];
  readerBodyRef: React.RefObject<HTMLElement | null>;
};

type ReaderSelectionSnapshot = {
  label: string;
  fragment: string;
  fullText: string;
  position: {
    top: number;
    left: number;
    placement: 'above' | 'below';
  } | null;
};

type ReaderSelectionPopoverProps = {
  copyFeedback: string | null;
  currentPlace: ReaderCurrentPlace | null;
  isSavingPlace: boolean;
  readerStateHydrated: boolean;
  selection: ReaderSelectionSnapshot;
  onCaptureSelection: () => void;
  onClose: () => void;
  onCopySelection: () => void;
  onExplainSelection: () => void;
  onSaveMarkedPlace: () => void;
};

type ReaderReadingSurfaceProps = Omit<ReaderContentProps, 'onSelectionGestureStart'> & {
  currentPlace: ReaderCurrentPlace | null;
  copyFeedback: string | null;
  hideZenFrontMatter?: boolean;
  isSavingPlace: boolean;
  readerStateHydrated: boolean;
  selectionPopover: ReaderSelectionSnapshot | null;
  zenFontScale?: ZenFontScale;
  zenMode?: boolean;
  onCaptureSelection: () => void;
  onCloseSelectionPopover: () => void;
  onCopySelection: () => void;
  onExplainSelection: () => void;
  onSaveMarkedPlace: () => void;
};

function formatDateTime(value: string | null): string {
  if (!value) {
    return 'ещё нет активности';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function getChapterHint(
  descriptor: ReaderDescriptor,
  chapterId: string,
): string | null {
  const chapterIndex = descriptor.chapters.findIndex((chapter) => chapter.id === chapterId);
  if (chapterIndex < 0) {
    return null;
  }

  const chapter = descriptor.chapters[chapterIndex];
  return chapter.depth > 1
    ? `Подраздел · уровень ${chapter.depth}`
    : `Раздел ${chapterIndex + 1}`;
}

function getDefaultCurrentPlace(
  descriptor: ReaderDescriptor,
): ReaderCurrentPlace | null {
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
): Record<string, unknown> {
  if (currentPlace?.anchorId) {
    return {
      anchor_id: currentPlace.anchorId,
      navigation_mode: 'chapters',
      navigation_label: currentPlace.label,
      navigation_hint: currentPlace.hint,
      reader_type: descriptor.reader_type,
    };
  }

  return {
    navigation_mode:
      descriptor.content?.mime_type === 'text/html'
        ? 'html-document'
        : 'full-document',
    navigation_label: currentPlace?.label ?? null,
    navigation_hint: currentPlace?.hint ?? null,
    reader_type: descriptor.reader_type,
  };
}

function getStateCurrentPlace(state: ReaderState | null): ReaderCurrentPlace | null {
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

function splitPlainText(text: string): string[] {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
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

function clearZenFrontMatterMarks(element: HTMLElement | null) {
  element?.querySelectorAll<HTMLElement>('[data-zen-frontmatter="true"]').forEach((node) => {
    node.hidden = false;
    delete node.dataset.zenFrontmatter;
  });
}

function syncZenFrontMatterVisibility(element: HTMLElement | null, isHidden: boolean) {
  element?.querySelectorAll<HTMLElement>('[data-zen-frontmatter="true"]').forEach((node) => {
    node.hidden = isHidden;
  });
}

function markZenFrontMatter(element: HTMLElement | null): boolean {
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
    const containsHeading = /^h[1-6]$/.test(tagName)
      || child.querySelector('h1, h2, h3, h4, h5, h6') !== null;
    const containsBlockquote = tagName === 'blockquote'
      || child.querySelector('blockquote') !== null;
    const hasLongParagraph = paragraphTexts.some((paragraph) => paragraph.length >= 160);
    const hasManyParagraphs = paragraphTexts.length > 1;
    const looksLikeLongSection = text.length >= 220 || hasLongParagraph || hasManyParagraphs;
    const isShortParagraph = tagName === 'p' && text.length > 0 && text.length <= 140;
    const isShortContainer = text.length > 0 && text.length <= 120 && paragraphTexts.length <= 1;
    const looksLikeFrontMatter = containsHeading
      || containsBlockquote
      || isShortParagraph
      || isShortContainer
      || child.classList.contains('fb2-spacer');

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

async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof globalThis.navigator?.clipboard?.writeText === 'function') {
    await globalThis.navigator.clipboard.writeText(text);
    return;
  }

  throw new Error('Clipboard is unavailable.');
}

function readSelectionSnapshotFromElement(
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
    !isNodeWithinElement(range.commonAncestorContainer, element)
    || !isNodeWithinElement(selection.anchorNode, element)
    || !isNodeWithinElement(selection.focusNode, element)
  ) {
    return null;
  }

  let position: ReaderSelectionSnapshot['position'] = null;
  if (
    globalThis.window !== undefined
    && typeof range.getBoundingClientRect === 'function'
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
        left: clamp(
          rect.left + (rect.width / 2),
          padding,
          globalThis.window.innerWidth - padding,
        ),
        placement: prefersAbove ? 'above' : 'below',
      };
    }
  }

  const label = shortenReaderText(normalizedText, 72);
  const fragment = shortenReaderText(normalizedText, 280);
  if (!label || !fragment) {
    return null;
  }

  return {
    label,
    fragment,
    fullText: normalizedText,
    position,
  };
}

function clearBrowserSelection() {
  if (typeof globalThis.getSelection !== 'function') {
    return;
  }

  globalThis.getSelection()?.removeAllRanges?.();
}

function buildLocationSignature(currentPlace: ReaderCurrentPlace | null): string | null {
  if (!currentPlace) {
    return null;
  }

  return [currentPlace.anchorId ?? '', currentPlace.label, currentPlace.hint ?? ''].join('::');
}

function buildSavedPlaceId(currentPlace: ReaderCurrentPlace): string {
  return currentPlace.anchorId ? `anchor:${currentPlace.anchorId}` : `label:${currentPlace.label}`;
}

function buildSavedPlaceFromSelection(
  currentPlace: ReaderCurrentPlace,
  selectionLabel: string | null,
): ReaderSavedPlace {
  if (!selectionLabel || selectionLabel === currentPlace.label) {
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
    id: buildSavedPlaceId(currentPlace),
    label: selectionLabel,
    hint: hintParts.length > 0 ? hintParts.join(' · ') : null,
    anchorId: currentPlace.anchorId,
    chunkOffset: null,
    chunkLimit: null,
    createdAt: new Date().toISOString(),
  };
}

function sanitizeSavedPlaces(places: ReaderSavedPlace[]): ReaderSavedPlace[] {
  const uniquePlaces = new Map<string, ReaderSavedPlace>();

  for (const place of places) {
    if (!place.id.trim()) {
      continue;
    }

    uniquePlaces.set(place.id, place);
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
    const createdAt = typeof rawPlace.created_at === 'string'
      ? rawPlace.created_at
      : new Date(0).toISOString();
    const hint = typeof rawPlace.hint === 'string' && rawPlace.hint.trim()
      ? rawPlace.hint.trim()
      : null;
    const anchorId = typeof rawPlace.anchor_id === 'string' && rawPlace.anchor_id.trim()
      ? rawPlace.anchor_id.trim()
      : null;
    const chunkOffset = Number(rawPlace.chunk_offset);
    const chunkLimit = Number(rawPlace.chunk_limit);

    if (!id || !label) {
      return [];
    }

    return [{
      id,
      label,
      hint,
      anchorId,
      chunkOffset: Number.isFinite(chunkOffset) ? chunkOffset : null,
      chunkLimit: Number.isFinite(chunkLimit) && chunkLimit > 0 ? chunkLimit : null,
      createdAt,
    } satisfies ReaderSavedPlace];
  });

  return sanitizeSavedPlaces(parsedPlaces);
}

function hasOwnViewPreference(
  viewPreferences: Record<string, unknown>,
  key: string,
): boolean {
  return Object.prototype.hasOwnProperty.call(viewPreferences, key);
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

function mergeSavedPlaces(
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

  return sanitizeSavedPlaces([
    ...remoteSavedPlaces,
    ...fallbackSavedPlaces,
  ]);
}

function serializeSavedPlaces(places: ReaderSavedPlace[]): Array<Record<string, unknown>> {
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

function buildSavedPlaceHref(basePath: string, place: ReaderSavedPlace): string {
  if (place.anchorId) {
    return `#${place.anchorId}`;
  }

  return basePath;
}

function computeProgressPercent(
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

function buildReaderStatePayload(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
  savedPlaces: ReaderSavedPlace[],
  existingViewPreferences: Record<string, unknown>,
  catalogReturnHref: string | null,
): {
  current_locator: Record<string, unknown>;
  progress_percent: number;
  view_preferences: Record<string, unknown>;
} {
  return {
    current_locator: getDefaultLocator(descriptor, currentPlace),
    progress_percent: computeProgressPercent(descriptor, currentPlace),
    view_preferences: {
      ...existingViewPreferences,
      reader_type: descriptor.reader_type,
      source_format: descriptor.source_format,
      ...(catalogReturnHref ? { catalog_return_href: catalogReturnHref } : {}),
      saved_places: serializeSavedPlaces(savedPlaces),
    },
  };
}

function buildResumeTarget(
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

function useHydrateReaderState(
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
        const mergedSavedPlaces = mergeSavedPlaces(
          state.view_preferences,
          savedPlacesRef.current,
        );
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

function useTrackHtmlActiveSection(
  descriptor: ReaderDescriptor,
  setActiveSection: React.Dispatch<React.SetStateAction<ReaderCurrentPlace | null>>,
) {
  useEffect(() => {
    if (descriptor.content?.mime_type !== 'text/html' || !descriptor.content?.html) {
      return;
    }

    if (
      globalThis.window === undefined
      || typeof IntersectionObserver === 'undefined'
    ) {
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
        const chapter = descriptor.chapters.find(
          (item) => item.id === element.id,
        );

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
  }, [descriptor, setActiveSection]);
}

function useResumeAnchorScroll(
  contentMimeType: string | undefined,
  readerStateHydrated: boolean,
  anchorId: string | null | undefined,
) {
  useEffect(() => {
    if (!readerStateHydrated || contentMimeType !== 'text/html') {
      return;
    }

    if (
      globalThis.window === undefined
      || globalThis.window.location.hash
      || !anchorId
    ) {
      return;
    }

    const target = document.getElementById(anchorId);
    if (!target || typeof target.scrollIntoView !== 'function') {
      return;
    }

    target.scrollIntoView({ block: 'start', behavior: 'auto' });
  }, [anchorId, contentMimeType, readerStateHydrated]);
}

function usePersistReaderProgress({
  catalogReturnHref,
  contentItemId,
  currentLocationSignature,
  currentPlace,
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
  currentLocationSignature: string | null;
  currentPlace: ReaderCurrentPlace | null;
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
    );
  }, [persistedReaderState]);

  useEffect(() => {
    if (!readerStateHydrated || currentLocationSignature === null || !currentPlace) {
      return;
    }

    if (
      !persistedReaderState
      && currentLocationSignature === defaultLocationSignature
    ) {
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
    );

    void saveReaderState(contentItemId, payload)
      .then((state) => {
        const mergedSavedPlaces = mergeSavedPlaces(
          state.view_preferences,
          savedPlacesRef.current,
        );
        const normalizedViewPreferences = ensureSavedPlacesViewPreferences(
          state.view_preferences,
          mergedSavedPlaces,
        );
        lastPersistedLocationRef.current = currentLocationSignature;
        setPersistedReaderState({
          ...state,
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
    currentLocationSignature,
    currentPlace,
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

function ReaderResumeBanner({ isAtSavedPlace, resumeTarget }: Readonly<ReaderResumeBannerProps>) {
  if (!resumeTarget) {
    return null;
  }

  return (
    <section className="reader-resume-banner reader-toolbar-panel">
      <div className="stack reader-toolbar-copy compact-gap">
        <span className="kicker">resume</span>
        <h2 className="card-title">Вы остановились здесь</h2>
        <p className="muted">
          {isAtSavedPlace
            ? 'Сейчас вы на последнем сохранённом месте чтения.'
            : resumeTarget.hint ?? 'Вернитесь к последнему сохранённому месту одним нажатием.'}
        </p>
      </div>
      {resumeTarget.href && !isAtSavedPlace ? (
        <Button asChild variant="secondary">
          {resumeTarget.href.startsWith('#') ? (
            <a href={resumeTarget.href}>Перейти к месту</a>
          ) : (
            <Link href={resumeTarget.href}>Перейти к месту</Link>
          )}
        </Button>
      ) : (
        <span className="reader-resume-label">{resumeTarget.label}</span>
      )}
    </section>
  );
}

function ReaderContent({
  descriptor,
  hasRenderableHtml,
  hasRenderableText,
  onSelectionGestureStart,
  plainTextParagraphs,
  readerBodyRef,
}: Readonly<ReaderContentProps>) {
  if (hasRenderableHtml) {
    return (
      <article
        ref={readerBodyRef}
        className="reader-document reader-document-html reader-body reader-scroll-frame reader-rich-content"
        onMouseDownCapture={onSelectionGestureStart}
        onPointerDownCapture={onSelectionGestureStart}
        dangerouslySetInnerHTML={{ __html: descriptor.content?.html ?? '' }}
      />
    );
  }

  if (hasRenderableText) {
    return (
      <article
        ref={readerBodyRef}
        className="reader-document reader-document-plain reader-body stack compact-gap"
        onMouseDownCapture={onSelectionGestureStart}
        onPointerDownCapture={onSelectionGestureStart}
      >
        {plainTextParagraphs.map((paragraph, index) => (
          <p
            key={`${paragraph}-${paragraph.length}`}
            id={`paragraph-${index}`}
          >
            {paragraph}
          </p>
        ))}
      </article>
    );
  }

  return (
    <div className="panel stack compact-gap">
      <h2 className="card-title">Материал пока недоступен</h2>
      <p className="muted">
        {descriptor.status_message ?? 'Открыть этот материал для чтения сейчас нельзя.'}
      </p>
    </div>
  );
}

function ReaderSelectionPopover({
  copyFeedback,
  currentPlace,
  isSavingPlace,
  readerStateHydrated,
  selection,
  onCaptureSelection,
  onClose,
  onCopySelection,
  onExplainSelection,
  onSaveMarkedPlace,
}: Readonly<ReaderSelectionPopoverProps>) {
  const canSaveSelection = Boolean(currentPlace) && readerStateHydrated;
  const popoverRef = useRef<HTMLDialogElement | null>(null);

  useLayoutEffect(() => {
    const element = popoverRef.current;
    if (!element) {
      return;
    }

    if (!selection.position) {
      element.style.removeProperty('--reader-selection-popover-top');
      element.style.removeProperty('--reader-selection-popover-left');
      element.dataset.placement = 'floating';
      return;
    }

    element.style.setProperty('--reader-selection-popover-top', `${selection.position.top}px`);
    element.style.setProperty('--reader-selection-popover-left', `${selection.position.left}px`);
    element.dataset.placement = selection.position.placement;
  }, [selection.position]);

  return (
    <dialog
      open
      ref={popoverRef}
      className="reader-selection-popover"
      aria-label="Действия для выделения"
    >
      <div className="stack compact-gap reader-selection-popover-copy">
        <span className="kicker">выделение</span>
        <p className="reader-selection-preview">«{selection.label}»</p>
        <p className="muted reader-selection-helper-copy">
          {currentPlace
            ? `Можно сохранить пометку у места «${currentPlace.label}» или сразу разобрать фрагмент в Ликее.`
            : 'Можно сохранить пометку или сразу разобрать фрагмент в Ликее.'}
        </p>
        {copyFeedback ? <p className="reader-selection-feedback">{copyFeedback}</p> : null}
      </div>
      <div className="reader-selection-actions">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!canSaveSelection || isSavingPlace}
          onMouseDownCapture={(event) => {
            event.preventDefault();
            onCaptureSelection();
          }}
          onPointerDownCapture={(event) => {
            event.preventDefault();
            onCaptureSelection();
          }}
          onClick={onSaveMarkedPlace}
        >
          {isSavingPlace ? 'Сохраняем…' : 'Сохранить пометку'}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onMouseDownCapture={(event) => {
            event.preventDefault();
            onCaptureSelection();
          }}
          onPointerDownCapture={(event) => {
            event.preventDefault();
            onCaptureSelection();
          }}
          onClick={onCopySelection}
        >
          Копировать цитату
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onMouseDownCapture={(event) => {
            event.preventDefault();
            onCaptureSelection();
          }}
          onPointerDownCapture={(event) => {
            event.preventDefault();
            onCaptureSelection();
          }}
          onClick={onExplainSelection}
        >
          Помощь по фрагменту
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClose}
        >
          Скрыть
        </Button>
      </div>
    </dialog>
  );
}

function ReaderZenToolbar({
  fontScale,
  hasFrontMatterToggle,
  hideFrontMatter,
  onExit,
  onFontScaleChange,
  onToggleFrontMatter,
}: Readonly<{
  fontScale: ZenFontScale;
  hasFrontMatterToggle: boolean;
  hideFrontMatter: boolean;
  onExit: () => void;
  onFontScaleChange: (value: ZenFontScale) => void;
  onToggleFrontMatter: () => void;
}>) {
  return (
    <div className="reader-zen-toolbar-shell">
      <div className="reader-zen-toolbar-group" aria-label="Настройки zen-режима">
        <span className="reader-zen-toolbar-label">Текст</span>
        <fieldset className="reader-zen-scale-controls">
          <legend className="reader-zen-scale-legend">Размер текста</legend>
          <Button
            type="button"
            variant={fontScale === 'compact' ? 'secondary' : 'ghost'}
            size="sm"
            className="reader-zen-control-button"
            aria-pressed={fontScale === 'compact'}
            onClick={() => {
              onFontScaleChange('compact');
            }}
          >
            A−
          </Button>
          <Button
            type="button"
            variant={fontScale === 'default' ? 'secondary' : 'ghost'}
            size="sm"
            className="reader-zen-control-button"
            aria-pressed={fontScale === 'default'}
            onClick={() => {
              onFontScaleChange('default');
            }}
          >
            A
          </Button>
          <Button
            type="button"
            variant={fontScale === 'relaxed' ? 'secondary' : 'ghost'}
            size="sm"
            className="reader-zen-control-button"
            aria-pressed={fontScale === 'relaxed'}
            onClick={() => {
              onFontScaleChange('relaxed');
            }}
          >
            A+
          </Button>
        </fieldset>
        {hasFrontMatterToggle ? (
          <Button
            type="button"
            variant={hideFrontMatter ? 'secondary' : 'ghost'}
            size="sm"
            className="reader-zen-control-button"
            aria-pressed={hideFrontMatter}
            onClick={onToggleFrontMatter}
          >
            {hideFrontMatter ? 'Показать титул' : 'Скрыть титул'}
          </Button>
        ) : null}
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="reader-zen-exit-button"
        onClick={onExit}
      >
        Вернуться к обычному режиму
      </Button>
    </div>
  );
}

function ReaderReadingSurface({
  currentPlace,
  copyFeedback,
  descriptor,
  hasRenderableHtml,
  hasRenderableText,
  hideZenFrontMatter = false,
  isSavingPlace,
  plainTextParagraphs,
  readerBodyRef,
  readerStateHydrated,
  selectionPopover,
  zenFontScale = 'default',
  zenMode = false,
  onCaptureSelection,
  onCloseSelectionPopover,
  onCopySelection,
  onExplainSelection,
  onSaveMarkedPlace,
}: Readonly<ReaderReadingSurfaceProps>) {
  return (
    <div
      className={`reader-reading-surface${zenMode ? ' reader-reading-surface-zen' : ''}`}
      data-zen-font-scale={zenMode ? zenFontScale : undefined}
      data-zen-frontmatter={zenMode && hideZenFrontMatter ? 'hidden' : 'visible'}
    >
      <ReaderContent
        descriptor={descriptor}
        hasRenderableHtml={hasRenderableHtml}
        hasRenderableText={hasRenderableText}
        onSelectionGestureStart={onCaptureSelection}
        plainTextParagraphs={plainTextParagraphs}
        readerBodyRef={readerBodyRef}
      />
      {selectionPopover ? (
        <ReaderSelectionPopover
          copyFeedback={copyFeedback}
          currentPlace={currentPlace}
          isSavingPlace={isSavingPlace}
          readerStateHydrated={readerStateHydrated}
          selection={selectionPopover}
          onCaptureSelection={onCaptureSelection}
          onClose={onCloseSelectionPopover}
          onCopySelection={onCopySelection}
          onExplainSelection={onExplainSelection}
          onSaveMarkedPlace={onSaveMarkedPlace}
        />
      ) : null}
    </div>
  );
}

function ReaderChapterNavigation({
  chapters,
  currentPlace,
  descriptor,
  onSelect,
}: Readonly<ReaderChapterNavigationProps>) {
  if (chapters.length === 0) {
    return null;
  }

  return (
    <section className="panel panel-content stack reader-sidebar-card">
      <span className="kicker">navigation</span>
      <h2 className="card-title">Разделы</h2>
      <div className="reader-sidebar-list scrollable" aria-label="Навигация по разделам">
        {chapters.map((chapter) => {
          const isCurrent = currentPlace?.anchorId === chapter.id;

          return (
            <a
              key={chapter.id}
              href={`#${chapter.id}`}
              className={`reader-sidebar-link${isCurrent ? ' current' : ''}`}
              onClick={() => {
                onSelect({
                  label: chapter.title,
                  hint: getChapterHint(descriptor, chapter.id),
                  anchorId: chapter.id,
                });
              }}
            >
              <strong>{chapter.title}</strong>
              <span className="muted">
                {getChapterHint(descriptor, chapter.id) ?? 'Открыть это место в тексте'}
              </span>
            </a>
          );
        })}
      </div>
    </section>
  );
}

function ReaderSavedPlacesList({
  basePath,
  currentSavedPlaceId,
  emptyHint = 'Выделите фрагмент или сохраните текущее место, чтобы потом быстро к нему вернуться.',
  emptyTitle = 'Пока без отметок',
  savedPlaces,
  scrollable = true,
}: Readonly<{
  basePath: string;
  currentSavedPlaceId: string | null;
  emptyHint?: string;
  emptyTitle?: string;
  savedPlaces: ReaderSavedPlace[];
  scrollable?: boolean;
}>) {
  if (savedPlaces.length > 0) {
    return (
      <div className={`reader-sidebar-list${scrollable ? ' scrollable' : ''}`}>
        {savedPlaces.map((place) => {
          const href = buildSavedPlaceHref(basePath, place);
          const isCurrent = currentSavedPlaceId === place.id;

          return (
            <a
              key={place.id}
              href={href}
              className={`reader-sidebar-link${isCurrent ? ' current' : ''}`}
            >
              <strong>{place.label}</strong>
              {place.hint ? (
                <span className="muted">{place.hint}</span>
              ) : (
                <span className="muted">Быстрый возврат к сохранённому месту</span>
              )}
            </a>
          );
        })}
      </div>
    );
  }

  return (
    <div className="reader-sidebar-link static">
      <strong>{emptyTitle}</strong>
      <span className="muted">{emptyHint}</span>
    </div>
  );
}

function ReaderSavedPlacesCard({
  basePath,
  currentPlace,
  currentSavedPlaceId,
  isSavingPlace,
  readerStateHydrated,
  savedPlaces,
  onCaptureSelection,
  onSaveMarkedPlace,
}: Readonly<ReaderSavedPlacesCardProps>) {
  return (
    <section className="panel panel-content stack reader-sidebar-card">
      <span className="kicker">saved places</span>
      <h2 className="card-title">Пометки</h2>
      <p className="muted">
        Здесь сохраняются ваши выделения и быстрые точки возврата по книге.
      </p>
      <div className="detail-actions">
        <Button
          type="button"
          variant="secondary"
          disabled={isSavingPlace || currentPlace === null || !readerStateHydrated}
          onMouseDownCapture={onCaptureSelection}
          onPointerDownCapture={onCaptureSelection}
          onClick={onSaveMarkedPlace}
        >
          {isSavingPlace ? 'Сохраняем отметку…' : 'Отметить текущее место'}
        </Button>
      </div>
      <ReaderSavedPlacesList
        basePath={basePath}
        currentSavedPlaceId={currentSavedPlaceId}
        savedPlaces={savedPlaces}
      />
    </section>
  );
}

function ReaderZenSavedPlacesCard({
  basePath,
  currentSavedPlaceId,
  savedPlaces,
}: Readonly<{
  basePath: string;
  currentSavedPlaceId: string | null;
  savedPlaces: ReaderSavedPlace[];
}>) {
  if (savedPlaces.length === 0) {
    return null;
  }

  return (
    <section className="panel panel-content stack reader-sidebar-card reader-zen-saved-places">
      <span className="kicker">saved places</span>
      <h2 className="card-title">Пометки</h2>
      <p className="muted">
        Последние отмеченные места остаются под рукой и в zen-режиме.
      </p>
      <ReaderSavedPlacesList
        basePath={basePath}
        currentSavedPlaceId={currentSavedPlaceId}
        savedPlaces={savedPlaces}
        scrollable={false}
      />
    </section>
  );
}

function ReaderPersonalCopyCard({
  deleteError,
  isDeleting,
  personalCopy,
  onDeleteCopy,
}: Readonly<ReaderPersonalCopyCardProps>) {
  if (!personalCopy) {
    return null;
  }

  return (
    <div className="panel panel-content stack reader-sidebar-card reader-copy-card">
      <span className="kicker">personal copy</span>
      <h2 className="card-title">Личная копия</h2>
      <p className="muted">
        Копия готова для чтения и полнотекстового поиска в вашей личной библиотеке.
      </p>
      <div className="section-heading-meta">
        <span>{personalCopy.char_count.toLocaleString('ru-RU')} знаков</span>
        <span>{personalCopy.storage_scope}</span>
      </div>
      <div className="detail-actions">
        <Button asChild variant="secondary">
          <Link href="/me/search">Искать по моей библиотеке</Link>
        </Button>
        {personalCopy.deletion_supported ? (
          <Button
            type="button"
            variant="secondary"
            onClick={onDeleteCopy}
            disabled={isDeleting}
          >
            {isDeleting ? 'Удаляем…' : 'Удалить личную копию'}
          </Button>
        ) : null}
      </div>
      {deleteError ? <p className="muted">{deleteError}</p> : null}
    </div>
  );
}

function ReaderLyceumCard({
  bookHref,
  helperMessage,
  isSubmitting,
  onExplainSelection,
}: Readonly<ReaderLyceumCardProps>) {
  return (
    <section className="panel panel-content stack reader-sidebar-card">
      <span className="kicker">Ликей</span>
      <h2 className="card-title">Разобрать книгу или фрагмент</h2>
      <p className="muted">
        Книга уходит в book mode, а выделенное место — в passage mode. Так разговор не теряет нужный масштаб.
      </p>
      <div className="detail-actions">
        <Button asChild variant="secondary">
          <Link href={bookHref}>Спросить о книге в Ликее</Link>
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={isSubmitting}
          onClick={onExplainSelection}
        >
          Объяснить выделение в Ликее
        </Button>
      </div>
      {helperMessage ? <p className="muted reader-selection-hint">{helperMessage}</p> : null}
    </section>
  );
}

export function ReaderView(
  { descriptor, basePath }: Readonly<ReaderViewProps>,
) {
  const router = useRouter();
  const [isDeleting, startDeleteTransition] = useTransition();
  const [isZenMode, setIsZenMode] = useState(false);
  const [zenFontScale, setZenFontScale] = useState<ZenFontScale>('default');
  const [hideZenFrontMatter, setHideZenFrontMatter] = useState(false);
  const [zenFrontMatterAvailable, setZenFrontMatterAvailable] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [copyRemoved, setCopyRemoved] = useState(false);
  const [isSavingPlace, setIsSavingPlace] = useState(false);
  const [selectionFeedback, setSelectionFeedback] = useState<string | null>(null);
  const [lyceumMessage, setLyceumMessage] = useState<string | null>(null);
  const [selectionPopover, setSelectionPopover] = useState<ReaderSelectionSnapshot | null>(null);
  const [activeSection, setActiveSection] = useState<ReaderCurrentPlace | null>(
    getDefaultCurrentPlace(descriptor),
  );
  const pendingSelectionRef = useRef<ReaderSelectionSnapshot | null>(null);
  const isSelectionGestureActiveRef = useRef(false);
  const readerBodyRef = useRef<HTMLElement | null>(null);
  const {
    persistedReaderState,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  } = useHydrateReaderState(descriptor.content_item_id, setActiveSection);

  const plainTextParagraphs = useMemo(
    () => splitPlainText(descriptor.content?.text ?? ''),
    [descriptor.content?.text],
  );
  const hasRenderableHtml = descriptor.content?.mime_type === 'text/html' && !!descriptor.content?.html;
  const hasRenderableText = descriptor.content?.mime_type === 'text/plain' && plainTextParagraphs.length > 0;
  const defaultCurrentPlace = useMemo(
    () => getDefaultCurrentPlace(descriptor),
    [descriptor],
  );
  const currentPlace = activeSection ?? defaultCurrentPlace;
  const defaultLocationSignature = useMemo(
    () => buildLocationSignature(defaultCurrentPlace),
    [defaultCurrentPlace],
  );
  const resumeTarget = useMemo(
    () => buildResumeTarget(basePath, descriptor, persistedReaderState),
    [basePath, descriptor, persistedReaderState],
  );
  const currentLocationSignature = useMemo(
    () => buildLocationSignature(currentPlace),
    [currentPlace],
  );
  const currentSavedPlaceId = useMemo(
    () => (currentPlace ? buildSavedPlaceId(currentPlace) : null),
    [currentPlace],
  );
  const lyceumBookHref = useMemo(
    () => buildLyceumBookHref({
      contentItemId: descriptor.content_item_id,
      title: descriptor.title,
    }),
    [descriptor.content_item_id, descriptor.title],
  );
  const persistedViewPreferences = useMemo(
    () => (isRecord(persistedReaderState?.view_preferences) ? persistedReaderState.view_preferences : {}),
    [persistedReaderState],
  );
  const catalogReturnHref = useMemo(() => {
    const [, search = ''] = basePath.split('?');
    if (!search) {
      return null;
    }

    return getCatalogReturnHrefFromSearchParams(
      Object.fromEntries(new URLSearchParams(search).entries()),
    );
  }, [basePath]);
  const isAtSavedPlace = Boolean(
    resumeTarget?.anchorId
      && currentPlace?.anchorId
      && resumeTarget.anchorId === currentPlace.anchorId,
  );
  useTrackHtmlActiveSection(descriptor, setActiveSection);
  useResumeAnchorScroll(
    descriptor.content?.mime_type,
    readerStateHydrated,
    resumeTarget?.anchorId,
  );
  usePersistReaderProgress({
    catalogReturnHref,
    contentItemId: descriptor.content_item_id,
    currentLocationSignature,
    currentPlace,
    defaultLocationSignature,
    descriptor,
    persistedReaderState,
    persistedViewPreferences,
    readerStateHydrated,
    savedPlaces,
    setPersistedReaderState,
    setSavedPlaces,
  });

  useEffect(() => {
    if (globalThis.document === undefined) {
      return;
    }

    const commitSelectionSnapshot = () => {
      const nextSelection = readSelectionSnapshotFromElement(readerBodyRef.current);
      pendingSelectionRef.current = nextSelection;
      setSelectionPopover(nextSelection);
      setSelectionFeedback(null);
    };

    const handleSelectionChange = () => {
      pendingSelectionRef.current = readSelectionSnapshotFromElement(readerBodyRef.current);
      if (isSelectionGestureActiveRef.current) {
        return;
      }

      commitSelectionSnapshot();
    };

    const handleSelectionGestureEnd = () => {
      if (!isSelectionGestureActiveRef.current) {
        return;
      }

      isSelectionGestureActiveRef.current = false;
      if (typeof globalThis.queueMicrotask === 'function') {
        globalThis.queueMicrotask(commitSelectionSnapshot);
        return;
      }

      void Promise.resolve().then(commitSelectionSnapshot);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    globalThis.addEventListener('pointerup', handleSelectionGestureEnd, true);
    globalThis.addEventListener('mouseup', handleSelectionGestureEnd, true);

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      globalThis.removeEventListener('pointerup', handleSelectionGestureEnd, true);
      globalThis.removeEventListener('mouseup', handleSelectionGestureEnd, true);
    };
  }, []);

  useEffect(() => {
    if (globalThis.document === undefined) {
      return;
    }

    const previousOverflow = document.body.style.overflow;

    if (isZenMode) {
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isZenMode]);

  useLayoutEffect(() => {
    if (!isZenMode || !hasRenderableHtml) {
      setZenFrontMatterAvailable(false);
      setHideZenFrontMatter(false);
      clearZenFrontMatterMarks(readerBodyRef.current);
      return;
    }

    const hasFrontMatter = markZenFrontMatter(readerBodyRef.current);
    syncZenFrontMatterVisibility(readerBodyRef.current, hasFrontMatter && hideZenFrontMatter);
    setZenFrontMatterAvailable(hasFrontMatter);

    if (!hasFrontMatter) {
      setHideZenFrontMatter(false);
    }

    return () => {
      clearZenFrontMatterMarks(readerBodyRef.current);
    };
  }, [descriptor.content?.html, hasRenderableHtml, hideZenFrontMatter, isZenMode]);

  useEffect(() => {
    if (!selectionPopover) {
      return;
    }

    const clearSelectionUi = () => {
      dismissSelectionPopover(true);
    };

    const readerBodyElement = readerBodyRef.current;
    globalThis.addEventListener('scroll', clearSelectionUi, true);
    globalThis.addEventListener('resize', clearSelectionUi);
    readerBodyElement?.addEventListener('scroll', clearSelectionUi);

    return () => {
      globalThis.removeEventListener('scroll', clearSelectionUi, true);
      globalThis.removeEventListener('resize', clearSelectionUi);
      readerBodyElement?.removeEventListener('scroll', clearSelectionUi);
    };
  }, [selectionPopover]);

  useEffect(() => {
    if (!selectionPopover) {
      return;
    }

    setSelectionFeedback(null);
  }, [currentLocationSignature, selectionPopover]);

  useEffect(() => {
    if (!isZenMode || globalThis.window === undefined) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clearBrowserSelection();
        pendingSelectionRef.current = null;
        setSelectionPopover(null);
        setIsZenMode(false);
      }
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [isZenMode]);

  function handleDeleteCopy() {
    setDeleteError(null);
    startDeleteTransition(async () => {
      try {
        await deletePersonalCopy(descriptor.content_item_id);
        setCopyRemoved(true);
        router.refresh();
      } catch (error) {
        setDeleteError(
          error instanceof Error ? error.message : 'Не удалось удалить личную копию.',
        );
      }
    });
  }

  function dismissSelectionPopover(clearSelection = false) {
    pendingSelectionRef.current = null;
    setSelectionPopover(null);
    setSelectionFeedback(null);

    if (clearSelection) {
      clearBrowserSelection();
    }
  }

  function readPendingSelection(): ReaderSelectionSnapshot | null {
    return pendingSelectionRef.current
      ?? selectionPopover
      ?? readSelectionSnapshotFromElement(readerBodyRef.current);
  }

  function captureSelectionSnapshot() {
    isSelectionGestureActiveRef.current = true;
    pendingSelectionRef.current = null;
    setSelectionPopover(null);
    setSelectionFeedback(null);
  }

  function handleExplainSelectionInLyceum() {
    const fragment = readPendingSelection()?.fragment ?? null;
    if (!fragment) {
      setLyceumMessage('Сначала выделите фрагмент в тексте, а потом отправьте его в Ликей.');
      return;
    }

    setLyceumMessage(null);
    dismissSelectionPopover(true);
    router.push(buildLyceumPassageHref({
      contentItemId: descriptor.content_item_id,
      title: descriptor.title,
      fragment,
      placeLabel: currentPlace?.label,
      placeHint: currentPlace?.hint,
    }));
  }

  function handleCopySelection() {
    const selection = readPendingSelection();
    if (!selection) {
      setSelectionFeedback('Сначала выделите фрагмент, который хотите скопировать.');
      return;
    }

    void copyTextToClipboard(selection.fullText)
      .then(() => {
        setSelectionFeedback('Цитата скопирована.');
      })
      .catch(() => {
        setSelectionFeedback('Не удалось скопировать цитату.');
      });
  }

  function handleSaveMarkedPlace() {
    if (!currentPlace) {
      return;
    }

    const selectionLabel = readPendingSelection()?.label ?? null;
    dismissSelectionPopover(true);

    const nextSavedPlaces = sanitizeSavedPlaces([
      ...savedPlaces,
      buildSavedPlaceFromSelection(currentPlace, selectionLabel),
    ]);
    const previousSavedPlaces = savedPlaces;
    const payload = buildReaderStatePayload(
      descriptor,
      currentPlace,
      nextSavedPlaces,
      persistedViewPreferences,
      catalogReturnHref,
    );

    setIsSavingPlace(true);
    setSavedPlaces(nextSavedPlaces);

    void saveReaderState(descriptor.content_item_id, payload)
      .then((state) => {
        const mergedSavedPlaces = mergeSavedPlaces(
          state.view_preferences,
          nextSavedPlaces,
        );
        const normalizedViewPreferences = ensureSavedPlacesViewPreferences(
          state.view_preferences,
          mergedSavedPlaces,
        );
        setPersistedReaderState({
          ...state,
          view_preferences: normalizedViewPreferences,
        });
        setSavedPlaces(mergedSavedPlaces);
      })
      .catch((error) => {
        setSavedPlaces(previousSavedPlaces);

        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
        }
      })
      .finally(() => {
        setIsSavingPlace(false);
      });
  }

  const personalCopy = copyRemoved ? null : descriptor.personal_copy;
  const currentProgress = Math.round(
    persistedReaderState?.progress_percent ?? computeProgressPercent(descriptor, currentPlace),
  );

  if (isZenMode) {
    return (
      <dialog
        open
        className="reader-zen-overlay"
        aria-modal="true"
        aria-label="Дзен-режим чтения"
      >
        <div className="reader-zen-topbar">
          <ReaderZenToolbar
            fontScale={zenFontScale}
            hasFrontMatterToggle={zenFrontMatterAvailable}
            hideFrontMatter={hideZenFrontMatter}
            onExit={() => {
              dismissSelectionPopover(true);
              setIsZenMode(false);
            }}
            onFontScaleChange={setZenFontScale}
            onToggleFrontMatter={() => {
              setHideZenFrontMatter((currentValue) => !currentValue);
            }}
          />
        </div>
        <div className="reader-zen-stage">
          <ReaderZenSavedPlacesCard
            basePath={basePath}
            currentSavedPlaceId={currentSavedPlaceId}
            savedPlaces={savedPlaces}
          />
          <ReaderReadingSurface
            currentPlace={currentPlace}
            copyFeedback={selectionFeedback}
            descriptor={descriptor}
            hasRenderableHtml={hasRenderableHtml}
            hasRenderableText={hasRenderableText}
            hideZenFrontMatter={hideZenFrontMatter}
            isSavingPlace={isSavingPlace}
            plainTextParagraphs={plainTextParagraphs}
            readerBodyRef={readerBodyRef}
            readerStateHydrated={readerStateHydrated}
            selectionPopover={selectionPopover}
            zenFontScale={zenFontScale}
            zenMode
            onCaptureSelection={captureSelectionSnapshot}
            onCloseSelectionPopover={() => {
              dismissSelectionPopover(true);
            }}
            onCopySelection={handleCopySelection}
            onExplainSelection={handleExplainSelectionInLyceum}
            onSaveMarkedPlace={handleSaveMarkedPlace}
          />
        </div>
      </dialog>
    );
  }

  return (
    <section className="panel panel-content stack reader-shell">
      <div className="section-heading reader-header">
        <div className="stack compact-gap section-heading-copy">
          <span className="kicker">reader</span>
          <h1 className="detail-title">{descriptor.title}</h1>
          <p className="muted">
            {descriptor.status_message ?? 'Материал открыт целиком для чтения.'}
          </p>
        </div>
        <div className="section-heading-meta reader-header-meta">
          <span>{descriptor.reader_type}</span>
          <span>{descriptor.reader_status}</span>
          {descriptor.content ? <span>{descriptor.content.char_count.toLocaleString('ru-RU')} знаков</span> : null}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              dismissSelectionPopover(true);
              setIsZenMode(true);
            }}
          >
            Дзен-режим
          </Button>
        </div>
      </div>

      <div className="reader-content-layout">
        <div className="stack reader-main-column">
          <ReaderResumeBanner
            isAtSavedPlace={isAtSavedPlace}
            resumeTarget={resumeTarget}
          />

          <section className="reader-toolbar-panel reader-status-panel">
            <div className="stack compact-gap reader-status-heading">
              <span className="kicker">current context</span>
              <h2 className="card-title">Где вы сейчас</h2>
            </div>
            <div className="meta-list reader-meta-list reader-context-meta">
              <span>Прогресс {currentProgress}%</span>
              <span>{currentPlace?.label ?? 'Холодный старт'}</span>
              {currentPlace?.hint ? <span>{currentPlace.hint}</span> : null}
              <span>
                Последний вход: {formatDateTime(persistedReaderState?.last_opened_at ?? null)}
              </span>
            </div>
          </section>

          <ReaderReadingSurface
            currentPlace={currentPlace}
            copyFeedback={selectionFeedback}
            descriptor={descriptor}
            hasRenderableHtml={hasRenderableHtml}
            hasRenderableText={hasRenderableText}
            isSavingPlace={isSavingPlace}
            plainTextParagraphs={plainTextParagraphs}
            readerBodyRef={readerBodyRef}
            readerStateHydrated={readerStateHydrated}
            selectionPopover={selectionPopover}
            onCaptureSelection={captureSelectionSnapshot}
            onCloseSelectionPopover={() => {
              dismissSelectionPopover(true);
            }}
            onCopySelection={handleCopySelection}
            onExplainSelection={handleExplainSelectionInLyceum}
            onSaveMarkedPlace={handleSaveMarkedPlace}
          />
        </div>

        <aside className="stack reader-sidebar">
          <ReaderChapterNavigation
            chapters={descriptor.chapters}
            currentPlace={currentPlace}
            descriptor={descriptor}
            onSelect={setActiveSection}
          />

          <ReaderSavedPlacesCard
            basePath={basePath}
            currentPlace={currentPlace}
            currentSavedPlaceId={currentSavedPlaceId}
            isSavingPlace={isSavingPlace}
            readerStateHydrated={readerStateHydrated}
            savedPlaces={savedPlaces}
            onCaptureSelection={captureSelectionSnapshot}
            onSaveMarkedPlace={handleSaveMarkedPlace}
          />

          <ReaderLyceumCard
            bookHref={lyceumBookHref}
            helperMessage={lyceumMessage}
            isSubmitting={isSavingPlace}
            onExplainSelection={handleExplainSelectionInLyceum}
          />

          <ReaderPersonalCopyCard
            deleteError={deleteError}
            isDeleting={isDeleting}
            personalCopy={personalCopy}
            onDeleteCopy={handleDeleteCopy}
          />
        </aside>
      </div>
    </section>
  );
}
