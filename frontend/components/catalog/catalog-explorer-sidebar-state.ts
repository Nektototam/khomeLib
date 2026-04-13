'use client';

import { useCallback, useEffect, useMemo, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

import {
  buildCatalogHref,
  type CatalogSearchParams,
} from '@/lib/formatters/catalog-query';

type UseCatalogExplorerSidebarStateParams = {
  currentParams: CatalogSearchParams;
};

const MAIN_SELECTION_DEBOUNCE_MS = 350;

export function useCatalogExplorerSidebarState({
  currentParams,
}: Readonly<UseCatalogExplorerSidebarStateParams>) {
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();
  const [authorFilterValue, setAuthorFilterValue] = useState(currentParams.author);
  const [seriesFilterValue, setSeriesFilterValue] = useState(currentParams.series);

  const normalizedAuthorFilterValue = authorFilterValue.trim();
  const normalizedSeriesFilterValue = seriesFilterValue.trim();

  const reactiveMainSelectionHref = useMemo(
    () =>
      buildCatalogHref(currentParams, {
        author: normalizedAuthorFilterValue,
        series: normalizedSeriesFilterValue,
        offset: 0,
        previewMode: 'off',
        selected: null,
      }),
    [currentParams, normalizedAuthorFilterValue, normalizedSeriesFilterValue],
  );

  const hasPendingMainSelectionChanges =
    normalizedAuthorFilterValue !== currentParams.author.trim() ||
    normalizedSeriesFilterValue !== currentParams.series.trim();

  const mainSelectionStatusLabel = hasPendingMainSelectionChanges
    ? 'Обновляем подборку…'
    : isNavigating
      ? 'Обновляем список…'
      : null;

  useEffect(() => {
    setAuthorFilterValue(currentParams.author);
  }, [currentParams.author]);

  useEffect(() => {
    setSeriesFilterValue(currentParams.series);
  }, [currentParams.series]);

  useEffect(() => {
    if (
      normalizedAuthorFilterValue === currentParams.author.trim() &&
      normalizedSeriesFilterValue === currentParams.series.trim()
    ) {
      return undefined;
    }

    const timerId = window.setTimeout(() => {
      startTransition(() => {
        router.replace(reactiveMainSelectionHref);
      });
    }, MAIN_SELECTION_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [
    currentParams.author,
    currentParams.series,
    normalizedAuthorFilterValue,
    normalizedSeriesFilterValue,
    reactiveMainSelectionHref,
    router,
  ]);

  const handleMainSelectionSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      startTransition(() => {
        router.replace(reactiveMainSelectionHref);
      });
    },
    [reactiveMainSelectionHref, router],
  );

  return {
    authorFilterValue,
    seriesFilterValue,
    setAuthorFilterValue,
    setSeriesFilterValue,
    handleMainSelectionSubmit,
    mainSelectionStatusLabel,
  };
}
