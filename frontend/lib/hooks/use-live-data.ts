'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

function getLiveDataErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return 'Не удалось обновить данные в фоне.';
}

type UseLiveDataOptions<T> = {
  initialData: T;
  fetcher: () => Promise<T>;
};

export function useLiveData<T>({ initialData, fetcher }: UseLiveDataOptions<T>) {
  const [data, setData] = useState(initialData);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const refreshInFlightRef = useRef(false);

  useEffect(() => {
    setData(initialData);
    setErrorMessage(null);
  }, [initialData]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (refreshInFlightRef.current) {
      return;
    }

    refreshInFlightRef.current = true;
    if (mountedRef.current) {
      setIsRefreshing(true);
    }

    try {
      const nextData = await fetcher();
      if (mountedRef.current) {
        setData(nextData);
        setErrorMessage(null);
      }
    } catch (error) {
      if (mountedRef.current) {
        setErrorMessage(getLiveDataErrorMessage(error));
      }
    } finally {
      refreshInFlightRef.current = false;
      if (mountedRef.current) {
        setIsRefreshing(false);
      }
    }
  }, [fetcher]);

  return {
    data,
    errorMessage,
    isRefreshing,
    refresh,
    setData,
  };
}
