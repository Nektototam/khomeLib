'use client';

import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { NoteDto } from '@/lib/types/notes';
import type { ReaderPreferencesV1 } from '@/lib/types/personalization';
import type {
  ReaderDescriptor,
  ReaderSavedPlace,
} from '@/lib/types/reader';

import { buildNoteHref, READER_HIGHLIGHT_SAVED_FEEDBACK, READER_NOTE_SAVED_FEEDBACK } from './reader-notes';

import type {
  ReaderViewContentState,
  ReaderViewNavigationState,
  ReaderViewPersonalCopyState,
  ReaderViewPreferencesState,
  ReaderViewSearchState,
  ReaderViewSelectionState,
  ReaderViewZenState,
} from './reader-view-result';
import { buildSavedPlaceHref, getChapterHint, isReaderCharacterCountHint } from './reader-state';

const READER_PAGE_NAVIGATION_HINT = '← → · PgUp / PgDn';
const READER_PREVIOUS_PAGE_SHORTCUTS = 'ArrowLeft PageUp';
const READER_NEXT_PAGE_SHORTCUTS = 'ArrowRight PageDown';

export type ReaderChapterNavigationProps = Readonly<{
  chapters: ReaderDescriptor['chapters'];
  currentPlace: ReaderViewContentState['currentPlace'];
  descriptor: ReaderDescriptor;
  onSelect: ReaderViewNavigationState['setActiveSection'];
}>;

export type ReaderSavedPlacesCardProps = Readonly<{
  basePath: string;
  currentPlace: ReaderViewContentState['currentPlace'];
  currentSavedPlaceId: ReaderViewSelectionState['currentSavedPlaceId'];
  feedback: ReaderViewSelectionState['feedback'];
  isSavingPlace: ReaderViewSelectionState['isSavingPlace'];
  readerStateHydrated: ReaderViewContentState['readerStateHydrated'];
  savedPlaces: ReaderViewSelectionState['savedPlaces'];
  notes: ReaderViewSelectionState['notes'];
  onCaptureSelection: ReaderViewSelectionState['captureSelectionSnapshot'];
  onClearSavedPlaces: ReaderViewSelectionState['onClearSavedPlaces'];
  onDeleteNote: ReaderViewSelectionState['onDeleteNote'];
  onSaveMarkedPlace: ReaderViewSelectionState['onSaveCurrentPlace'];
}>;

export type ReaderPersonalCopyCardProps = Readonly<{
  deleteError: ReaderViewPersonalCopyState['deleteError'];
  isDeleting: ReaderViewPersonalCopyState['isDeleting'];
  personalCopy: ReaderViewPersonalCopyState['personalCopy'];
  onDeleteCopy: ReaderViewPersonalCopyState['onDeleteCopy'];
}>;

export type ReaderResumeBannerProps = Readonly<{
  isAtSavedPlace: ReaderViewNavigationState['isAtSavedPlace'];
  resumeTarget: ReaderViewNavigationState['resumeTarget'];
}>;

export type ReaderSearchControlsProps = Readonly<{
  isOpen: ReaderViewSearchState['session']['isOpen'];
  presentation: ReaderViewSearchState['presentation'];
  query: ReaderViewSearchState['session']['query'];
  results: ReaderViewSearchState['session']['results'];
  submittedQuery: ReaderViewSearchState['session']['submittedQuery'];
  onClear: ReaderViewSearchState['onClear'];
  onGoToNextMatch: ReaderViewSearchState['onGoToNextMatch'];
  onGoToPreviousMatch: ReaderViewSearchState['onGoToPreviousMatch'];
  onHide: ReaderViewSearchState['onHide'];
  onQueryChange: ReaderViewSearchState['onQueryChange'];
  onSelectResult: ReaderViewSearchState['onSelectResult'];
  onShow: ReaderViewSearchState['onShow'];
  onSubmit: ReaderViewSearchState['onSubmit'];
  zenMode?: boolean;
}>;

export type ReaderPreferencesControlsProps = Readonly<{
  className?: string;
  collapsed?: boolean;
  compactSummary?: string;
  description?: string;
  preferences: ReaderViewPreferencesState['values'];
  title?: string;
  onHide?: () => void;
  onShow?: () => void;
  onContentWidthChange: ReaderViewPreferencesState['onContentWidthChange'];
  onFontFamilyChange: ReaderViewPreferencesState['onFontFamilyChange'];
  onLineHeightChange: ReaderViewPreferencesState['onLineHeightChange'];
  onTextScaleChange: ReaderViewPreferencesState['onTextScaleChange'];
  onThemeChange: ReaderViewPreferencesState['onThemeChange'];
}>;

export type ReaderLyceumCardProps = Readonly<{
  bookHref: ReaderViewSelectionState['lyceumBookHref'];
  helperMessage: ReaderViewSelectionState['lyceumMessage'];
  isSubmitting: ReaderViewSelectionState['isSavingPlace'];
  onExplainSelection: ReaderViewSelectionState['onExplainSelection'];
}>;

export type ReaderUtilityToolbarProps = Readonly<{
  isPreferencesOpen: boolean;
  isSearchOpen: boolean;
  onTogglePreferences: () => void;
  onToggleSearch: () => void;
}>;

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
  onCaptureSelection: ReaderViewSelectionState['captureSelectionSnapshot'];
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
  onCloseSelectionPopover: ReaderViewSelectionState['onClosePopover'];
  onCopySelection: ReaderViewSelectionState['onCopySelection'];
  onExplainSelection: ReaderViewSelectionState['onExplainSelection'];
  onSaveHighlight: ReaderViewSelectionState['onSaveHighlight'];
  onSaveMarkedPlace: ReaderViewSelectionState['onSaveMarkedPlace'];
  onSaveNote: ReaderViewSelectionState['onSaveNote'];
}>;

export type ReaderPageControlsProps = Readonly<{
  canGoToNextPage: ReaderViewNavigationState['canGoToNextPage'];
  canGoToPreviousPage: ReaderViewNavigationState['canGoToPreviousPage'];
  currentProgressLabel: ReaderViewNavigationState['currentProgressLabel'];
  secondaryProgressLabel?: ReaderViewNavigationState['normalModeSecondaryProgressLabel'];
  showProgress?: boolean;
  onGoToNextPage: ReaderViewNavigationState['goToNextPage'];
  onGoToPreviousPage: ReaderViewNavigationState['goToPreviousPage'];
}>;

export type ReaderZenToolbarProps = {
  fontScale: ReaderViewZenState['fontScale'];
  hasFrontMatterToggle: ReaderViewZenState['frontMatterAvailable'];
  hideFrontMatter: ReaderViewZenState['hideFrontMatter'];
  isPreferencesOpen: boolean;
  isSavedPlacesOpen: ReaderViewZenState['isSavedPlacesOpen'];
  isSearchOpen: boolean;
  onExit: ReaderViewZenState['close'];
  onFontScaleChange: ReaderViewPreferencesState['onTextScaleChange'];
  locationLabel: string | null;
  readingProgressLabel: ReaderViewNavigationState['currentProgressLabel'];
  onTogglePreferences: () => void;
  onToggleSavedPlaces: ReaderViewZenState['toggleSavedPlaces'];
  onToggleFrontMatter: ReaderViewZenState['toggleFrontMatter'];
  onToggleSearch: () => void;
};

export function ReaderPageControls({
  canGoToNextPage,
  canGoToPreviousPage,
  currentProgressLabel,
  secondaryProgressLabel,
  showProgress = true,
  onGoToNextPage,
  onGoToPreviousPage,
}: ReaderPageControlsProps) {
  return (
    <div className="reader-pagination" aria-label="Навигация по страницам">
      <div className="reader-pagination-copy">
        {showProgress ? (
          <>
            <span className="reader-zen-progress reader-page-status-chip">{currentProgressLabel}</span>
            {secondaryProgressLabel ? (
              <span className="reader-pagination-secondary">{secondaryProgressLabel}</span>
            ) : null}
          </>
        ) : null}
        <span className="reader-pagination-hint">{READER_PAGE_NAVIGATION_HINT}</span>
      </div>
      <div className="reader-pagination-actions">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-keyshortcuts={READER_PREVIOUS_PAGE_SHORTCUTS}
          disabled={!canGoToPreviousPage}
          onClick={onGoToPreviousPage}
          title="← / PageUp"
        >
          Предыдущая страница
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-keyshortcuts={READER_NEXT_PAGE_SHORTCUTS}
          disabled={!canGoToNextPage}
          onClick={onGoToNextPage}
          title="→ / PageDown"
        >
          Следующая страница
        </Button>
      </div>
    </div>
  );
}

export function ReaderUtilityToolbar({
  isPreferencesOpen,
  isSearchOpen,
  onTogglePreferences,
  onToggleSearch,
}: Readonly<ReaderUtilityToolbarProps>) {
  return (
    <div className="reader-utility-toolbar" role="toolbar" aria-label="Инструменты чтения">
      <span className="reader-utility-toolbar-label">Инструменты</span>
      <div className="reader-utility-actions">
        <Button
          type="button"
          variant={isSearchOpen ? 'secondary' : 'ghost'}
          size="sm"
          aria-pressed={isSearchOpen}
          onClick={onToggleSearch}
        >
          {isSearchOpen ? 'Скрыть поиск' : 'Показать поиск'}
        </Button>
        <Button
          type="button"
          variant={isPreferencesOpen ? 'secondary' : 'ghost'}
          size="sm"
          aria-pressed={isPreferencesOpen}
          onClick={onTogglePreferences}
        >
          {isPreferencesOpen ? 'Скрыть настройки' : 'Показать настройки чтения'}
        </Button>
      </div>
    </div>
  );
}

export function ReaderResumeBanner({
  isAtSavedPlace,
  resumeTarget,
}: Readonly<ReaderResumeBannerProps>) {
  if (!resumeTarget || isAtSavedPlace) {
    return null;
  }

  return (
    <section className="reader-resume-banner reader-toolbar-panel">
      <div className="stack reader-toolbar-copy compact-gap">
        <span className="kicker">продолжить</span>
        <h2 className="card-title">Вы остановились здесь</h2>
        <p className="muted">
          {resumeTarget.hint ?? 'Вернитесь к последнему сохранённому месту одним нажатием.'}
        </p>
      </div>
      {resumeTarget.href ? (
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

export function ReaderSearchControls({
  isOpen,
  presentation,
  query,
  results,
  submittedQuery,
  onClear,
  onGoToNextMatch,
  onGoToPreviousMatch,
  onHide,
  onQueryChange,
  onSelectResult,
  onShow,
  onSubmit,
  zenMode = false,
}: Readonly<ReaderSearchControlsProps>) {
  if (!isOpen) {
    return null;
  }

  return (
    <ReaderSearchControlsExpanded
      presentation={presentation}
      query={query}
      results={results}
      submittedQuery={submittedQuery}
      zenMode={zenMode}
      onClear={onClear}
      onGoToNextMatch={onGoToNextMatch}
      onGoToPreviousMatch={onGoToPreviousMatch}
      onHide={onHide}
      onQueryChange={onQueryChange}
      onSelectResult={onSelectResult}
      onSubmit={onSubmit}
    />
  );
}

function ReaderSearchControlsExpanded({
  presentation,
  query,
  results,
  submittedQuery,
  zenMode,
  onClear,
  onGoToNextMatch,
  onGoToPreviousMatch,
  onHide,
  onQueryChange,
  onSelectResult,
  onSubmit,
}: Readonly<Omit<ReaderSearchControlsProps, 'isOpen' | 'onShow'>>) {
  const hasSearchState = Boolean(query.trim() || submittedQuery);

  return (
    <section className={`reader-toolbar-panel reader-search-panel${zenMode ? ' reader-search-panel-zen' : ''}`}>
      <div className="stack compact-gap reader-search-heading">
        <span className="kicker">поиск</span>
        <h2 className="card-title">Поиск по книге</h2>
        <p className="muted">
          Ищет по текущему открытому тексту и переводит к найденному месту без выхода из reader-а.
        </p>
      </div>

      <form
        className="reader-search-form"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <input
          id="reader-search-input"
          type="text"
          className="reader-inline-input reader-search-input"
          aria-label="Поиск по книге"
          placeholder="Слово или фраза"
          autoFocus
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
          }}
        />
        <div className="reader-search-actions">
          <Button type="submit" variant="secondary" size="sm">
            Искать
          </Button>
          {hasSearchState ? (
            <Button type="button" variant="ghost" size="sm" onClick={onClear}>
              Очистить
            </Button>
          ) : null}
          {zenMode ? null : (
            <Button type="button" variant="ghost" size="sm" onClick={onHide}>
              Скрыть поиск
            </Button>
          )}
        </div>
      </form>

      <ReaderSearchStatus presentation={presentation} />

      {submittedQuery ? (
        <div className="reader-search-navigation">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!presentation.canGoPrevious}
            onClick={onGoToPreviousMatch}
          >
            Предыдущее совпадение
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!presentation.canGoNext}
            onClick={onGoToNextMatch}
          >
            Следующее совпадение
          </Button>
        </div>
      ) : null}

      {presentation.showResultsList ? (
        <div className="reader-search-results" aria-label="Совпадения в книге">
          {results.map((result, index) => (
            <button
              key={result.id}
              type="button"
              className={`reader-search-result${result.isActive ? ' active' : ''}`}
              onClick={() => {
                onSelectResult(result.id);
              }}
            >
              <span className="reader-search-result-index">{index + 1}</span>
              <span className="reader-search-result-copy">
                <span className="reader-search-result-text">
                  {result.excerptBefore}
                  <mark>{result.excerptMatch}</mark>
                  {result.excerptAfter}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function ReaderSearchStatus({
  presentation,
}: Readonly<Pick<ReaderSearchControlsProps, 'presentation'>>) {
  if (!presentation.countLabel && !presentation.statusLabel) {
    return null;
  }

  return (
    <div className="reader-search-status" aria-live="polite">
      {presentation.countLabel ? (
        <span className="reader-zen-progress reader-search-count">{presentation.countLabel}</span>
      ) : null}
      {presentation.statusLabel ? (
        <span className="reader-search-status-label">{presentation.statusLabel}</span>
      ) : null}
    </div>
  );
}

export function ReaderPreferencesControls({
  className,
  collapsed = false,
  compactSummary = 'Открыть тему, типографику и ширину строки для спокойного чтения.',
  description =
    'Меняйте тему и типографику прямо в процессе чтения — без отдельного экрана и без перезапуска книги.',
  preferences,
  title = 'Настройки чтения',
  onHide,
  onShow,
  onContentWidthChange,
  onFontFamilyChange,
  onLineHeightChange,
  onTextScaleChange,
  onThemeChange,
}: Readonly<ReaderPreferencesControlsProps>) {
  const panelClassName = ['reader-toolbar-panel', 'reader-preferences-panel', className]
    .filter(Boolean)
    .join(' ');

  if (collapsed && onShow) {
    return (
      <section className={panelClassName} aria-label={title}>
        <div className="reader-toolbar-collapsed">
          <div className="reader-toolbar-collapsed-copy">
            <span className="reader-toolbar-collapsed-title">{title}</span>
            <span className="reader-toolbar-collapsed-summary">{compactSummary}</span>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={onShow}>
            Показать настройки чтения
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className={panelClassName} aria-label={title}>
      <div className="reader-panel-heading-row">
        <div className="stack compact-gap reader-preferences-heading">
          <span className="kicker">комфорт</span>
          <h2 className="card-title">{title}</h2>
          <p className="muted">{description}</p>
        </div>
        {onHide ? (
          <Button type="button" variant="ghost" size="sm" onClick={onHide}>
            Скрыть настройки
          </Button>
        ) : null}
      </div>

      <div className="reader-preferences-grid">
        <label className="reader-preferences-field">
          <span>Тема чтения</span>
          <select
            className="reader-inline-input"
            aria-label="Тема чтения"
            value={preferences.theme}
            onChange={(event) => {
              onThemeChange(event.target.value as ReaderPreferencesV1['theme']);
            }}
          >
            <option value="light">Светлая</option>
            <option value="sepia">Сепия</option>
            <option value="dark">Тёмная</option>
          </select>
        </label>

        <label className="reader-preferences-field">
          <span>Шрифт</span>
          <select
            className="reader-inline-input"
            aria-label="Шрифт"
            value={preferences.font_family}
            onChange={(event) => {
              onFontFamilyChange(event.target.value as ReaderPreferencesV1['font_family']);
            }}
          >
            <option value="serif">Serif</option>
            <option value="sans">Sans</option>
          </select>
        </label>

        <label className="reader-preferences-field">
          <span>Размер текста</span>
          <select
            className="reader-inline-input"
            aria-label="Размер текста"
            value={preferences.text_scale}
            onChange={(event) => {
              onTextScaleChange(event.target.value as ReaderPreferencesV1['text_scale']);
            }}
          >
            <option value="compact">Компактный</option>
            <option value="default">Стандартный</option>
            <option value="relaxed">Свободный</option>
          </select>
        </label>

        <label className="reader-preferences-field">
          <span>Интерлиньяж</span>
          <select
            className="reader-inline-input"
            aria-label="Интерлиньяж"
            value={preferences.line_height}
            onChange={(event) => {
              onLineHeightChange(event.target.value as ReaderPreferencesV1['line_height']);
            }}
          >
            <option value="compact">Плотный</option>
            <option value="normal">Обычный</option>
            <option value="relaxed">Воздушный</option>
          </select>
        </label>

        <label className="reader-preferences-field">
          <span>Ширина текста</span>
          <select
            className="reader-inline-input"
            aria-label="Ширина текста"
            value={preferences.content_width}
            onChange={(event) => {
              onContentWidthChange(event.target.value as ReaderPreferencesV1['content_width']);
            }}
          >
            <option value="narrow">Узкая</option>
            <option value="standard">Стандартная</option>
            <option value="wide">Широкая</option>
          </select>
        </label>
      </div>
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

  if (hasRenderableHtml) {
    return (
      <article
        ref={setReaderBodyElement}
        lang={readerLang}
        className="reader-document reader-document-html reader-body reader-scroll-frame reader-rich-content"
        data-reader-scroll-container={zenMode ? undefined : 'true'}
        onMouseDownCapture={onSelectionGestureStart}
        onPointerDownCapture={onSelectionGestureStart}
        dangerouslySetInnerHTML={{ __html: descriptor.content?.html ?? '' }}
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
        onPointerDownCapture={onSelectionGestureStart}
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
  onCaptureSelection,
  onClose,
  onCopySelection,
  onExplainSelection,
  onSaveHighlight,
  onSaveMarkedPlace,
  onSaveNote,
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
          disabled={!canSaveSelection || isSavingPlace}
          onMouseDownCapture={(event) => {
            event.preventDefault();
            onCaptureSelection();
          }}
          onPointerDownCapture={(event) => {
            event.preventDefault();
            onCaptureSelection();
          }}
          onClick={onSaveHighlight}
        >
          Выделить
        </Button>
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
          onClick={onSaveNote}
        >
          Заметка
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
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Скрыть
        </Button>
      </div>
    </dialog>
  );
}

export function ReaderZenToolbar({
  fontScale,
  hasFrontMatterToggle,
  hideFrontMatter,
  isPreferencesOpen,
  isSavedPlacesOpen,
  isSearchOpen,
  onExit,
  onFontScaleChange,
  locationLabel,
  readingProgressLabel,
  onTogglePreferences,
  onToggleSavedPlaces,
  onToggleFrontMatter,
  onToggleSearch,
}: Readonly<ReaderZenToolbarProps>) {
  return (
    <div className="reader-zen-toolbar-shell">
      <div className="reader-zen-toolbar-primary">
        <div
          className="reader-zen-progress-group"
          aria-label={
            locationLabel ? `${locationLabel}, ${readingProgressLabel}` : readingProgressLabel
          }
        >
          {locationLabel ? (
            <span className="reader-zen-progress reader-zen-location" title={locationLabel}>
              {locationLabel}
            </span>
          ) : null}
          <span className="reader-zen-progress">{readingProgressLabel}</span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="reader-zen-exit-button"
          onClick={onExit}
        >
          Вернуться к обычному режиму
        </Button>
      </div>
      <div className="reader-zen-toolbar-tools" aria-label="Настройки zen-режима">
        <span className="reader-zen-toolbar-hint">{READER_PAGE_NAVIGATION_HINT}</span>
        <Button
          type="button"
          variant={isSearchOpen ? 'secondary' : 'ghost'}
          size="sm"
          className="reader-zen-control-button"
          aria-pressed={isSearchOpen}
          onClick={onToggleSearch}
        >
          {isSearchOpen ? 'Скрыть поиск' : 'Показать поиск'}
        </Button>
        <Button
          type="button"
          variant={isPreferencesOpen ? 'secondary' : 'ghost'}
          size="sm"
          className="reader-zen-control-button"
          aria-pressed={isPreferencesOpen}
          onClick={onTogglePreferences}
        >
          {isPreferencesOpen ? 'Скрыть настройки чтения' : 'Показать настройки чтения'}
        </Button>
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
        <Button
          type="button"
          variant={isSavedPlacesOpen ? 'secondary' : 'ghost'}
          size="sm"
          className="reader-zen-control-button"
          aria-pressed={isSavedPlacesOpen}
          onClick={onToggleSavedPlaces}
        >
          {isSavedPlacesOpen ? 'Скрыть пометки' : 'Показать пометки'}
        </Button>
      </div>
    </div>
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
          onCaptureSelection={onCaptureSelection}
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

export function ReaderChapterNavigation({
  chapters,
  currentPlace,
  descriptor,
  onSelect,
}: Readonly<ReaderChapterNavigationProps>) {
  if (chapters.length === 0) {
    return null;
  }

  return (
    <Card asChild className="stack reader-sidebar-card p-6">
      <section>
        <span className="kicker">навигация</span>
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
    </Card>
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

function ReaderNotesList({
  basePath,
  notes,
  onDeleteNote,
}: Readonly<{
  basePath: string;
  notes: NoteDto[];
  onDeleteNote: (noteId: string) => void;
}>) {
  if (notes.length === 0) {
    return (
      <div className="reader-sidebar-link static">
        <strong>Пока нет заметок</strong>
        <span className="muted">
          Выделите фрагмент в тексте и нажмите «Выделить» или «Заметка».
        </span>
      </div>
    );
  }

  return (
    <div className="reader-sidebar-list scrollable">
      {notes.map((note) => (
        <div key={note.id} className="reader-sidebar-link reader-note-row">
          <a href={buildNoteHref(basePath, note)}>
            <strong>{note.kind === 'highlight' ? 'Выделение' : 'Заметка'}</strong>
            <span className="muted">{note.body}</span>
          </a>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="sm" aria-label="Действия с заметкой">
                ···
              </Button>
            </PopoverTrigger>
            <PopoverContent>
              <Button type="button" variant="ghost" size="sm" onClick={() => onDeleteNote(note.id)}>
                Удалить
              </Button>
            </PopoverContent>
          </Popover>
        </div>
      ))}
    </div>
  );
}

function ReaderPlacesAndNotes({
  basePath,
  currentPlace,
  currentSavedPlaceId,
  emptyHint,
  feedback,
  isSavingPlace,
  notes,
  readerStateHydrated,
  savedPlaces,
  onCaptureSelection,
  onClearSavedPlaces,
  onDeleteNote,
  onSaveMarkedPlace,
}: ReaderSavedPlacesCardProps & { emptyHint?: string }) {
  const hasSavedPlaces = savedPlaces.length > 0;
  const [tab, setTab] = useState('places');

  useEffect(() => {
    if (feedback === READER_HIGHLIGHT_SAVED_FEEDBACK || feedback === READER_NOTE_SAVED_FEEDBACK) {
      setTab('notes');
    }
  }, [feedback]);

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList aria-label="Пометки и заметки">
        <TabsTrigger value="places">Пометки</TabsTrigger>
        <TabsTrigger value="notes">Заметки</TabsTrigger>
      </TabsList>
      {feedback ? <p className="reader-selection-feedback">{feedback}</p> : null}
      <TabsContent value="places">
        <p className="muted">
          Точки возврата по книге: текущее место или выделенный фрагмент. Это не текстовые
          выделения для AI.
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
          <Button
            type="button"
            variant="ghost"
            disabled={isSavingPlace || !readerStateHydrated || !hasSavedPlaces}
            onClick={onClearSavedPlaces}
          >
            Очистить пометки
          </Button>
        </div>
        <ReaderSavedPlacesList
          basePath={basePath}
          currentSavedPlaceId={currentSavedPlaceId}
          emptyHint={emptyHint}
          savedPlaces={savedPlaces}
        />
      </TabsContent>
      <TabsContent value="notes">
        <p className="muted">Заметки и выделения хранятся в личном списке и доступны AI как контекст.</p>
        <ReaderNotesList basePath={basePath} notes={notes} onDeleteNote={onDeleteNote} />
      </TabsContent>
    </Tabs>
  );
}

export function ReaderSavedPlacesCard(props: Readonly<ReaderSavedPlacesCardProps>) {
  return (
    <Card asChild className="stack reader-sidebar-card p-6">
      <section>
        <span className="kicker">пометки</span>
        <h2 className="card-title">Пометки и заметки</h2>
        <ReaderPlacesAndNotes {...props} />
      </section>
    </Card>
  );
}

export function ReaderZenSavedPlacesCard(props: ReaderSavedPlacesCardProps) {
  return (
    <Card asChild className="stack reader-sidebar-card reader-zen-saved-places p-6">
      <section>
        <span className="kicker">пометки</span>
        <h2 className="card-title">Пометки и заметки</h2>
        <ReaderPlacesAndNotes
          {...props}
          emptyHint="Выделите фрагмент или отметьте текущее место, чтобы видеть эти точки возврата и в zen-режиме."
        />
      </section>
    </Card>
  );
}

export function ReaderPersonalCopyCard({
  deleteError,
  isDeleting,
  personalCopy,
  onDeleteCopy,
}: Readonly<ReaderPersonalCopyCardProps>) {
  if (!personalCopy) {
    return null;
  }

  return (
    <Card className="stack reader-sidebar-card reader-copy-card p-6">
      <span className="kicker">личная копия</span>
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
          <Button type="button" variant="secondary" onClick={onDeleteCopy} disabled={isDeleting}>
            {isDeleting ? 'Удаляем…' : 'Удалить личную копию'}
          </Button>
        ) : null}
      </div>
      {deleteError ? <p className="muted">{deleteError}</p> : null}
    </Card>
  );
}

export function ReaderLyceumCard({
  bookHref,
  helperMessage,
  isSubmitting,
  onExplainSelection,
}: Readonly<ReaderLyceumCardProps>) {
  return (
    <Card asChild className="stack reader-sidebar-card p-6">
      <section>
        <span className="kicker">Ликей</span>
        <h2 className="card-title">Разобрать книгу или фрагмент</h2>
        <p className="muted">
          Книга уходит в book mode, а выделенное место — в passage mode. Так разговор не теряет
          нужный масштаб.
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
    </Card>
  );
}
