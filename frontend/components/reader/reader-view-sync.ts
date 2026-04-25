'use client';

import { useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import type { ReaderPreferencesV1 } from '@/lib/types/personalization';

import {
  areReaderPreferencesEqual,
  createIdleReaderSearchSession,
  type ReaderPositionMetrics,
  type ReaderSearchSession,
} from './reader-state';

type UseReaderViewSyncParams = {
  contentItemId: string;
  effectivePersistedReaderPreferences: ReaderPreferencesV1;
  setLiveReadingPosition: Dispatch<SetStateAction<ReaderPositionMetrics | null>>;
  setReaderPreferences: Dispatch<SetStateAction<ReaderPreferencesV1>>;
  setReaderSearchSession: Dispatch<SetStateAction<ReaderSearchSession>>;
};

export function useReaderViewSync({
  contentItemId,
  effectivePersistedReaderPreferences,
  setLiveReadingPosition,
  setReaderPreferences,
  setReaderSearchSession,
}: Readonly<UseReaderViewSyncParams>) {
  useEffect(() => {
    setReaderPreferences((currentValue) =>
      areReaderPreferencesEqual(currentValue, effectivePersistedReaderPreferences)
        ? currentValue
        : effectivePersistedReaderPreferences,
    );
  }, [effectivePersistedReaderPreferences, setReaderPreferences]);

  useEffect(() => {
    setLiveReadingPosition(null);
    setReaderSearchSession(createIdleReaderSearchSession('', false));
  }, [contentItemId, setLiveReadingPosition, setReaderSearchSession]);
}
