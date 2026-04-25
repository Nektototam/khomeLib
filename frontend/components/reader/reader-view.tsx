'use client';

import { useState } from 'react';

import type { ReaderPreferencesV1 } from '@/lib/types/personalization';
import type { ReaderDescriptor } from '@/lib/types/reader';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

import {
  ReaderChapterNavigation,
  ReaderLyceumCard,
  ReaderPageControls,
  ReaderPersonalCopyCard,
  ReaderPreferencesControls,
  ReaderReadingSurface,
  ReaderResumeBanner,
  ReaderSearchControls,
  ReaderSavedPlacesCard,
  ReaderUtilityToolbar,
  ReaderZenSavedPlacesCard,
  ReaderZenToolbar,
} from './reader-panels';
import {
  formatDateTime,
} from './reader-state';
import { useReaderViewState } from './reader-view-state';

type ReaderViewProps = {
  descriptor: ReaderDescriptor;
  basePath: string;
  preferenceSeed?: Partial<ReaderPreferencesV1> | null;
};

export function ReaderView({ descriptor, basePath, preferenceSeed = null }: Readonly<ReaderViewProps>) {
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);
  const {
    closeZenMode,
    currentPlace,
    currentProgressLabel,
    normalModeProgressLabel,
    normalModeSecondaryProgressLabel,
    currentSavedPlaceId,
    canGoToNextPage,
    canGoToPreviousPage,
    deleteError,
    handleCloseSelectionPopover,
    handleCopySelection,
    handleDeleteCopy,
    handleExplainSelectionInLyceum,
    handleClearReaderSearch,
    handleGoToNextReaderSearchMatch,
    handleGoToPreviousReaderSearchMatch,
    handleHideReaderSearch,
    handleReaderContentWidthChange,
    handleReaderFontFamilyChange,
    handleReaderSearchInputChange,
    handleReaderLineHeightChange,
    handleReaderThemeChange,
    handleSaveCurrentPlace,
    handleSaveMarkedPlace,
    handleSelectReaderSearchResult,
    handleShowReaderSearch,
    handleSubmitReaderSearch,
    goToNextPage,
    goToPreviousPage,
    hasRenderableHtml,
    hasRenderableText,
    hideZenFrontMatter,
    isAtSavedPlace,
    isDeleting,
    isSavingPlace,
    isZenMode,
    isZenSavedPlacesOpen,
    lastOpenedAt,
    lyceumBookHref,
    lyceumMessage,
    openZenMode,
    personalCopy,
    plainTextParagraphs,
    readerBodyRef,
    readerPreferences,
    readerSearchPresentation,
    readerSearchSession,
    readerStateHydrated,
    resumeTarget,
    savedPlaces,
    selectionFeedback,
    selectionPopover,
    setActiveSection,
    setZenFontScale,
    toggleZenFrontMatter,
    toggleZenSavedPlaces,
    zenFontScale,
    zenFrontMatterAvailable,
    captureSelectionSnapshot,
  } = useReaderViewState({
    descriptor,
    basePath,
    preferenceSeed,
  });

  if (isZenMode) {
    return (
      <dialog
        open
        className="reader-zen-overlay"
        aria-modal="true"
        aria-label="Дзен-режим чтения"
        data-reader-theme={readerPreferences.theme}
        data-reader-font-family={readerPreferences.font_family}
        data-reader-text-scale={readerPreferences.text_scale}
        data-reader-line-height={readerPreferences.line_height}
        data-reader-content-width={readerPreferences.content_width}
      >
        <div className="reader-zen-topbar">
          <ReaderZenToolbar
            fontScale={zenFontScale}
            hasFrontMatterToggle={zenFrontMatterAvailable}
            hideFrontMatter={hideZenFrontMatter}
            isSavedPlacesOpen={isZenSavedPlacesOpen}
            onExit={closeZenMode}
            onFontScaleChange={setZenFontScale}
            readingProgressLabel={currentProgressLabel}
            onToggleSavedPlaces={toggleZenSavedPlaces}
            onToggleFrontMatter={toggleZenFrontMatter}
          />
        </div>
        <div className="reader-zen-stage">
          <ReaderSearchControls
            isOpen={readerSearchSession.isOpen}
            presentation={readerSearchPresentation}
            query={readerSearchSession.query}
            results={readerSearchSession.results}
            submittedQuery={readerSearchSession.submittedQuery}
            zenMode
            onClear={handleClearReaderSearch}
            onGoToNextMatch={handleGoToNextReaderSearchMatch}
            onGoToPreviousMatch={handleGoToPreviousReaderSearchMatch}
            onHide={handleHideReaderSearch}
            onQueryChange={handleReaderSearchInputChange}
            onSelectResult={handleSelectReaderSearchResult}
            onShow={handleShowReaderSearch}
            onSubmit={handleSubmitReaderSearch}
          />
          <ReaderPreferencesControls
            className="reader-preferences-panel-zen"
            title="Настройки чтения"
            description="Zen-режим использует тот же comfort profile, что и обычная читалка — изменения применяются сразу и сохраняются без расхождения между режимами."
            preferences={readerPreferences}
            onContentWidthChange={handleReaderContentWidthChange}
            onFontFamilyChange={handleReaderFontFamilyChange}
            onLineHeightChange={handleReaderLineHeightChange}
            onTextScaleChange={setZenFontScale}
            onThemeChange={handleReaderThemeChange}
          />
          {isZenSavedPlacesOpen ? (
            <ReaderZenSavedPlacesCard
              basePath={basePath}
              currentPlace={currentPlace}
              currentSavedPlaceId={currentSavedPlaceId}
              isSavingPlace={isSavingPlace}
              onCaptureSelection={captureSelectionSnapshot}
              onSaveMarkedPlace={handleSaveCurrentPlace}
              readerStateHydrated={readerStateHydrated}
              savedPlaces={savedPlaces}
            />
          ) : null}
          <ReaderReadingSurface
            currentPlace={currentPlace}
            currentProgressLabel={currentProgressLabel}
            copyFeedback={selectionFeedback}
            descriptor={descriptor}
            hasRenderableHtml={hasRenderableHtml}
            hasRenderableText={hasRenderableText}
            hideZenFrontMatter={hideZenFrontMatter}
            isSavingPlace={isSavingPlace}
            onGoToNextPage={goToNextPage}
            onGoToPreviousPage={goToPreviousPage}
            plainTextParagraphs={plainTextParagraphs}
            readerBodyRef={readerBodyRef}
            readerPreferences={readerPreferences}
            readerStateHydrated={readerStateHydrated}
            selectionPopover={selectionPopover}
            zenFontScale={zenFontScale}
            zenMode
            onCaptureSelection={captureSelectionSnapshot}
            onCloseSelectionPopover={handleCloseSelectionPopover}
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
      <section
        data-reader-theme={readerPreferences.theme}
        data-reader-font-family={readerPreferences.font_family}
        data-reader-text-scale={readerPreferences.text_scale}
        data-reader-line-height={readerPreferences.line_height}
        data-reader-content-width={readerPreferences.content_width}
      >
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
              onClick={openZenMode}
            >
              Дзен-режим
            </Button>
          </div>
        </div>

        <div className="reader-content-layout">
          <div className="stack reader-main-column">
            <ReaderResumeBanner isAtSavedPlace={isAtSavedPlace} resumeTarget={resumeTarget} />

            <section className="reader-toolbar-panel reader-inline-status-panel" aria-label="Текущий контекст чтения">
              <ReaderPageControls
                canGoToNextPage={canGoToNextPage}
                canGoToPreviousPage={canGoToPreviousPage}
                currentProgressLabel={normalModeProgressLabel}
                secondaryProgressLabel={normalModeSecondaryProgressLabel}
                showProgress={false}
                onGoToNextPage={goToNextPage}
                onGoToPreviousPage={goToPreviousPage}
              />
              <div className="meta-list reader-meta-list reader-inline-status-meta">
                <span>Последний вход: {formatDateTime(lastOpenedAt)}</span>
              </div>
            </section>

            <ReaderUtilityToolbar
              isPreferencesOpen={isPreferencesOpen}
              isSearchOpen={readerSearchSession.isOpen}
              onTogglePreferences={() => setIsPreferencesOpen((currentValue) => !currentValue)}
              onToggleSearch={() => {
                if (readerSearchSession.isOpen) {
                  handleHideReaderSearch();
                  return;
                }

                handleShowReaderSearch();
              }}
            />

            {readerSearchSession.isOpen ? (
              <ReaderSearchControls
                isOpen={readerSearchSession.isOpen}
                presentation={readerSearchPresentation}
                query={readerSearchSession.query}
                results={readerSearchSession.results}
                submittedQuery={readerSearchSession.submittedQuery}
                onClear={handleClearReaderSearch}
                onGoToNextMatch={handleGoToNextReaderSearchMatch}
                onGoToPreviousMatch={handleGoToPreviousReaderSearchMatch}
                onHide={handleHideReaderSearch}
                onQueryChange={handleReaderSearchInputChange}
                onSelectResult={handleSelectReaderSearchResult}
                onShow={handleShowReaderSearch}
                onSubmit={handleSubmitReaderSearch}
              />
            ) : null}

            {isPreferencesOpen ? (
              <ReaderPreferencesControls
                preferences={readerPreferences}
                onHide={() => setIsPreferencesOpen(false)}
                onContentWidthChange={handleReaderContentWidthChange}
                onFontFamilyChange={handleReaderFontFamilyChange}
                onLineHeightChange={handleReaderLineHeightChange}
                onTextScaleChange={setZenFontScale}
                onThemeChange={handleReaderThemeChange}
              />
            ) : null}

            <ReaderReadingSurface
              currentPlace={currentPlace}
              currentProgressLabel={normalModeProgressLabel}
              secondaryProgressLabel={normalModeSecondaryProgressLabel}
              copyFeedback={selectionFeedback}
              descriptor={descriptor}
              hasRenderableHtml={hasRenderableHtml}
              hasRenderableText={hasRenderableText}
              isSavingPlace={isSavingPlace}
              onGoToNextPage={goToNextPage}
              onGoToPreviousPage={goToPreviousPage}
              plainTextParagraphs={plainTextParagraphs}
              readerBodyRef={readerBodyRef}
              readerPreferences={readerPreferences}
              readerStateHydrated={readerStateHydrated}
              selectionPopover={selectionPopover}
              onCaptureSelection={captureSelectionSnapshot}
              onCloseSelectionPopover={handleCloseSelectionPopover}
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
              onSaveMarkedPlace={handleSaveCurrentPlace}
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
