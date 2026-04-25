'use client';

import { useState } from 'react';

import type { ReaderPreferencesV1 } from '@/lib/types/personalization';
import type { ReaderDescriptor } from '@/lib/types/reader';

import {
  buildReaderStandardLayoutProps,
  buildReaderZenLayoutProps,
} from './reader-view-adapters';
import { useReaderViewState } from './reader-view-state';
import { ReaderStandardLayout } from './reader-standard-layout';
import { ReaderZenLayout } from './reader-zen-layout';

type ReaderViewProps = {
  descriptor: ReaderDescriptor;
  basePath: string;
  preferenceSeed?: Partial<ReaderPreferencesV1> | null;
};

export function ReaderView({ descriptor, basePath, preferenceSeed = null }: Readonly<ReaderViewProps>) {
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);
  const [isZenPreferencesOpen, setIsZenPreferencesOpen] = useState(false);
  const state = useReaderViewState({
    descriptor,
    basePath,
    preferenceSeed,
  });
  const standardLayoutProps = buildReaderStandardLayoutProps({
    basePath,
    descriptor,
    isPreferencesOpen,
    onEnterZen: () => {
      setIsZenPreferencesOpen(false);
      state.zen.open();
    },
    onTogglePreferences: () => {
      setIsPreferencesOpen((currentValue) => !currentValue);
    },
    onToggleSearch: () => {
      if (state.search.session.isOpen) {
        state.search.onHide();
        return;
      }

      state.search.onShow();
    },
    state,
  });
  const zenLayoutProps = buildReaderZenLayoutProps({
    basePath,
    descriptor,
    isPreferencesOpen: isZenPreferencesOpen,
    onClosePreferences: () => {
      setIsZenPreferencesOpen(false);
    },
    onTogglePreferences: () => {
      setIsZenPreferencesOpen((currentValue) => !currentValue);
    },
    onExitZen: () => {
      setIsZenPreferencesOpen(false);
      state.zen.close();
    },
    state,
  });

  if (state.zen.isActive) {
    return <ReaderZenLayout {...zenLayoutProps} />;
  }

  return <ReaderStandardLayout {...standardLayoutProps} />;
}
