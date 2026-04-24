'use client';

import type { ReaderDescriptor } from '@/lib/types/reader';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

import {
  ReaderChapterNavigation,
  ReaderLyceumCard,
  ReaderPageControls,
  ReaderPersonalCopyCard,
  ReaderReadingSurface,
  ReaderResumeBanner,
  ReaderSearchControls,
  ReaderSavedPlacesCard,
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
};

export function ReaderView({ descriptor, basePath }: Readonly<ReaderViewProps>) {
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
    handleReaderSearchInputChange,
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
  });

  if (isZenMode) {
    return (
      <dialog open className="reader-zen-overlay" aria-modal="true" aria-label="Дзен-режим чтения">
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
              onClick={openZenMode}
            >
              Дзен-режим
            </Button>
          </div>
        </div>

        <div className="reader-content-layout">
          <div className="stack reader-main-column">
            <ReaderResumeBanner isAtSavedPlace={isAtSavedPlace} resumeTarget={resumeTarget} />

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

            <section className="reader-toolbar-panel reader-status-panel">
              <div className="stack compact-gap reader-status-heading">
                <span className="kicker">current context</span>
                <h2 className="card-title">Где вы сейчас</h2>
              </div>
              <ReaderPageControls
                canGoToNextPage={canGoToNextPage}
                canGoToPreviousPage={canGoToPreviousPage}
                currentProgressLabel={normalModeProgressLabel}
                secondaryProgressLabel={normalModeSecondaryProgressLabel}
                onGoToNextPage={goToNextPage}
                onGoToPreviousPage={goToPreviousPage}
              />
              <div className="meta-list reader-meta-list reader-context-meta">
                <span>{currentPlace?.label ?? 'Холодный старт'}</span>
                {currentPlace?.hint ? <span>{currentPlace.hint}</span> : null}
                <span>Последний вход: {formatDateTime(lastOpenedAt)}</span>
              </div>
            </section>

            <ReaderReadingSurface
              currentPlace={currentPlace}
              copyFeedback={selectionFeedback}
              descriptor={descriptor}
              hasRenderableHtml={hasRenderableHtml}
              hasRenderableText={hasRenderableText}
              isSavingPlace={isSavingPlace}
              onGoToNextPage={goToNextPage}
              onGoToPreviousPage={goToPreviousPage}
              plainTextParagraphs={plainTextParagraphs}
              readerBodyRef={readerBodyRef}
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
