'use client';

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import type {
  FoliateLocation,
  FoliateSearchSubitem,
  FoliateTocItem,
  FoliateViewElement,
} from '@/vendor/foliate-js/view.js';
import type { ReaderPreferencesV1 } from '@/lib/types/personalization';

import {
  applyFoliateRendererAttributes,
  buildFoliateStyles,
  getExpectedFileExtension,
  getThemePalette,
  normalizeFoliateFilename,
  type ReaderFlowMode,
} from './foliate-config';

export type FoliateSelectionEvent = {
  text: string;
  label: string;
  cfi: string;
  placeLabel: string | null;
};

export type FoliateSearchGroup = {
  label: string;
  subitems: FoliateSearchSubitem[];
};

export type FoliateHighlightItem = {
  id: string;
  cfi: string;
  color?: string;
  note?: string;
};

export type FoliateRelocatePayload = {
  cfi: string | null;
  fraction: number;
  progressPercent: number;
  tocLabel: string | null;
  tocHref: string | null;
  pageLabel: string | null;
  locationCurrent: number | null;
  locationTotal: number | null;
};

export type FoliateReaderHandle = {
  prev: () => Promise<void>;
  next: () => Promise<void>;
  goTo: (target: string | number | { fraction: number }) => Promise<void>;
  goToFraction: (fraction: number) => Promise<void>;
  deselect: () => void;
  search: (
    query: string,
    onProgress: (groups: FoliateSearchGroup[], progress: number) => void,
  ) => Promise<FoliateSearchGroup[]>;
  clearSearch: () => void;
  getCurrentPageExcerpt: () => string | null;
};

type FoliateReaderCanvasProps = Readonly<{
  sourceFileId: string;
  sourceFormat: string | null;
  preferences: ReaderPreferencesV1;
  flowMode: ReaderFlowMode;
  isZenMode: boolean;
  initialTarget: string | { fraction: number } | null;
  highlights: FoliateHighlightItem[];
  onReady: (toc: FoliateTocItem[], sectionFractions: number[]) => void;
  onRelocate: (payload: FoliateRelocatePayload) => void;
  onSelectionChange: (selection: FoliateSelectionEvent | null) => void;
  onHighlightClick?: (highlightId: string) => void;
  onFootnoteOpen?: (text: string) => void;
  onCenterTap?: () => void;
  onOpenSearchShortcut?: () => void;
  onEscapeShortcut?: () => void;
  onError: (message: string) => void;
}>;

function buildQuotePreview(raw: string, maxLength = 140): string {
  const normalized = raw.replaceAll(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function resolveFilenameFromResponse(response: Response, fallbackExt: string): string {
  const disposition = response.headers.get('content-disposition') ?? '';
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (utf8Match?.[1]) {
    try {
      return normalizeFoliateFilename(decodeURIComponent(utf8Match[1]), fallbackExt);
    } catch {
      // Fall through to ascii filename.
    }
  }

  const asciiMatch = /filename="?([^";]+)"?/i.exec(disposition);
  if (asciiMatch?.[1]) {
    return normalizeFoliateFilename(asciiMatch[1], fallbackExt);
  }

  return normalizeFoliateFilename('', fallbackExt);
}

export const FoliateReaderCanvas = forwardRef<FoliateReaderHandle, FoliateReaderCanvasProps>(
  function FoliateReaderCanvas(
    {
      sourceFileId,
      sourceFormat,
      preferences,
      flowMode,
      isZenMode,
      initialTarget,
      highlights,
      onReady,
      onRelocate,
      onSelectionChange,
      onHighlightClick,
      onFootnoteOpen,
      onCenterTap,
      onOpenSearchShortcut,
      onEscapeShortcut,
      onError,
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<FoliateViewElement | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    // Keep latest callbacks/props in refs so iframe listeners never go stale.
    const flowModeRef = useRef(flowMode);
    const preferencesRef = useRef(preferences);
    const isZenModeRef = useRef(isZenMode);
    const highlightsRef = useRef(highlights);
    const activeAnnotationCfisRef = useRef<Set<string>>(new Set());
    const callbacksRef = useRef({
      onReady,
      onRelocate,
      onSelectionChange,
      onHighlightClick,
      onFootnoteOpen,
      onCenterTap,
      onOpenSearchShortcut,
      onEscapeShortcut,
      onError,
    });

    flowModeRef.current = flowMode;
    preferencesRef.current = preferences;
    isZenModeRef.current = isZenMode;
    highlightsRef.current = highlights;
    callbacksRef.current = {
      onReady,
      onRelocate,
      onSelectionChange,
      onHighlightClick,
      onFootnoteOpen,
      onCenterTap,
      onOpenSearchShortcut,
      onEscapeShortcut,
      onError,
    };

    const initialTargetRef = useRef(initialTarget);
    initialTargetRef.current = initialTarget;

    useImperativeHandle(
      ref,
      () => ({
        prev: async () => {
          await viewRef.current?.goLeft();
        },
        next: async () => {
          await viewRef.current?.goRight();
        },
        goTo: async (target) => {
          if (!viewRef.current) {
            return;
          }
          await viewRef.current.goTo(target);
        },
        goToFraction: async (fraction) => {
          if (!viewRef.current) {
            return;
          }
          await viewRef.current.goToFraction(fraction);
        },
        deselect: () => {
          viewRef.current?.deselect();
        },
        search: async (query, onProgress) => {
          const view = viewRef.current;
          if (!view || !query.trim()) {
            view?.clearSearch();
            return [];
          }

          const groups: FoliateSearchGroup[] = [];
          for await (const result of view.search({ query: query.trim() })) {
            if (result === 'done') {
              break;
            }
            if ('progress' in result) {
              onProgress([...groups], result.progress);
            } else if ('subitems' in result) {
              groups.push({
                label: result.label || 'Раздел',
                subitems: result.subitems,
              });
              onProgress([...groups], 0.5);
            } else if ('cfi' in result) {
              groups.push({
                label: 'Совпадение',
                subitems: [{ cfi: result.cfi, excerpt: result.excerpt }],
              });
              onProgress([...groups], 0.5);
            }
          }
          onProgress(groups, 1);
          return groups;
        },
        clearSearch: () => {
          viewRef.current?.clearSearch();
        },
        getCurrentPageExcerpt: () => {
          const view = viewRef.current;
          if (!view) {
            return null;
          }
          const rangeText = view.lastLocation?.range?.toString?.() ?? '';
          const normalizedRange = rangeText.replaceAll(/\s+/g, ' ').trim();
          if (normalizedRange.length >= 12) {
            return normalizedRange.slice(0, 200);
          }
          const bodyText =
            view.renderer?.getContents?.()[0]?.doc?.body?.textContent ?? '';
          const normalizedBody = bodyText.replaceAll(/\s+/g, ' ').trim();
          return normalizedBody.length >= 12 ? normalizedBody.slice(0, 200) : null;
        },
      }),
      [],
    );

    // Mount and open book in foliate-view
    useEffect(() => {
      const host = hostRef.current;
      if (!host) {
        return;
      }

      const abortController = new AbortController();
      const activeAnnotationCfis = activeAnnotationCfisRef.current;
      let cancelled = false;
      let mountedView: FoliateViewElement | null = null;
      let footnoteHost: HTMLDivElement | null = null;
      let activeFootnoteView: FoliateViewElement | null = null;
      const cleanupDocListeners: Array<() => void> = [];

      const closeActiveFootnoteView = () => {
        if (!activeFootnoteView) {
          return;
        }
        try {
          activeFootnoteView.close();
        } catch {
          // Ignore footnote view close errors.
        }
        activeFootnoteView.remove();
        activeFootnoteView = null;
      };

      async function initBook() {
        setIsLoading(true);
        try {
          const [viewMod, overlayerMod, footnotesMod] = await Promise.all([
            import('@/vendor/foliate-js/view.js'),
            import('@/vendor/foliate-js/overlayer.js'),
            import('@/vendor/foliate-js/footnotes.js'),
          ]);
          if (cancelled || !host) {
            return;
          }

          const { Overlayer } = overlayerMod;
          const { FootnoteHandler } = footnotesMod;
          void viewMod; // Ensures customElements.define('foliate-view', View) ran

          const response = await fetch(`/api/internal/reader-file/${encodeURIComponent(sourceFileId)}`, {
            signal: abortController.signal,
            credentials: 'same-origin',
          });
          if (!response.ok) {
            throw new Error(`Не удалось загрузить файл книги (HTTP ${response.status}).`);
          }

          const blob = await response.blob();
          if (cancelled || !host) {
            return;
          }

          const ext = getExpectedFileExtension(sourceFormat);
          const filename = resolveFilenameFromResponse(response, ext);
          const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });

          const view = document.createElement('foliate-view') as FoliateViewElement;
          view.style.display = 'block';
          view.style.width = '100%';
          view.style.height = '100%';
          host.replaceChildren(view);
          mountedView = view;
          viewRef.current = view;

          footnoteHost = document.createElement('div');
          footnoteHost.setAttribute('aria-hidden', 'true');
          footnoteHost.style.cssText =
            'position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;';
          document.body.appendChild(footnoteHost);

          const footnoteHandler = new FootnoteHandler();
          footnoteHandler.detectFootnotes = true;
          footnoteHandler.addEventListener('before-render', (event) => {
            const detail = (event as CustomEvent<{ view: FoliateViewElement }>).detail;
            closeActiveFootnoteView();
            activeFootnoteView = detail.view;
            footnoteHost?.appendChild(detail.view);
          });
          footnoteHandler.addEventListener('render', (event) => {
            const detail = (
              event as CustomEvent<{ view: FoliateViewElement; target?: Element | null }>
            ).detail;
            const footnoteDoc = detail.view.renderer?.getContents?.()[0]?.doc;
            const text =
              footnoteDoc?.body?.innerText?.trim() ||
              footnoteDoc?.body?.textContent?.trim() ||
              detail.target?.textContent?.trim() ||
              '';
            if (text) {
              callbacksRef.current.onFootnoteOpen?.(text);
            }
            try {
              detail.view.close();
            } catch {
              // Ignore footnote view close errors.
            }
            detail.view.remove();
            if (activeFootnoteView === detail.view) {
              activeFootnoteView = null;
            }
          });

          view.addEventListener('link', (event) => {
            const customEvent = event as CustomEvent<{ a: HTMLAnchorElement; href: string }>;
            if (!footnoteHandler.detectFootnotes) {
              return;
            }
            const handledPromise = footnoteHandler.handle(view.book, customEvent);
            if (handledPromise) {
              handledPromise.catch(() => {
                void view.goTo(customEvent.detail.href);
              });
            }
          });

          view.addEventListener('relocate', (event) => {
            const detail = (event as CustomEvent<FoliateLocation>).detail;
            const fraction = Number.isFinite(detail.fraction)
              ? Math.min(1, Math.max(0, detail.fraction))
              : 0;
            callbacksRef.current.onRelocate({
              cfi: detail.cfi ?? null,
              fraction,
              progressPercent: Math.round(fraction * 100),
              tocLabel: detail.tocItem?.label?.trim() || null,
              tocHref: detail.tocItem?.href ?? null,
              pageLabel: detail.pageItem?.label ?? null,
              locationCurrent: detail.location?.current ?? null,
              locationTotal: detail.location?.total ?? null,
            });
          });

          view.addEventListener('draw-annotation', (event) => {
            const { draw, annotation } = (
              event as CustomEvent<{
                draw: (fn: typeof Overlayer.highlight, opts?: { color?: string }) => void;
                annotation: { color?: string };
              }>
            ).detail;
            draw(Overlayer.highlight, { color: annotation.color ?? 'rgba(246, 201, 78, 0.42)' });
          });

          view.addEventListener('show-annotation', (event) => {
            const { value } = (event as CustomEvent<{ value: string }>).detail;
            const match = highlightsRef.current.find((item) => item.cfi === value);
            if (match) {
              callbacksRef.current.onHighlightClick?.(match.id);
            }
          });

          view.addEventListener('create-overlay', () => {
            for (const item of highlightsRef.current) {
              activeAnnotationCfisRef.current.add(item.cfi);
              void view.addAnnotation({
                value: item.cfi,
                color: item.color ?? 'rgba(246, 201, 78, 0.42)',
                id: item.id,
              });
            }
          });

          view.addEventListener('load', (event) => {
            const { doc, index } = (event as CustomEvent<{ doc: Document; index: number }>).detail;

            let selectionTimer: ReturnType<typeof setTimeout> | null = null;
            const emitSelection = () => {
              const sel = doc.defaultView?.getSelection();
              if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
                callbacksRef.current.onSelectionChange(null);
                return;
              }
              const rawText = sel.toString().replaceAll(/\s+/g, ' ').trim();
              if (rawText.length < 2) {
                callbacksRef.current.onSelectionChange(null);
                return;
              }
              try {
                const range = sel.getRangeAt(0);
                const cfi = view.getCFI(index, range);
                callbacksRef.current.onSelectionChange({
                  text: rawText,
                  label: buildQuotePreview(rawText),
                  cfi,
                  placeLabel: view.lastLocation?.tocItem?.label?.trim() || null,
                });
              } catch {
                // Range could not be serialized to CFI.
              }
            };

            const scheduleSelectionEmit = () => {
              if (selectionTimer) {
                clearTimeout(selectionTimer);
              }
              selectionTimer = setTimeout(emitSelection, 160);
            };

            const handleKeydown = (e: KeyboardEvent) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
                e.preventDefault();
                callbacksRef.current.onOpenSearchShortcut?.();
                return;
              }
              if (e.key === 'Escape') {
                callbacksRef.current.onEscapeShortcut?.();
                return;
              }
              if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
                e.preventDefault();
                void view.goLeft();
              } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
                e.preventDefault();
                void view.goRight();
              }
            };

            // Tablet-friendly touch swipe & edge tap navigation (selection-safe!)
            let touchStartX = 0;
            let touchStartY = 0;
            let touchStartTime = 0;

            const handleTouchStart = (e: TouchEvent) => {
              if (e.touches.length !== 1) {
                return;
              }
              const touch = e.touches[0];
              touchStartX = touch.clientX;
              touchStartY = touch.clientY;
              touchStartTime = Date.now();
            };

            const handleTouchEnd = (e: TouchEvent) => {
              if (e.changedTouches.length !== 1) {
                return;
              }
              const sel = doc.defaultView?.getSelection();
              if (sel && !sel.isCollapsed) {
                scheduleSelectionEmit();
                return;
              }

              const touch = e.changedTouches[0];
              const dx = touch.clientX - touchStartX;
              const dy = touch.clientY - touchStartY;
              const dt = Date.now() - touchStartTime;

              // Ignore taps on interactive elements (links, buttons)
              const target = e.target instanceof Element ? e.target : null;
              if (target?.closest('a[href], button, input, textarea, select')) {
                return;
              }

              // Horizontal swipe in paginated mode
              if (
                flowModeRef.current === 'paginated' &&
                Math.abs(dx) > 48 &&
                Math.abs(dx) > Math.abs(dy) * 1.4 &&
                dt < 700
              ) {
                if (dx < 0) {
                  void view.goRight();
                } else {
                  void view.goLeft();
                }
                return;
              }

              // Short tap -> edge zones for page turn, center for UI toggle
              if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && dt < 350) {
                const viewportWidth = doc.defaultView?.innerWidth || host.clientWidth || 1;
                const relX = touch.clientX / viewportWidth;
                if (flowModeRef.current === 'paginated' && relX <= 0.22) {
                  void view.goLeft();
                } else if (flowModeRef.current === 'paginated' && relX >= 0.78) {
                  void view.goRight();
                } else if (relX > 0.25 && relX < 0.75) {
                  callbacksRef.current.onCenterTap?.();
                }
              }
            };

            doc.addEventListener('keydown', handleKeydown);
            doc.addEventListener('mouseup', scheduleSelectionEmit);
            doc.addEventListener('selectionchange', scheduleSelectionEmit);
            doc.addEventListener('touchstart', handleTouchStart, { passive: true });
            doc.addEventListener('touchend', handleTouchEnd, { passive: true });

            cleanupDocListeners.push(() => {
              if (selectionTimer) {
                clearTimeout(selectionTimer);
              }
              doc.removeEventListener('keydown', handleKeydown);
              doc.removeEventListener('mouseup', scheduleSelectionEmit);
              doc.removeEventListener('selectionchange', scheduleSelectionEmit);
              doc.removeEventListener('touchstart', handleTouchStart);
              doc.removeEventListener('touchend', handleTouchEnd);
            });
          });

          await view.open(file);
          if (cancelled) {
            view.close();
            return;
          }

          view.book.transformTarget?.addEventListener('data', (event) => {
            const detail = (event as CustomEvent<{ data: Promise<string>; name: string }>).detail;
            detail.data = Promise.resolve(detail.data).catch(() => '');
          });

          applyFoliateRendererAttributes(
            view.renderer,
            preferencesRef.current,
            flowModeRef.current,
            isZenModeRef.current,
          );
          view.renderer.setStyles?.(buildFoliateStyles(preferencesRef.current));

          await view.init({
            lastLocation: initialTargetRef.current ?? undefined,
            showTextStart: !initialTargetRef.current,
          });

          if (cancelled) {
            view.close();
            return;
          }

          const toc = Array.isArray(view.book.toc) ? view.book.toc : [];
          const sectionFractions =
            typeof (view as unknown as { getSectionFractions?: () => number[] })
              .getSectionFractions === 'function'
              ? (view as unknown as { getSectionFractions: () => number[] }).getSectionFractions()
              : [];

          callbacksRef.current.onReady(toc, sectionFractions);
          setIsLoading(false);
        } catch (error) {
          if (cancelled || abortController.signal.aborted) {
            return;
          }
          setIsLoading(false);
          callbacksRef.current.onError(
            error instanceof Error ? error.message : 'Не удалось открыть книгу в Foliate-движке.',
          );
        }
      }

      void initBook();

      return () => {
        cancelled = true;
        abortController.abort();
        for (const cleanup of cleanupDocListeners) {
          cleanup();
        }
        closeActiveFootnoteView();
        footnoteHost?.remove();
        footnoteHost = null;
        if (mountedView) {
          try {
            mountedView.close();
          } catch {
            // Ignore cleanup errors on unmount.
          }
        }
        viewRef.current = null;
        activeAnnotationCfis.clear();
      };
    }, [sourceFileId, sourceFormat]);

    // Update styles and layout attributes live without reopening the book
    useEffect(() => {
      const view = viewRef.current;
      if (!view?.renderer) {
        return;
      }

      applyFoliateRendererAttributes(view.renderer, preferences, flowMode, isZenMode);
      view.renderer.setStyles?.(buildFoliateStyles(preferences));
    }, [preferences, flowMode, isZenMode]);

    // Sync highlights/notes onto Overlayer
    useEffect(() => {
      const view = viewRef.current;
      if (!view?.renderer) {
        return;
      }

      const nextCfis = new Set(highlights.map((item) => item.cfi));
      for (const oldCfi of activeAnnotationCfisRef.current) {
        if (!nextCfis.has(oldCfi)) {
          void view.deleteAnnotation({ value: oldCfi });
          activeAnnotationCfisRef.current.delete(oldCfi);
        }
      }
      for (const item of highlights) {
        if (!activeAnnotationCfisRef.current.has(item.cfi)) {
          activeAnnotationCfisRef.current.add(item.cfi);
          void view.addAnnotation({
            value: item.cfi,
            color: item.color ?? 'rgba(246, 201, 78, 0.42)',
            id: item.id,
          });
        }
      }
    }, [highlights]);

    const palette = getThemePalette(preferences.theme);

    return (
      <div
        className="relative h-full w-full overflow-hidden"
        style={{ background: palette.background, color: palette.foreground }}
      >
        <div ref={hostRef} className="h-full w-full" />
        {isLoading ? (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            style={{ background: palette.background }}
          >
            <span className="text-sm" style={{ color: palette.muted }}>
              Открываем книгу…
            </span>
          </div>
        ) : null}
      </div>
    );
  },
);
