'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getCurrentUser } from '@/lib/api/auth';
import { ApiError, AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import { deletePersonalCopy, getReaderState, saveReaderState } from '@/lib/api/personalization';
import { cn } from '@/lib/utils';
import type { UserSummary } from '@/lib/types/auth';
import type { ReaderState } from '@/lib/types/personalization';
import type { ReaderChunkPage, ReaderDescriptor } from '@/lib/types/reader';

type ReaderViewProps = {
  descriptor: ReaderDescriptor;
  basePath: string;
  hasExplicitChunkOffset?: boolean;
};

type StoredReaderPosition = {
  chunkOffset: number;
  chunkLimit: number;
};

type SavedPlace = {
  id: string;
  label: string;
  hint: string | null;
  chunkOffset: number | null;
  chunkLimit: number | null;
  anchorId: string | null;
  createdAt: string;
};

type HtmlSectionPosition = {
  id: string;
  title: string | null;
};

const READER_STORAGE_PREFIX = 'khomelib-reader-position:';
const MAX_SAVED_PLACES = 100;

const toneMap: Record<ReaderDescriptor['reader_status'], 'ok' | 'warn'> = {
  ready: 'ok',
  fallback: 'warn',
  pending: 'warn',
  unavailable: 'warn',
};

const statusLabelMap: Record<ReaderDescriptor['reader_status'], string> = {
  ready: 'Reader готов',
  fallback: 'Используется fallback reader',
  pending: 'Reader ещё готовится',
  unavailable: 'Reader недоступен',
};

const statusDescriptionMap: Record<ReaderDescriptor['reader_status'], string> = {
  ready: 'Материал подготовлен для спокойного чтения и удобной навигации по тексту.',
  fallback: 'Доступно упрощённое текстовое представление: читать уже можно, но часть структуры может быть потеряна.',
  pending: 'Личная копия и навигация по тексту ещё готовятся. Reader откроется в более полном виде после завершения обработки.',
  unavailable: 'Сейчас материал нельзя открыть в читательском режиме — попробуйте позже или вернитесь к исходному файлу.',
};

const readerTypeLabelMap: Record<ReaderDescriptor['reader_type'], string> = {
  'fb2-html': 'FB2 reader',
  'epub-html': 'EPUB reader',
  'plain-text': 'Plain text reader',
  'pdf-placeholder': 'PDF placeholder',
  unavailable: 'Reader unavailable',
};

function splitIntoParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/g)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function buildReaderHref(basePath: string, chunkOffset: number, chunkLimit: number): string {
  const params = new URLSearchParams({
    chunk_offset: String(chunkOffset),
    chunk_limit: String(chunkLimit),
  });
  return `${basePath}?${params.toString()}`;
}

function getReaderStorageKey(contentItemId: string): string {
  return `${READER_STORAGE_PREFIX}${contentItemId}`;
}

function getChunkPageOffset(chunkIndex: number, chunkLimit: number): number {
  return Math.floor(chunkIndex / chunkLimit) * chunkLimit;
}

function formatSourceFormat(value: string | null): string | null {
  return value ? value.toUpperCase() : null;
}

function buildTextPreview(text: string, maxLength: number = 88): string {
  const normalized = text.replace(/\s+/g, ' ').trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  const shortened = normalized.slice(0, maxLength);
  const lastSpace = shortened.lastIndexOf(' ');
  const preview = lastSpace > 24 ? shortened.slice(0, lastSpace) : shortened;

  return `${preview}…`;
}

function normalizeReaderLabel(text: string, maxLength: number = 88): string | null {
  const normalized = text.replace(/\s+/g, ' ').trim();

  if (!normalized) {
    return null;
  }

  return buildTextPreview(normalized, maxLength);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function buildPageLabel(pageNumber: number): string {
  return `Страница ${pageNumber}`;
}

function isNodeWithinElement(node: Node | null, element: HTMLElement | null): boolean {
  if (!node || !element) {
    return false;
  }

  const candidate = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;

  return candidate instanceof Node ? element.contains(candidate) : false;
}

function readSelectionLabelFromElement(element: HTMLElement | null): string | null {
  if (!element || typeof window.getSelection !== 'function') {
    return null;
  }

  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return null;
  }

  const selectionText = normalizeReaderLabel(selection.toString(), 72);

  if (!selectionText) {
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

  return selectionText;
}

function buildSavedPlaceFromSelection(currentPlace: SavedPlace, selectionLabel: string | null): SavedPlace {
  if (!selectionLabel || selectionLabel === currentPlace.label) {
    return currentPlace;
  }

  const hintParts = [currentPlace.label, currentPlace.hint].filter(
    (part, index, parts): part is string => Boolean(part) && parts.indexOf(part) === index,
  );

  return {
    ...currentPlace,
    label: selectionLabel,
    hint: hintParts.length > 0 ? hintParts.join(' · ') : null,
  };
}

function sanitizeSavedPlaces(places: SavedPlace[]): SavedPlace[] {
  const uniquePlaces = new Map<string, SavedPlace>();

  for (const place of places) {
    if (!place.id.trim()) {
      continue;
    }

    if (!uniquePlaces.has(place.id)) {
      uniquePlaces.set(place.id, place);
    }
  }

  return Array.from(uniquePlaces.values())
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, MAX_SAVED_PLACES);
}

function parseSavedPlaces(viewPreferences: Record<string, unknown>): SavedPlace[] {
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
    const createdAt = typeof rawPlace.created_at === 'string' ? rawPlace.created_at : new Date(0).toISOString();
    const hint = typeof rawPlace.hint === 'string' && rawPlace.hint.trim() ? rawPlace.hint.trim() : null;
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
      chunkOffset: Number.isFinite(chunkOffset) ? chunkOffset : null,
      chunkLimit: Number.isFinite(chunkLimit) && chunkLimit > 0 ? chunkLimit : null,
      anchorId,
      createdAt,
    } satisfies SavedPlace];
  });

  return sanitizeSavedPlaces(parsedPlaces);
}

function serializeSavedPlaces(places: SavedPlace[]): Array<Record<string, unknown>> {
  return places.map((place) => ({
    id: place.id,
    label: place.label,
    hint: place.hint,
    chunk_offset: place.chunkOffset,
    chunk_limit: place.chunkLimit,
    anchor_id: place.anchorId,
    created_at: place.createdAt,
  }));
}

function buildSavedPlaceHref(basePath: string, place: SavedPlace): string | null {
  if (place.anchorId) {
    return `#${place.anchorId}`;
  }

  if (
    place.chunkOffset !== null
    && place.chunkLimit !== null
    && Number.isFinite(place.chunkOffset)
    && Number.isFinite(place.chunkLimit)
    && place.chunkLimit > 0
  ) {
    return buildReaderHref(basePath, place.chunkOffset, place.chunkLimit);
  }

  return null;
}

function buildSavedPlaceId(place: SavedPlace): string {
  return place.anchorId
    ? `place-${place.anchorId}`
    : `place-${place.chunkOffset ?? 'text'}-${place.chunkLimit ?? 'full'}`;
}

function buildLastReadLink(
  basePath: string,
  state: ReaderState | null,
): { label: string; hint: string | null; href: string | null } | null {
  if (!state) {
    return null;
  }

  const locator = isRecord(state.current_locator) ? state.current_locator : {};
  const label = typeof locator.navigation_label === 'string' && locator.navigation_label.trim()
    ? locator.navigation_label.trim()
    : null;
  const hint = typeof locator.navigation_hint === 'string' && locator.navigation_hint.trim()
    ? locator.navigation_hint.trim()
    : null;
  const anchorId = typeof locator.anchor_id === 'string' && locator.anchor_id.trim()
    ? locator.anchor_id.trim()
    : null;

  if (anchorId) {
    return {
      label: label ?? 'Последнее место',
      hint,
      href: `#${anchorId}`,
    };
  }

  const chunkOffset = Number(locator.chunk_offset);
  const chunkLimit = Number(locator.chunk_limit);

  if (Number.isFinite(chunkOffset) && Number.isFinite(chunkLimit) && chunkLimit > 0) {
    return {
      label: label ?? buildPageLabel(Math.floor(chunkOffset / chunkLimit) + 1),
      hint,
      href: buildReaderHref(basePath, chunkOffset, chunkLimit),
    };
  }

  return label ? { label, hint, href: null } : null;
}

function readStoredReaderPosition(contentItemId: string): StoredReaderPosition | null {
  try {
    const rawValue = window.localStorage.getItem(getReaderStorageKey(contentItemId));
    if (!rawValue) {
      return null;
    }

    const parsed = JSON.parse(rawValue) as Partial<StoredReaderPosition>;
    const chunkOffset = Number(parsed.chunkOffset);
    const chunkLimit = Number(parsed.chunkLimit);

    if (!Number.isFinite(chunkOffset) || !Number.isFinite(chunkLimit) || chunkLimit <= 0) {
      return null;
    }

    return {
      chunkOffset,
      chunkLimit,
    };
  } catch {
    return null;
  }
}

function normalizeRemoteReaderPosition(state: ReaderState): StoredReaderPosition | null {
  const locator = state.current_locator as Record<string, unknown>;
  const chunkOffset = Number(locator.chunk_offset);
  const chunkLimit = Number(locator.chunk_limit);

  if (!Number.isFinite(chunkOffset) || !Number.isFinite(chunkLimit) || chunkLimit <= 0) {
    return null;
  }

  return {
    chunkOffset,
    chunkLimit,
  };
}

function renderChunkParagraphs(chunk: ReaderChunkPage): ReactNode {
  const paragraphs = splitIntoParagraphs(chunk.chunk_text);

  return paragraphs.length > 0
    ? paragraphs.map((paragraph, index) => (
        <p key={`${chunk.chunk_index}-${index}`}>{paragraph}</p>
      ))
    : <p>{chunk.chunk_text}</p>;
}

export function ReaderView({
  descriptor,
  basePath,
  hasExplicitChunkOffset = false,
}: ReaderViewProps) {
  const readerBodyRef = useRef<HTMLElement | null>(null);
  const pendingSelectionLabelRef = useRef<string | null>(null);
  const [sessionUser, setSessionUser] = useState<UserSummary | null | undefined>(undefined);
  const [isDeletingPersonalCopy, setIsDeletingPersonalCopy] = useState(false);
  const [isSavingPlace, setIsSavingPlace] = useState(false);
  const [persistedReaderState, setPersistedReaderState] = useState<ReaderState | null>(null);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const [readerStateHydrated, setReaderStateHydrated] = useState(false);
  const [editingPlaceId, setEditingPlaceId] = useState<string | null>(null);
  const [editingPlaceLabel, setEditingPlaceLabel] = useState('');
  const [activeHtmlSection, setActiveHtmlSection] = useState<HtmlSectionPosition | null>(
    descriptor.chapters[0]
      ? { id: descriptor.chapters[0].id, title: descriptor.chapters[0].title }
      : null,
  );
  const paragraphs = descriptor.content ? splitIntoParagraphs(descriptor.content.text) : [];
  const tone = toneMap[descriptor.reader_status];
  const hasHtmlContent = descriptor.content?.mime_type === 'text/html' && Boolean(descriptor.content.html);
  const hasChunkedContent = descriptor.total_chunks > 0;
  const hasPreviousPage = hasChunkedContent && descriptor.chunk_offset > 0;
  const hasNextPage =
    hasChunkedContent && descriptor.chunk_offset + descriptor.chunk_limit < descriptor.total_chunks;
  const previousOffset = Math.max(0, descriptor.chunk_offset - descriptor.chunk_limit);
  const nextOffset = descriptor.chunk_offset + descriptor.chunk_limit;
  const currentPage = hasChunkedContent
    ? Math.floor(descriptor.chunk_offset / descriptor.chunk_limit) + 1
    : 1;
  const totalPages = hasChunkedContent
    ? Math.max(1, Math.ceil(descriptor.total_chunks / descriptor.chunk_limit))
    : 1;
  const readerTypeLabel = readerTypeLabelMap[descriptor.reader_type];
  const statusDescription = statusDescriptionMap[descriptor.reader_status];
  const sourceFormatLabel = formatSourceFormat(descriptor.source_format);
  const chunkPreviewByIndex = new Map(
    descriptor.chunks.map((chunk) => [chunk.chunk_index, buildTextPreview(chunk.chunk_text)]),
  );
  const currentChunk = descriptor.chunks[0] ?? null;
  const currentPageLabel = buildPageLabel(currentPage);
  const currentPlace: SavedPlace | null = hasHtmlContent
    ? {
        id: `anchor:${activeHtmlSection?.id ?? descriptor.chapters[0]?.id ?? 'document-start'}`,
        label: activeHtmlSection?.title ?? descriptor.chapters[0]?.title ?? 'Начало книги',
        hint: 'Место внутри структуры документа',
        chunkOffset: null,
        chunkLimit: null,
        anchorId: activeHtmlSection?.id ?? descriptor.chapters[0]?.id ?? null,
        createdAt: new Date().toISOString(),
      }
    : hasChunkedContent
      ? {
          id: `page:${descriptor.chunk_offset}:${descriptor.chunk_limit}`,
          label: currentChunk?.section_label ?? currentPageLabel,
          hint: currentChunk?.section_label
            ? `${currentPageLabel} · ${buildTextPreview(currentChunk.chunk_text)}`
            : buildTextPreview(currentChunk?.chunk_text ?? currentPageLabel),
          chunkOffset: descriptor.chunk_offset,
          chunkLimit: descriptor.chunk_limit,
          anchorId: null,
          createdAt: new Date().toISOString(),
        }
      : descriptor.content
        ? {
            id: 'document:full-text',
            label: 'Полный текст',
            hint: `${descriptor.content.char_count} символов`,
            chunkOffset: null,
            chunkLimit: null,
            anchorId: null,
            createdAt: new Date().toISOString(),
          }
        : null;
  const lastReadLink = buildLastReadLink(basePath, persistedReaderState)
    ?? (currentPlace ? { label: currentPlace.label, hint: currentPlace.hint, href: buildSavedPlaceHref(basePath, currentPlace) } : null);
  const documentNavigationItems = descriptor.chapters.length > 0
    ? descriptor.chapters.map((chapter, index) => ({
        id: chapter.id,
        label: chapter.title,
        hint: chapter.depth > 1 ? `Подраздел · уровень ${chapter.depth}` : `Раздел ${index + 1}`,
        depth: chapter.depth,
        href: `#${chapter.id}`,
      }))
    : descriptor.locator_seeds.map((seed) => ({
        id: `seed-${seed.chunk_index}`,
        label: seed.label ?? chunkPreviewByIndex.get(seed.chunk_index) ?? `Место ${seed.chunk_index + 1}`,
        hint: seed.label
          ? (chunkPreviewByIndex.get(seed.chunk_index) ?? 'Открыть это место в тексте')
          : 'Открыть это место в тексте',
        depth: 1,
        href: buildReaderHref(
          basePath,
          getChunkPageOffset(seed.chunk_index, descriptor.chunk_limit),
          descriptor.chunk_limit,
        ),
      }));
  const markedPlaces = savedPlaces.map((place) => ({
    ...place,
    viewId: buildSavedPlaceId(place),
    href: buildSavedPlaceHref(basePath, place),
  }));
  const currentPlaceHref = currentPlace ? buildSavedPlaceHref(basePath, currentPlace) : null;
  const isAtLastReadPlace = Boolean(
    lastReadLink
    && currentPlaceHref
    && lastReadLink.href
    && lastReadLink.href === currentPlaceHref,
  );

  function resetPlaceEditing() {
    setEditingPlaceId(null);
    setEditingPlaceLabel('');
  }

  function captureSelectionLabel(): string | null {
    const selectionLabel = readSelectionLabelFromElement(readerBodyRef.current);
    pendingSelectionLabelRef.current = selectionLabel;
    return selectionLabel;
  }

  function buildReaderStatePayload(placesToPersist: SavedPlace[]) {
    return {
      current_locator: {
        chunk_offset: descriptor.chunk_offset,
        chunk_limit: descriptor.chunk_limit,
        reader_type: descriptor.reader_type,
        navigation_label: currentPlace?.label,
        navigation_hint: currentPlace?.hint,
        anchor_id: currentPlace?.anchorId,
      },
      progress_percent:
        descriptor.total_chunks > 0
          ? Math.min(100, ((descriptor.chunk_offset + descriptor.chunks.length) / descriptor.total_chunks) * 100)
          : 0,
      view_preferences: {
        source_format: descriptor.source_format,
        chunk_limit: descriptor.chunk_limit,
        saved_places: serializeSavedPlaces(placesToPersist),
      },
    };
  }

  function persistMarkedPlaces(nextSavedPlaces: SavedPlace[]) {
    if (!sessionUser) {
      return;
    }

    const previousPlaces = savedPlaces;
    setIsSavingPlace(true);
    setSavedPlaces(nextSavedPlaces);

    void saveReaderState(
      descriptor.content_item_id,
      buildReaderStatePayload(nextSavedPlaces),
    )
      .then((nextState) => {
        setPersistedReaderState(nextState);
        setSavedPlaces(parseSavedPlaces(nextState.view_preferences));
      })
      .catch((error) => {
        setSavedPlaces(previousPlaces);

        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
          return;
        }
      })
      .finally(() => {
        setIsSavingPlace(false);
      });
  }

  function commitPlaceRename(placeId: string) {
    if (!sessionUser) {
      return;
    }

    const nextLabel = normalizeReaderLabel(editingPlaceLabel, 96);

    if (!nextLabel) {
      return;
    }

    resetPlaceEditing();
    persistMarkedPlaces(
      sanitizeSavedPlaces(
        savedPlaces.map((place) => (place.id === placeId ? { ...place, label: nextLabel } : place)),
      ),
    );
  }

  useEffect(() => {
    let cancelled = false;

    getCurrentUser()
      .then((user) => {
        if (!cancelled) {
          setSessionUser(user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSessionUser(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (editingPlaceId && !savedPlaces.some((place) => place.id === editingPlaceId)) {
      resetPlaceEditing();
    }
  }, [editingPlaceId, savedPlaces]);

  useEffect(() => {
    if (!hasHtmlContent) {
      return;
    }

    const sectionElements = Array.from(
      document.querySelectorAll<HTMLElement>('.reader-rich-content .fb2-section[id]'),
    );

    if (sectionElements.length === 0) {
      return;
    }

    const chapterTitleById = new Map(descriptor.chapters.map((chapter) => [chapter.id, chapter.title]));

    const updateActiveSection = (element: HTMLElement) => {
      setActiveHtmlSection({
        id: element.id,
        title: chapterTitleById.get(element.id) ?? element.dataset.title ?? null,
      });
    };

    updateActiveSection(sectionElements[0]);

    if (typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top);

        const closestEntry = visibleEntries[0];

        if (closestEntry?.target instanceof HTMLElement) {
          updateActiveSection(closestEntry.target);
        }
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
  }, [descriptor.chapters, descriptor.content?.html, hasHtmlContent]);

  useEffect(() => {
    if (!hasHtmlContent || !readerStateHydrated) {
      return;
    }

    const locator = isRecord(persistedReaderState?.current_locator) ? persistedReaderState.current_locator : {};
    const anchorId = typeof locator.anchor_id === 'string' && locator.anchor_id.trim()
      ? locator.anchor_id.trim()
      : null;

    if (!anchorId || window.location.hash) {
      return;
    }

    const target = document.getElementById(anchorId);

    if (!target || typeof target.scrollIntoView !== 'function') {
      return;
    }

    target.scrollIntoView({ block: 'start', behavior: 'auto' });
  }, [hasHtmlContent, persistedReaderState, readerStateHydrated]);

  useEffect(() => {
    if (sessionUser === undefined) {
      return;
    }

    let cancelled = false;

    async function hydrateReaderState() {
      let remoteState: ReaderState | null = null;

      if (sessionUser) {
        try {
          remoteState = await getReaderState(descriptor.content_item_id);
        } catch (error) {
          if (error instanceof AuthRequiredError) {
            redirectToLogin(error.returnTo);
            return;
          }

          if (!(error instanceof ApiError && error.status === 404)) {
            remoteState = null;
          }
        }
      }

      if (cancelled) {
        return;
      }

      const remoteLocator = isRecord(remoteState?.current_locator) ? remoteState.current_locator : {};
      const remoteAnchorId = typeof remoteLocator.anchor_id === 'string' && remoteLocator.anchor_id.trim()
        ? remoteLocator.anchor_id.trim()
        : null;
      const remoteAnchorLabel = typeof remoteLocator.navigation_label === 'string' && remoteLocator.navigation_label.trim()
        ? remoteLocator.navigation_label.trim()
        : null;

      setPersistedReaderState(remoteState);
      setSavedPlaces(parseSavedPlaces(remoteState?.view_preferences ?? {}));

      if (remoteAnchorId) {
        setActiveHtmlSection({
          id: remoteAnchorId,
          title: remoteAnchorLabel,
        });
      }

      setReaderStateHydrated(true);

      if (!hasChunkedContent || hasExplicitChunkOffset) {
        return;
      }

      let savedPosition = remoteState ? normalizeRemoteReaderPosition(remoteState) : null;

      if (savedPosition === null) {
        savedPosition = readStoredReaderPosition(descriptor.content_item_id);
      }

      if (
        savedPosition === null
        || savedPosition.chunkOffset <= 0
        || savedPosition.chunkOffset === descriptor.chunk_offset
      ) {
        return;
      }

      window.location.replace(
        buildReaderHref(basePath, savedPosition.chunkOffset, savedPosition.chunkLimit),
      );
    }

    void hydrateReaderState();

    return () => {
      cancelled = true;
    };
  }, [
    basePath,
    descriptor.chunk_offset,
    descriptor.content_item_id,
    hasChunkedContent,
    hasExplicitChunkOffset,
    sessionUser,
  ]);

  useEffect(() => {
    if (sessionUser === undefined || (sessionUser && !readerStateHydrated)) {
      return;
    }

    if (!hasExplicitChunkOffset && descriptor.chunk_offset === 0 && !descriptor.content && !hasChunkedContent) {
      return;
    }

    try {
      window.localStorage.setItem(
        getReaderStorageKey(descriptor.content_item_id),
        JSON.stringify({
          chunkOffset: descriptor.chunk_offset,
          chunkLimit: descriptor.chunk_limit,
        }),
      );
    } catch {
      // Ignore storage persistence failures in local/dev environments.
    }

    if (sessionUser) {
      void saveReaderState(descriptor.content_item_id, buildReaderStatePayload(savedPlaces))
        .then((nextState) => {
          setPersistedReaderState(nextState);
        })
        .catch((error) => {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
          return;
        }

        // Ignore sync hiccups; local fallback still preserves the reading position.
      });
    }
  }, [
    currentPlace?.anchorId,
    currentPlace?.hint,
    currentPlace?.label,
    descriptor.chunks.length,
    descriptor.chunk_limit,
    descriptor.chunk_offset,
    descriptor.content_item_id,
    descriptor.reader_type,
    descriptor.source_format,
    descriptor.total_chunks,
    hasChunkedContent,
    hasExplicitChunkOffset,
    readerStateHydrated,
    sessionUser,
  ]);

  if (!descriptor.content && !hasChunkedContent) {
    return (
      <section className="panel panel-content stack reader-shell reader-empty-state">
        <span className="kicker">reader</span>
        <h1 className="detail-title">{descriptor.title}</h1>
        <span className={`status-pill${tone === 'warn' ? ' warn' : ''}`}>
          {statusLabelMap[descriptor.reader_status]}
        </span>
        <p className="muted">
          {descriptor.status_message ?? statusDescription}
        </p>
      </section>
    );
  }

  return (
    <section className="panel panel-content stack reader-shell">
      <div className="reader-hero">
        <div className="stack reader-hero-copy">
          <span className="kicker">reader</span>
          <h1 className="detail-title">{descriptor.title}</h1>
          <p className="reader-hero-summary">
            {descriptor.status_message ?? statusDescription}
          </p>
          <div className="meta-list reader-meta-list">
            <span>{readerTypeLabel}</span>
            {sourceFormatLabel ? <span>{sourceFormatLabel}</span> : null}
            {descriptor.content?.language ? <span>{descriptor.content.language}</span> : null}
            {hasHtmlContent ? <span>форматированное чтение</span> : null}
            {hasChunkedContent ? <span>постраничное чтение</span> : null}
            {!hasChunkedContent && descriptor.content ? <span>{descriptor.content.char_count} символов</span> : null}
            {descriptor.personal_copy ? <span>личная копия сохранена</span> : null}
            <span>{sessionUser ? 'позиция синхронизируется с профилем' : 'позиция сохраняется локально'}</span>
          </div>
        </div>
        <div className="reader-status-panel">
          <span className={`status-pill${tone === 'warn' ? ' warn' : ''}`}>
            {statusLabelMap[descriptor.reader_status]}
          </span>
          <div className="reader-stat-grid">
            <article className="reader-stat-card">
              <span className="detail-fact-label">Тип reader</span>
              <strong>{readerTypeLabel}</strong>
            </article>
            <article className="reader-stat-card">
              <span className="detail-fact-label">Текущее окно</span>
              <strong>
                {hasChunkedContent
                  ? `${currentPage} из ${totalPages}`
                  : hasHtmlContent
                    ? 'структурированный текст'
                    : 'полный текст'}
              </strong>
            </article>
            <article className="reader-stat-card">
              <span className="detail-fact-label">Навигация</span>
              <strong>
                {hasChunkedContent
                  ? 'постраничный режим'
                  : hasHtmlContent
                    ? 'по структуре книги'
                    : 'единый текст'}
              </strong>
            </article>
          </div>
          {descriptor.personal_copy ? (
            <div className="stack">
              <span className="muted">
                Личная копия хранится в вашем пространстве чтения и может быть удалена вручную.
              </span>
              <Button
                type="button"
                variant="secondary"
                disabled={isDeletingPersonalCopy}
                onClick={() => {
                  setIsDeletingPersonalCopy(true);
                  void deletePersonalCopy(descriptor.content_item_id)
                    .then(() => {
                      window.location.assign(`/items/${descriptor.content_item_id}`);
                    })
                    .catch((error) => {
                      if (error instanceof AuthRequiredError) {
                        redirectToLogin(error.returnTo);
                        return;
                      }
                      setIsDeletingPersonalCopy(false);
                    });
                }}
              >
                {isDeletingPersonalCopy ? 'Удаляем личную копию…' : 'Удалить личную копию'}
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="reader-content-layout">
        <div className="stack reader-main-column">
          {lastReadLink ? (
            <section className="reader-resume-banner reader-toolbar-panel">
              <div className="stack reader-toolbar-copy compact-gap">
                <span className="kicker">resume</span>
                <h2 className="card-title">Вы остановились здесь</h2>
                <p className="muted">
                  {isAtLastReadPlace
                    ? 'Сейчас вы на последнем сохранённом месте чтения.'
                    : lastReadLink.hint ?? 'Вернитесь к последнему сохранённому месту одним нажатием.'}
                </p>
              </div>
              {lastReadLink.href && !isAtLastReadPlace ? (
                lastReadLink.href.startsWith('#') ? (
                  <a href={lastReadLink.href} className={buttonVariants({ variant: 'secondary' })}>
                    Перейти к месту
                  </a>
                ) : (
                  <Link href={lastReadLink.href} className={buttonVariants({ variant: 'secondary' })}>
                    Перейти к месту
                  </Link>
                )
              ) : (
                <span className="reader-resume-label">{lastReadLink.label}</span>
              )}
            </section>
          ) : null}

          {hasChunkedContent ? (
            <div className="reader-pagination reader-toolbar-panel">
              <span className="muted">
                {descriptor.chunks.length > 0
                  ? `Показана страница ${currentPage} из ${totalPages}`
                  : `На этой странице пока нет подготовленного текста.`}
              </span>
              <div className="reader-pagination-actions">
                {hasPreviousPage ? (
                  <Link
                    href={buildReaderHref(basePath, previousOffset, descriptor.chunk_limit)}
                    className={buttonVariants({ variant: 'secondary' })}
                  >
                    ← Предыдущая страница
                  </Link>
                ) : (
                  <span
                    className={cn(buttonVariants({ variant: 'secondary' }), 'pointer-events-none opacity-50')}
                    aria-disabled="true"
                  >
                    ← Предыдущая страница
                  </span>
                )}

                {hasNextPage ? (
                  <Link
                    href={buildReaderHref(basePath, nextOffset, descriptor.chunk_limit)}
                    className={buttonVariants({ variant: 'secondary' })}
                  >
                    Следующая страница →
                  </Link>
                ) : (
                  <span
                    className={cn(buttonVariants({ variant: 'secondary' }), 'pointer-events-none opacity-50')}
                    aria-disabled="true"
                  >
                    Следующая страница →
                  </span>
                )}
              </div>
            </div>
          ) : null}

          <article
            ref={readerBodyRef}
            className="reader-body reader-reading-surface reader-scroll-frame"
          >
            {hasChunkedContent ? (
              descriptor.chunks.length > 0 ? (
                descriptor.chunks.map((chunk) => (
                  <section key={`${descriptor.content_item_id}-${chunk.chunk_index}`} className="reader-chunk stack">
                    {chunk.section_label ? (
                      <div className="reader-chunk-header">
                        <span className="kicker">{chunk.section_label}</span>
                      </div>
                    ) : null}
                    <div className="stack reader-chunk-copy">{renderChunkParagraphs(chunk)}</div>
                  </section>
                ))
              ) : (
                <p className="muted">На этой странице больше нет подготовленного текста.</p>
              )
            ) : hasHtmlContent ? (
              <div
                className="reader-rich-content"
                dangerouslySetInnerHTML={{ __html: descriptor.content?.html ?? '' }}
              />
            ) : paragraphs.length > 0 ? (
              paragraphs.map((paragraph, index) => <p key={`${descriptor.content_text_id}-${index}`}>{paragraph}</p>)
            ) : (
              <p>{descriptor.content?.text ?? ''}</p>
            )}
          </article>
        </div>

        <aside className="reader-sidebar stack reader-scroll-frame">
          <section className="panel panel-content stack reader-sidebar-card">
            <span className="kicker">personal reading area</span>
            <h2 className="card-title">О режиме чтения</h2>
            <p className="muted">
              Reader сохраняет личную копию текста вне основной БД, запоминает позицию чтения и старается вернуть вас к ней при следующем открытии материала.
            </p>
          </section>

          {documentNavigationItems.length > 0 ? (
            <section className="panel panel-content stack reader-sidebar-card">
              <span className="kicker">document structure</span>
              <h2 className="card-title">Структура документа</h2>
              <div className="reader-sidebar-list scrollable">
                {documentNavigationItems.map((item) => {
                  const navigationIndent = item.depth > 1 ? { paddingInlineStart: `${14 + (item.depth - 1) * 18}px` } : undefined;

                  return item.href.startsWith('#') ? (
                    <a key={item.id} href={item.href} className="reader-sidebar-link" style={navigationIndent}>
                      <strong>{item.label}</strong>
                      <span className="muted">{item.hint}</span>
                    </a>
                  ) : (
                    <Link key={item.id} href={item.href} className="reader-sidebar-link" style={navigationIndent}>
                      <strong>{item.label}</strong>
                      <span className="muted">{item.hint}</span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ) : null}

          {lastReadLink ? (
            <section className="panel panel-content stack reader-sidebar-card">
              <span className="kicker">last place</span>
              <h2 className="card-title">Последнее место чтения</h2>
              {lastReadLink.href ? (
                lastReadLink.href.startsWith('#') ? (
                  <a href={lastReadLink.href} className="reader-sidebar-link current">
                    <strong>{lastReadLink.label}</strong>
                    <span className="muted">{lastReadLink.hint ?? 'Вернуться к последнему сохранённому месту.'}</span>
                  </a>
                ) : (
                  <Link href={lastReadLink.href} className="reader-sidebar-link current">
                    <strong>{lastReadLink.label}</strong>
                    <span className="muted">{lastReadLink.hint ?? 'Вернуться к последнему сохранённому месту.'}</span>
                  </Link>
                )
              ) : (
                <div className="reader-sidebar-link static current">
                  <strong>{lastReadLink.label}</strong>
                  <span className="muted">{lastReadLink.hint ?? 'Последнее сохранённое место пока совпадает с текущим.'}</span>
                </div>
              )}
            </section>
          ) : null}

          <section className="panel panel-content stack reader-sidebar-card">
            <span className="kicker">saved places</span>
            <h2 className="card-title">Отмеченные места</h2>
            <p className="muted">
              Здесь собираются все ваши пометки по книге — можно быстро вернуться к важным местам и опорным разделам.
            </p>
            {sessionUser ? (
              <div className="stack compact-gap">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isSavingPlace || currentPlace === null || (sessionUser && !readerStateHydrated)}
                  onMouseDownCapture={() => {
                    captureSelectionLabel();
                  }}
                  onPointerDownCapture={() => {
                    captureSelectionLabel();
                  }}
                  onClick={() => {
                    if (!sessionUser || currentPlace === null) {
                      return;
                    }

                    const placeToSave = buildSavedPlaceFromSelection(
                      currentPlace,
                      pendingSelectionLabelRef.current ?? readSelectionLabelFromElement(readerBodyRef.current),
                    );
                    pendingSelectionLabelRef.current = null;

                    persistMarkedPlaces(
                      sanitizeSavedPlaces([
                        ...savedPlaces,
                        { ...placeToSave, createdAt: new Date().toISOString() },
                      ]),
                    );
                  }}
                >
                  {isSavingPlace ? 'Сохраняем отметку…' : 'Отметить текущее место'}
                </Button>
              </div>
            ) : null}
            {markedPlaces.length > 0 ? (
              <div className="reader-sidebar-list scrollable">
                {markedPlaces.map((place) => {
                  const isEditingPlace = editingPlaceId === place.id;
                  const normalizedEditingLabel = normalizeReaderLabel(editingPlaceLabel, 96);
                  const actionButtons = sessionUser ? (
                    <div className="reader-saved-place-actions">
                      <Button
                        type="button"
                        variant="secondary"
                        className="reader-inline-action"
                        disabled={isSavingPlace}
                        aria-label={`Переименовать отметку «${place.label}»`}
                        onClick={() => {
                          setEditingPlaceId(place.id);
                          setEditingPlaceLabel(place.label);
                        }}
                      >
                        Переименовать
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="reader-inline-action"
                        disabled={isSavingPlace}
                        aria-label={`Удалить отметку «${place.label}»`}
                        onClick={() => {
                          if (!sessionUser) {
                            return;
                          }

                          if (editingPlaceId === place.id) {
                            resetPlaceEditing();
                          }

                          persistMarkedPlaces(savedPlaces.filter((candidate) => candidate.id !== place.id));
                        }}
                      >
                        Удалить
                      </Button>
                    </div>
                  ) : null;

                  if (isEditingPlace && sessionUser) {
                    return (
                      <div key={place.viewId} className="reader-saved-place-row editing">
                        <form
                          className="reader-inline-form"
                          onSubmit={(event) => {
                            event.preventDefault();
                            commitPlaceRename(place.id);
                          }}
                        >
                          <Input
                            value={editingPlaceLabel}
                            autoFocus
                            className="reader-inline-input"
                            aria-label={`Название отметки «${place.label}»`}
                            onChange={(event) => setEditingPlaceLabel(event.target.value)}
                          />
                          <span className="muted">{place.hint ?? 'Сохранённое место чтения'}</span>
                          <div className="reader-saved-place-actions">
                            <Button
                              type="submit"
                              variant="secondary"
                              className="reader-inline-action"
                              disabled={isSavingPlace || !normalizedEditingLabel}
                            >
                              Сохранить
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              className="reader-inline-action"
                              disabled={isSavingPlace}
                              onClick={resetPlaceEditing}
                            >
                              Отмена
                            </Button>
                          </div>
                        </form>
                      </div>
                    );
                  }

                  if (!place.href) {
                    return (
                      <div key={place.viewId} className="reader-saved-place-row">
                        <div className="reader-sidebar-link static">
                          <strong>{place.label}</strong>
                          <span className="muted">{place.hint ?? 'Сохранённое место чтения'}</span>
                        </div>
                        {actionButtons}
                      </div>
                    );
                  }

                  return place.href.startsWith('#') ? (
                    <div key={place.viewId} className="reader-saved-place-row">
                      <a href={place.href} className="reader-sidebar-link">
                        <strong>{place.label}</strong>
                        <span className="muted">{place.hint ?? 'Открыть отмеченное место'}</span>
                      </a>
                      {actionButtons}
                    </div>
                  ) : (
                    <div key={place.viewId} className="reader-saved-place-row">
                      <Link href={place.href} className="reader-sidebar-link">
                        <strong>{place.label}</strong>
                        <span className="muted">{place.hint ?? 'Открыть отмеченное место'}</span>
                      </Link>
                      {actionButtons}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="reader-sidebar-link static">
                <strong>Пока без отметок</strong>
                <span className="muted">Добавьте первое место, чтобы навигация по книге стала персональной.</span>
              </div>
            )}
          </section>
        </aside>
      </div>
    </section>
  );
}