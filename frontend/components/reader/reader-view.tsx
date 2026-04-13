'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import { deletePersonalCopy, saveReaderState } from '@/lib/api/personalization';
import { getCatalogReturnHrefFromSearchParams } from '@/lib/formatters/catalog-navigation';
import { buildLyceumBookHref, buildLyceumPassageHref } from '@/lib/lyceum';
import type { ReaderCurrentPlace, ReaderDescriptor } from '@/lib/types/reader';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

import {
  ReaderChapterNavigation,
  ReaderLyceumCard,
  ReaderPersonalCopyCard,
  ReaderReadingSurface,
  ReaderResumeBanner,
  ReaderSavedPlacesCard,
  ReaderZenSavedPlacesCard,
  ReaderZenToolbar,
} from './reader-panels';
import {
  buildLocationSignature,
  buildReaderStatePayload,
  buildResumeTarget,
  buildSavedPlaceFromSelection,
  buildSavedPlaceId,
  computeProgressPercent,
  formatDateTime,
  getDefaultCurrentPlace,
  mergeSavedPlaces,
  sanitizeSavedPlaces,
  splitPlainText,
  useHydrateReaderState,
  usePersistReaderProgress,
  useResumeAnchorScroll,
  useTrackHtmlActiveSection,
} from './reader-state';
import {
  clearBrowserSelection,
  clearZenFrontMatterMarks,
  copyTextToClipboard,
  markZenFrontMatter,
  readSelectionSnapshotFromElement,
  syncZenFrontMatterVisibility,
} from './reader-selection';
import type { ReaderSelectionSnapshot, ZenFontScale } from './reader-selection';

type ReaderViewProps = {
  descriptor: ReaderDescriptor;
  basePath: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function serializeSelectionSavedPlaces(savedPlaces: ReturnType<typeof mergeSavedPlaces>) {
  return savedPlaces.map((place) => ({
    id: place.id,
    label: place.label,
    hint: place.hint,
    anchor_id: place.anchorId,
    chunk_offset: place.chunkOffset,
    chunk_limit: place.chunkLimit,
    created_at: place.createdAt,
  }));
}

export function ReaderView({ descriptor, basePath }: Readonly<ReaderViewProps>) {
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
  const hasRenderableHtml =
    descriptor.content?.mime_type === 'text/html' && Boolean(descriptor.content?.html);
  const hasRenderableText =
    descriptor.content?.mime_type === 'text/plain' && plainTextParagraphs.length > 0;
  const defaultCurrentPlace = useMemo(() => getDefaultCurrentPlace(descriptor), [descriptor]);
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
    () =>
      buildLyceumBookHref({
        contentItemId: descriptor.content_item_id,
        title: descriptor.title,
      }),
    [descriptor.content_item_id, descriptor.title],
  );
  const persistedViewPreferences = useMemo(
    () =>
      isRecord(persistedReaderState?.view_preferences) ? persistedReaderState.view_preferences : {},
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
    resumeTarget?.anchorId &&
    currentPlace?.anchorId &&
    resumeTarget.anchorId === currentPlace.anchorId,
  );

  useTrackHtmlActiveSection(descriptor, setActiveSection);
  useResumeAnchorScroll(descriptor.content?.mime_type, readerStateHydrated, resumeTarget?.anchorId);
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
    const readerBodyElement = readerBodyRef.current;

    if (!isZenMode || !hasRenderableHtml) {
      setZenFrontMatterAvailable(false);
      setHideZenFrontMatter(false);
      clearZenFrontMatterMarks(readerBodyElement);
      return;
    }

    const hasFrontMatter = markZenFrontMatter(readerBodyElement);
    syncZenFrontMatterVisibility(readerBodyElement, hasFrontMatter && hideZenFrontMatter);
    setZenFrontMatterAvailable(hasFrontMatter);

    if (!hasFrontMatter) {
      setHideZenFrontMatter(false);
    }

    return () => {
      clearZenFrontMatterMarks(readerBodyElement);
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

  function dismissSelectionPopover(clearSelection = false) {
    pendingSelectionRef.current = null;
    setSelectionPopover(null);
    setSelectionFeedback(null);

    if (clearSelection) {
      clearBrowserSelection();
    }
  }

  function handleDeleteCopy() {
    setDeleteError(null);
    startDeleteTransition(async () => {
      try {
        await deletePersonalCopy(descriptor.content_item_id);
        setCopyRemoved(true);
        router.refresh();
      } catch (error) {
        setDeleteError(error instanceof Error ? error.message : 'Не удалось удалить личную копию.');
      }
    });
  }

  function readPendingSelection(): ReaderSelectionSnapshot | null {
    return (
      pendingSelectionRef.current ??
      selectionPopover ??
      readSelectionSnapshotFromElement(readerBodyRef.current)
    );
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
    router.push(
      buildLyceumPassageHref({
        contentItemId: descriptor.content_item_id,
        title: descriptor.title,
        fragment,
        placeLabel: currentPlace?.label,
        placeHint: currentPlace?.hint,
      }),
    );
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
        const mergedSavedPlaces = mergeSavedPlaces(state.view_preferences, nextSavedPlaces);
        setPersistedReaderState({
          ...state,
          view_preferences: {
            ...state.view_preferences,
            saved_places: serializeSelectionSavedPlaces(mergedSavedPlaces),
          },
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
      <dialog open className="reader-zen-overlay" aria-modal="true" aria-label="Дзен-режим чтения">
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
    <Card asChild className="stack reader-shell p-6">
      <section>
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
            {descriptor.content ? (
              <span>{descriptor.content.char_count.toLocaleString('ru-RU')} знаков</span>
            ) : null}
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
            <ReaderResumeBanner isAtSavedPlace={isAtSavedPlace} resumeTarget={resumeTarget} />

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
    </Card>
  );
}
