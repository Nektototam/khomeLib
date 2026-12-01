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
  const requestIdRef = useRef(0);

  useEffect(() => {
    requestIdRef.current += 1;
    setData(initialData);
    setErrorMessage(null);
    setIsRefreshing(false);
  }, [initialData]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    if (mountedRef.current) {
      setIsRefreshing(true);
    }

    try {
      const nextData = await fetcher();
      if (mountedRef.current && requestId === requestIdRef.current) {
        setData(nextData);
        setErrorMessage(null);
      }
    } catch (error) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setErrorMessage(getLiveDataErrorMessage(error));
      }
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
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
