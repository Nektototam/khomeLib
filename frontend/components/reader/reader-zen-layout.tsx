'use client';

import {
  ReaderPreferencesControls,
  ReaderReadingSurface,
  ReaderSearchControls,
  ReaderZenSavedPlacesCard,
  ReaderZenToolbar,
} from './reader-panels';
import type { ReaderZenLayoutProps } from './reader-view-adapters';

export function ReaderZenLayout({
  preferencesControlsProps,
  readerDataAttributes,
  readerScrollContainerRef,
  readingSurfaceProps,
  savedPlacesCardProps,
  searchControlsProps,
  showPreferencesPanel,
  showSavedPlacesPanel,
  showSearchPanel,
  toolbarProps,
}: Readonly<ReaderZenLayoutProps>) {
  const hasOpenChrome = showSearchPanel || showPreferencesPanel || showSavedPlacesPanel;

  return (
    <dialog
      open
      className="reader-zen-overlay"
      aria-modal="true"
      aria-label="Дзен-режим чтения"
      data-zen-chrome={hasOpenChrome ? 'open' : 'idle'}
      {...readerDataAttributes}
    >
      <div className="reader-zen-topbar">
        <ReaderZenToolbar {...toolbarProps} />
      </div>
      {hasOpenChrome ? (
        <div className="reader-zen-chrome-panel">
          {showSearchPanel ? <ReaderSearchControls {...searchControlsProps} /> : null}
          {showPreferencesPanel ? <ReaderPreferencesControls {...preferencesControlsProps} /> : null}
          {showSavedPlacesPanel ? <ReaderZenSavedPlacesCard {...savedPlacesCardProps} /> : null}
        </div>
      ) : null}
      <div
        ref={(element) => {
          readerScrollContainerRef.current = element;
        }}
        className="reader-zen-stage"
        data-reader-scroll-container="true"
      >
        <ReaderReadingSurface {...readingSurfaceProps} />
      </div>
    </dialog>
  );
}
