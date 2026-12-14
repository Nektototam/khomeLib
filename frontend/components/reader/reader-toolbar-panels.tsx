'use client';

import Link from 'next/link';

import { Button } from '@/components/ui/button';
import type { ReaderPreferencesV1 } from '@/lib/types/personalization';

import type {
  ReaderViewNavigationState,
  ReaderViewPreferencesState,
  ReaderViewSearchState,
  ReaderViewZenState,
} from './reader-view-result';

export const READER_PAGE_NAVIGATION_HINT = '← → · PgUp / PgDn';
export const READER_PREVIOUS_PAGE_SHORTCUTS = 'ArrowLeft PageUp';
export const READER_NEXT_PAGE_SHORTCUTS = 'ArrowRight PageDown';

export type ReaderResumeBannerProps = Readonly<{
  isAtSavedPlace: ReaderViewNavigationState['isAtSavedPlace'];
  onNavigateToTarget?: ReaderViewNavigationState['navigateToTarget'];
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

export type ReaderUtilityToolbarProps = Readonly<{
  isPreferencesOpen: boolean;
  isSearchOpen: boolean;
  onTogglePreferences: () => void;
  onToggleSearch: () => void;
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
  onNavigateToTarget,
  resumeTarget,
}: Readonly<ReaderResumeBannerProps>) {
  if (!resumeTarget || isAtSavedPlace) {
    return null;
  }

  const handleResumeClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!onNavigateToTarget) {
      return;
    }

    event.preventDefault();
    onNavigateToTarget({
      anchorId: resumeTarget.anchorId,
      paragraphIndex: resumeTarget.paragraphIndex ?? null,
      charOffset: resumeTarget.charOffset ?? null,
      place: {
        label: resumeTarget.label,
        hint: resumeTarget.hint,
        anchorId: resumeTarget.anchorId,
      },
    });
  };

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
            <a href={resumeTarget.href} onClick={handleResumeClick}>
              Перейти к месту
            </a>
          ) : (
            <Link href={resumeTarget.href} onClick={handleResumeClick}>
              Перейти к месту
            </Link>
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
              <span className="reader-search-result-index">{index + 1}</span>{' '}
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
