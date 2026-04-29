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
  toolbarProps,
}: Readonly<ReaderZenLayoutProps>) {
  return (
    <dialog
      open
      className="reader-zen-overlay"
      aria-modal="true"
      aria-label="Дзен-режим чтения"
      {...readerDataAttributes}
    >
      <div className="reader-zen-topbar">
        <ReaderZenToolbar {...toolbarProps} />
      </div>
      <div
        ref={(element) => {
          readerScrollContainerRef.current = element;
        }}
        className="reader-zen-stage"
        data-reader-scroll-container="true"
      >
        <ReaderSearchControls {...searchControlsProps} />
        {showPreferencesPanel ? <ReaderPreferencesControls {...preferencesControlsProps} /> : null}
        {showSavedPlacesPanel ? <ReaderZenSavedPlacesCard {...savedPlacesCardProps} /> : null}
        <ReaderReadingSurface {...readingSurfaceProps} />
      </div>
    </dialog>
  );
}
