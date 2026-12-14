'use client';

import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { sanitizeReaderHtml } from '@/lib/sanitize-reader-html';
import type { ReaderDescriptor } from '@/lib/types/reader';

import type {
  ReaderViewContentState,
  ReaderViewNavigationState,
  ReaderViewPreferencesState,
  ReaderViewSelectionState,
  ReaderViewZenState,
} from './reader-view-result';
import { isReaderCharacterCountHint } from './reader-state';
import {
  READER_NEXT_PAGE_SHORTCUTS,
  READER_PREVIOUS_PAGE_SHORTCUTS,
} from './reader-toolbar-panels';

export type ReaderContentProps = Readonly<{
  descriptor: ReaderDescriptor;
  hasRenderableHtml: ReaderViewContentState['hasRenderableHtml'];
  hasRenderableText: ReaderViewContentState['hasRenderableText'];
  onSelectionGestureStart: () => void;
  plainTextParagraphs: ReaderViewContentState['plainTextParagraphs'];
  readerBodyRef: ReaderViewContentState['readerBodyRef'];
  readerScrollContainerRef: ReaderViewContentState['readerScrollContainerRef'];
  zenMode?: boolean;
}>;

type ReaderSelectionPopoverState = NonNullable<ReaderViewSelectionState['popover']>;

export type ReaderSelectionPopoverProps = Readonly<{
  copyFeedback: ReaderViewSelectionState['feedback'];
  currentPlace: ReaderViewContentState['currentPlace'];
  isSavingPlace: ReaderViewSelectionState['isSavingPlace'];
  readerStateHydrated: ReaderViewContentState['readerStateHydrated'];
  selection: ReaderSelectionPopoverState;
  onCaptureSelection?: ReaderViewSelectionState['captureSelectionSnapshot'];
  onPreserveSelection?: ReaderViewSelectionState['preserveSelectionSnapshot'];
  onClose: ReaderViewSelectionState['onClosePopover'];
  onCopySelection: ReaderViewSelectionState['onCopySelection'];
  onExplainSelection: ReaderViewSelectionState['onExplainSelection'];
  onSaveHighlight: ReaderViewSelectionState['onSaveHighlight'];
  onSaveMarkedPlace: ReaderViewSelectionState['onSaveMarkedPlace'];
  onSaveNote: ReaderViewSelectionState['onSaveNote'];
}>;

export type ReaderReadingSurfaceProps = Readonly<Omit<ReaderContentProps, 'onSelectionGestureStart'> & {
  currentPlace: ReaderViewContentState['currentPlace'];
  currentProgressLabel: ReaderViewNavigationState['currentProgressLabel'];
  secondaryProgressLabel?: string | null;
  copyFeedback: ReaderViewSelectionState['feedback'];
  hideZenFrontMatter?: boolean;
  isSavingPlace: ReaderViewSelectionState['isSavingPlace'];
  onGoToNextPage?: ReaderViewNavigationState['goToNextPage'];
  onGoToPreviousPage?: ReaderViewNavigationState['goToPreviousPage'];
  readerPreferences: ReaderViewPreferencesState['values'];
  readerScrollContainerRef: ReaderViewContentState['readerScrollContainerRef'];
  readerStateHydrated: ReaderViewContentState['readerStateHydrated'];
  selectionPopover: ReaderViewSelectionState['popover'];
  zenFontScale?: ReaderViewZenState['fontScale'];
  zenMode?: boolean;
  onCaptureSelection: ReaderViewSelectionState['captureSelectionSnapshot'];
  onPreserveSelection?: ReaderViewSelectionState['preserveSelectionSnapshot'];
  onCloseSelectionPopover: ReaderViewSelectionState['onClosePopover'];
  onCopySelection: ReaderViewSelectionState['onCopySelection'];
  onExplainSelection: ReaderViewSelectionState['onExplainSelection'];
  onSaveHighlight: ReaderViewSelectionState['onSaveHighlight'];
  onSaveMarkedPlace: ReaderViewSelectionState['onSaveMarkedPlace'];
  onSaveNote: ReaderViewSelectionState['onSaveNote'];
}>;

function ReaderContent({
  descriptor,
  hasRenderableHtml,
  hasRenderableText,
  onSelectionGestureStart,
  plainTextParagraphs,
  readerBodyRef,
  readerScrollContainerRef,
  zenMode = false,
}: Readonly<ReaderContentProps>) {
  const setReaderBodyElement = useCallback(
    (element: HTMLElement | null) => {
      readerBodyRef.current = element;
      if (!zenMode) {
        readerScrollContainerRef.current = element;
      }
    },
    [readerBodyRef, readerScrollContainerRef, zenMode],
  );

  const readerLang = descriptor.content?.language?.trim() || undefined;
  const sanitizedHtml = useMemo(
    () => sanitizeReaderHtml(descriptor.content?.html ?? ''),
    [descriptor.content?.html],
  );

  const handleArticlePointerDownCapture = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'touch') {
        onSelectionGestureStart();
      }
    },
    [onSelectionGestureStart],
  );

  if (hasRenderableHtml) {
    return (
      <article
        ref={setReaderBodyElement}
        lang={readerLang}
        className="reader-document reader-document-html reader-body reader-scroll-frame reader-rich-content"
        data-reader-scroll-container={zenMode ? undefined : 'true'}
        onMouseDownCapture={onSelectionGestureStart}
        onPointerDownCapture={handleArticlePointerDownCapture}
        dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
      />
    );
  }

  if (hasRenderableText) {
    return (
      <article
        ref={setReaderBodyElement}
        lang={readerLang}
        className="reader-document reader-document-plain reader-body reader-scroll-frame stack compact-gap"
        data-reader-scroll-container={zenMode ? undefined : 'true'}
        onMouseDownCapture={onSelectionGestureStart}
        onPointerDownCapture={handleArticlePointerDownCapture}
      >
        {plainTextParagraphs.map((paragraph, index) => (
          <p key={`${paragraph}-${paragraph.length}`} id={`paragraph-${index}`}>
            {paragraph}
          </p>
        ))}
      </article>
    );
  }

  return (
    <Card className="stack compact-gap p-6">
      <h2 className="card-title">Материал пока недоступен</h2>
      <p className="muted">
        {descriptor.status_message ?? 'Открыть этот материал для чтения сейчас нельзя.'}
      </p>
    </Card>
  );
}

function ReaderSelectionPopover({
  copyFeedback,
  currentPlace,
  isSavingPlace,
  readerStateHydrated,
  selection,
  onPreserveSelection,
  onClose,
  onCopySelection,
  onExplainSelection,
  onSaveHighlight,
  onSaveMarkedPlace,
  onSaveNote,
}: Readonly<ReaderSelectionPopoverProps>) {
  const canSaveSelection = Boolean(currentPlace) && readerStateHydrated;
  const popoverRef = useRef<HTMLDialogElement | null>(null);

  const handleActionMouseDownCapture = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      onPreserveSelection?.();
    },
    [onPreserveSelection],
  );

  const handleActionPointerDownCapture = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse') {
        event.preventDefault();
      }
      onPreserveSelection?.();
    },
    [onPreserveSelection],
  );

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
          onMouseDownCapture={handleActionMouseDownCapture}
          onPointerDownCapture={handleActionPointerDownCapture}
          onClick={onSaveMarkedPlace}
        >
          {isSavingPlace ? 'Сохраняем…' : 'Сохранить пометку'}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!canSaveSelection || isSavingPlace}
          onMouseDownCapture={handleActionMouseDownCapture}
          onPointerDownCapture={handleActionPointerDownCapture}
          onClick={onSaveHighlight}
        >
          Выделить
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!canSaveSelection || isSavingPlace}
          onMouseDownCapture={handleActionMouseDownCapture}
          onPointerDownCapture={handleActionPointerDownCapture}
          onClick={onSaveNote}
        >
          Заметка
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onMouseDownCapture={handleActionMouseDownCapture}
          onPointerDownCapture={handleActionPointerDownCapture}
          onClick={onCopySelection}
        >
          Копировать цитату
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onMouseDownCapture={handleActionMouseDownCapture}
          onPointerDownCapture={handleActionPointerDownCapture}
          onClick={onExplainSelection}
        >
          Помощь по фрагменту
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Скрыть
        </Button>
      </div>
    </dialog>
  );
}

export function ReaderReadingSurface({
  currentPlace,
  currentProgressLabel,
  secondaryProgressLabel = null,
  copyFeedback,
  descriptor,
  hasRenderableHtml,
  hasRenderableText,
  hideZenFrontMatter = false,
  isSavingPlace,
  onGoToNextPage,
  onGoToPreviousPage,
  plainTextParagraphs,
  readerBodyRef,
  readerScrollContainerRef,
  readerPreferences,
  readerStateHydrated,
  selectionPopover,
  zenFontScale = 'default',
  zenMode = false,
  onCaptureSelection,
  onPreserveSelection,
  onCloseSelectionPopover,
  onCopySelection,
  onExplainSelection,
  onSaveHighlight,
  onSaveMarkedPlace,
  onSaveNote,
}: Readonly<ReaderReadingSurfaceProps>) {
  return (
    <div
      className={`reader-reading-surface${zenMode ? ' reader-reading-surface-zen' : ''}`}
      data-reader-theme={readerPreferences.theme}
      data-reader-font-family={readerPreferences.font_family}
      data-reader-text-scale={readerPreferences.text_scale}
      data-reader-line-height={readerPreferences.line_height}
      data-reader-content-width={readerPreferences.content_width}
      data-zen-font-scale={zenMode ? zenFontScale : undefined}
      data-zen-frontmatter={zenMode && hideZenFrontMatter ? 'hidden' : 'visible'}
    >
      {zenMode ? (
        <>
          <button
            type="button"
            className="reader-zen-page-zone reader-zen-page-zone-prev"
            aria-label="Предыдущая страница"
            aria-keyshortcuts={READER_PREVIOUS_PAGE_SHORTCUTS}
            title="← / PageUp"
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onPointerDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              onGoToPreviousPage?.();
            }}
          />
          <button
            type="button"
            className="reader-zen-page-zone reader-zen-page-zone-next"
            aria-label="Следующая страница"
            aria-keyshortcuts={READER_NEXT_PAGE_SHORTCUTS}
            title="→ / PageDown"
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onPointerDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              onGoToNextPage?.();
            }}
          />
        </>
      ) : null}
      <ReaderContent
        descriptor={descriptor}
        hasRenderableHtml={hasRenderableHtml}
        hasRenderableText={hasRenderableText}
        onSelectionGestureStart={onCaptureSelection}
        plainTextParagraphs={plainTextParagraphs}
        readerBodyRef={readerBodyRef}
        readerScrollContainerRef={readerScrollContainerRef}
        zenMode={zenMode}
      />
      {zenMode ? null : (
        <div className="reader-reading-footer" aria-label="Текущая позиция чтения">
          <div className="reader-reading-footer-copy">
            <span className="reader-zen-progress reader-page-status-chip">{currentProgressLabel}</span>
            {secondaryProgressLabel ? (
              <span className="reader-reading-footer-secondary">{secondaryProgressLabel}</span>
            ) : null}
            <span className="reader-reading-footer-location">{currentPlace?.label ?? 'Текущее место'}</span>
            {currentPlace?.hint && !isReaderCharacterCountHint(currentPlace.hint) ? (
              <span className="reader-reading-footer-hint">{currentPlace.hint}</span>
            ) : null}
          </div>
        </div>
      )}
      {selectionPopover ? (
        <ReaderSelectionPopover
          copyFeedback={copyFeedback}
          currentPlace={currentPlace}
          isSavingPlace={isSavingPlace}
          readerStateHydrated={readerStateHydrated}
          selection={selectionPopover}
          onPreserveSelection={onPreserveSelection}
          onClose={onCloseSelectionPopover}
          onCopySelection={onCopySelection}
          onExplainSelection={onExplainSelection}
          onSaveHighlight={onSaveHighlight}
          onSaveMarkedPlace={onSaveMarkedPlace}
          onSaveNote={onSaveNote}
        />
      ) : null}
    </div>
  );
}
