'use client';

import { useCallback } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

type UseReaderZenActionsParams = {
  didSaveScrollTopRef: { current: boolean };
  dismissSelectionPopover: (clearSelection?: boolean) => void;
  readerBodyRef: RefObject<HTMLElement | null>;
  readerScrollContainerRef: RefObject<HTMLElement | null>;
  savedScrollTopRef: { current: number };
  setHideZenFrontMatter: Dispatch<SetStateAction<boolean>>;
  setIsZenMode: Dispatch<SetStateAction<boolean>>;
  setIsZenSavedPlacesOpen: Dispatch<SetStateAction<boolean>>;
};

export function useReaderZenActions({
  didSaveScrollTopRef,
  dismissSelectionPopover,
  readerBodyRef,
  readerScrollContainerRef,
  savedScrollTopRef,
  setHideZenFrontMatter,
  setIsZenMode,
  setIsZenSavedPlacesOpen,
}: Readonly<UseReaderZenActionsParams>) {
  const openZenMode = useCallback(() => {
    savedScrollTopRef.current =
      readerScrollContainerRef.current?.scrollTop ?? readerBodyRef.current?.scrollTop ?? 0;
    didSaveScrollTopRef.current = true;
    dismissSelectionPopover(true);
    setIsZenSavedPlacesOpen(false);
    setIsZenMode(true);
  }, [
    didSaveScrollTopRef,
    dismissSelectionPopover,
    readerBodyRef,
    readerScrollContainerRef,
    savedScrollTopRef,
    setIsZenMode,
    setIsZenSavedPlacesOpen,
  ]);

  const closeZenMode = useCallback(() => {
    savedScrollTopRef.current =
      readerScrollContainerRef.current?.scrollTop ?? readerBodyRef.current?.scrollTop ?? 0;
    didSaveScrollTopRef.current = true;
    dismissSelectionPopover(true);
    setIsZenSavedPlacesOpen(false);
    setIsZenMode(false);
  }, [
    didSaveScrollTopRef,
    dismissSelectionPopover,
    readerBodyRef,
    readerScrollContainerRef,
    savedScrollTopRef,
    setIsZenMode,
    setIsZenSavedPlacesOpen,
  ]);

  const toggleZenSavedPlaces = useCallback(() => {
    setIsZenSavedPlacesOpen((currentValue) => !currentValue);
  }, [setIsZenSavedPlacesOpen]);

  const toggleZenFrontMatter = useCallback(() => {
    setHideZenFrontMatter((currentValue) => !currentValue);
  }, [setHideZenFrontMatter]);

  return {
    closeZenMode,
    openZenMode,
    toggleZenFrontMatter,
    toggleZenSavedPlaces,
  };
}
