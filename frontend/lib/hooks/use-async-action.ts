'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { AuthRequiredError } from '@/lib/api/client';

export type AsyncActionResult<T> =
  | { status: 'success'; result: T }
  | { status: 'error'; error: unknown; message: string }
  | { status: 'auth-required'; error: AuthRequiredError }
  | { status: 'busy' };

type UseAsyncActionOptions = {
  getErrorMessage?: (error: unknown) => string;
  onAuthRequired?: (error: AuthRequiredError) => void;
};

type AsyncActionRunOptions<T> = {
  getErrorMessage?: (error: unknown) => string;
  onSuccess?: (result: T) => void;
  onError?: (error: unknown, message: string) => void;
};

function getDefaultErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return 'Не удалось выполнить действие.';
}

export function useAsyncAction({
  getErrorMessage: defaultGetErrorMessage,
  onAuthRequired,
}: UseAsyncActionOptions = {}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const mountedRef = useRef(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearError = useCallback(() => {
    if (mountedRef.current) {
      setErrorMessage(null);
    }
  }, []);

  const run = useCallback(
    async function runAsyncAction<T>(
      operation: () => Promise<T>,
      options?: AsyncActionRunOptions<T>,
    ): Promise<AsyncActionResult<T>> {
      if (inFlightRef.current) {
        return { status: 'busy' };
      }

      inFlightRef.current = true;
      if (mountedRef.current) {
        setIsSubmitting(true);
        setErrorMessage(null);
      }

      try {
        const result = await operation();
        if (mountedRef.current) {
          setErrorMessage(null);
        }
        options?.onSuccess?.(result);
        return { status: 'success', result };
      } catch (error) {
        if (error instanceof AuthRequiredError) {
          onAuthRequired?.(error);
          return { status: 'auth-required', error };
        }

        const message =
          options?.getErrorMessage?.(error) ??
          defaultGetErrorMessage?.(error) ??
          getDefaultErrorMessage(error);

        if (mountedRef.current) {
          setErrorMessage(message);
        }
        options?.onError?.(error, message);
        return { status: 'error', error, message };
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [defaultGetErrorMessage, onAuthRequired],
  );

  return {
    clearError,
    errorMessage,
    isSubmitting,
    run,
  };
}
