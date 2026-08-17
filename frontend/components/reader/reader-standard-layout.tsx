'use client';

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
} from './reader-panels';
import type { ReaderStandardLayoutProps } from './reader-view-adapters';

export function ReaderStandardLayout({
  chapterNavigationProps,
  descriptor,
  headerMetaBadges,
  inlineStatusLabel,
  inlinePageControlsProps,
  lyceumCardProps,
  onEnterZen,
  personalCopyCardProps,
  preferencesControlsProps,
  readerDataAttributes,
  readingSurfaceProps,
  resumeBannerProps,
  savedPlacesCardProps,
  searchControlsProps,
  showPreferencesPanel,
  showSearchPanel,
  utilityToolbarProps,
}: Readonly<ReaderStandardLayoutProps>) {
  return (
    <Card asChild className="stack reader-shell p-6">
      <section {...readerDataAttributes}>
        <div className="section-heading reader-header">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">читалка</span>
            <h1 className="detail-title">{descriptor.title}</h1>
            <p className="muted">
              {descriptor.status_message ?? 'Материал открыт целиком для чтения.'}
            </p>
            <p className="muted reader-header-status">{inlineStatusLabel}</p>
          </div>
          <div className="section-heading-meta reader-header-meta">
            {headerMetaBadges.map((badge) => (
              <span key={badge}>{badge}</span>
            ))}
          </div>
        </div>

        <div className="reader-content-layout">
          <div className="stack reader-main-column">
            <ReaderResumeBanner {...resumeBannerProps} />

            <div className="reader-focus-chrome">
              <section
                className="reader-toolbar-panel reader-inline-status-panel"
                aria-label="Текущий контекст чтения"
              >
                <ReaderPageControls {...inlinePageControlsProps} />
                <div className="reader-focus-chrome-tools">
                  <ReaderUtilityToolbar {...utilityToolbarProps} />
                  <Button type="button" variant="secondary" size="sm" onClick={onEnterZen}>
                    Дзен-режим
                  </Button>
                </div>
              </section>

              {showSearchPanel ? <ReaderSearchControls {...searchControlsProps} /> : null}

              {showPreferencesPanel ? (
                <ReaderPreferencesControls {...preferencesControlsProps} />
              ) : null}
            </div>

            <ReaderReadingSurface {...readingSurfaceProps} />
          </div>

          <aside className="stack reader-sidebar">
            <ReaderChapterNavigation {...chapterNavigationProps} />
            <ReaderSavedPlacesCard {...savedPlacesCardProps} />
            <ReaderLyceumCard {...lyceumCardProps} />
            <ReaderPersonalCopyCard {...personalCopyCardProps} />
          </aside>
        </div>
      </section>
    </Card>
  );
}
