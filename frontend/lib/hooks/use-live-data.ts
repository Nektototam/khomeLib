'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { QueryClient } from '@tanstack/react-query';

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
  const queryId = useId();
  const queryClientRef = useRef<QueryClient | null>(null);
  if (queryClientRef.current === null) {
    queryClientRef.current = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          gcTime: 0,
        },
      },
    });
  }

  const [data, setData] = useState(initialData);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    requestIdRef.current += 1;
    void queryClientRef.current?.cancelQueries({ queryKey: ['live-data', queryId] });
    queryClientRef.current?.setQueryData(['live-data', queryId], initialData);
    setData(initialData);
    setErrorMessage(null);
    setIsRefreshing(false);
  }, [initialData, queryId]);

  useEffect(() => {
    mountedRef.current = true;
    const client = queryClientRef.current;

    return () => {
      mountedRef.current = false;
      void client?.cancelQueries({ queryKey: ['live-data', queryId] });
      client?.clear();
    };
  }, [queryId]);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    const queryKey = ['live-data', queryId, requestId] as const;
    const client = queryClientRef.current;
    if (mountedRef.current) {
      setIsRefreshing(true);
    }

    try {
      const nextData = client
        ? await client.fetchQuery({
            queryKey,
            queryFn: fetcher,
            staleTime: 0,
          })
        : await fetcher();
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
  }, [fetcher, queryId]);

  return {
    data,
    errorMessage,
    isRefreshing,
    refresh,
    setData,
  };
}
