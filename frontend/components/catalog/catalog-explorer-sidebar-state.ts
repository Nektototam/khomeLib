'use client';

import { useCallback, useEffect, useMemo, useState, useTransition, type ComponentProps } from 'react';
import { useRouter } from 'next/navigation';

import {
  buildCatalogHref,
  type CatalogSearchParams,
} from '@/lib/formatters/catalog-query';

type UseCatalogExplorerSidebarStateParams = {
  currentParams: CatalogSearchParams;
};

type FormSubmitHandler = NonNullable<ComponentProps<'form'>['onSubmit']>;

const MAIN_SELECTION_DEBOUNCE_MS = 350;

export function useCatalogExplorerSidebarState({
  currentParams,
}: Readonly<UseCatalogExplorerSidebarStateParams>) {
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();
  const [queryFilterValue, setQueryFilterValue] = useState(currentParams.q);
  const [authorFilterValue, setAuthorFilterValue] = useState(currentParams.author);
  const [seriesFilterValue, setSeriesFilterValue] = useState(currentParams.series);

  const normalizedQueryFilterValue = queryFilterValue.trim();
  const normalizedAuthorFilterValue = authorFilterValue.trim();
  const normalizedSeriesFilterValue = seriesFilterValue.trim();

  const reactiveMainSelectionHref = useMemo(
    () =>
      buildCatalogHref(currentParams, {
        q: normalizedQueryFilterValue,
        author: normalizedAuthorFilterValue,
        series: normalizedSeriesFilterValue,
        offset: 0,
        previewMode: 'off',
        selected: null,
      }),
    [
      currentParams,
      normalizedAuthorFilterValue,
      normalizedQueryFilterValue,
      normalizedSeriesFilterValue,
    ],
  );

  const hasPendingMainSelectionChanges =
    normalizedQueryFilterValue !== currentParams.q.trim() ||
    normalizedAuthorFilterValue !== currentParams.author.trim() ||
    normalizedSeriesFilterValue !== currentParams.series.trim();

  let mainSelectionStatusLabel: string | null = null;
  if (hasPendingMainSelectionChanges) {
    mainSelectionStatusLabel = 'Обновляем подборку…';
  } else if (isNavigating) {
    mainSelectionStatusLabel = 'Обновляем список…';
  }

  useEffect(() => {
    setQueryFilterValue(currentParams.q);
  }, [currentParams.q]);

  useEffect(() => {
    setAuthorFilterValue(currentParams.author);
  }, [currentParams.author]);

  useEffect(() => {
    setSeriesFilterValue(currentParams.series);
  }, [currentParams.series]);

  useEffect(() => {
    if (
      normalizedQueryFilterValue === currentParams.q.trim() &&
      normalizedAuthorFilterValue === currentParams.author.trim() &&
      normalizedSeriesFilterValue === currentParams.series.trim()
    ) {
      return undefined;
    }

    const timerId = globalThis.setTimeout(() => {
      startTransition(() => {
        router.replace(reactiveMainSelectionHref);
      });
    }, MAIN_SELECTION_DEBOUNCE_MS);

    return () => {
      globalThis.clearTimeout(timerId);
    };
  }, [
    currentParams.q,
    currentParams.author,
    currentParams.series,
    normalizedQueryFilterValue,
    normalizedAuthorFilterValue,
    normalizedSeriesFilterValue,
    reactiveMainSelectionHref,
    router,
  ]);

  const handleMainSelectionSubmit = useCallback<FormSubmitHandler>(
    (event) => {
      event.preventDefault();
      startTransition(() => {
        router.replace(reactiveMainSelectionHref);
      });
    },
    [reactiveMainSelectionHref, router],
  );

  return {
    queryFilterValue,
    authorFilterValue,
    seriesFilterValue,
    setQueryFilterValue,
    setAuthorFilterValue,
    setSeriesFilterValue,
    handleMainSelectionSubmit,
    mainSelectionStatusLabel,
  };
}
