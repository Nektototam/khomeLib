import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AuthRequiredError } from '@/lib/api/client';
import { useAsyncAction } from '@/lib/hooks/use-async-action';

describe('useAsyncAction', () => {
  it('stores a human-readable error message on failure', async () => {
    const { result } = renderHook(() => useAsyncAction());

    let actionResult: Awaited<ReturnType<typeof result.current.run>> | null = null;
    await act(async () => {
      actionResult = await result.current.run(async () => {
        throw new Error('Что-то пошло не так.');
      });
    });

    expect(actionResult).toEqual({
      status: 'error',
      error: expect.any(Error),
      message: 'Что-то пошло не так.',
    });
    expect(result.current.errorMessage).toBe('Что-то пошло не так.');
    expect(result.current.isSubmitting).toBe(false);
  });

  it('clears the previous error after a successful run', async () => {
    const { result } = renderHook(() => useAsyncAction());

    await act(async () => {
      await result.current.run(async () => {
        throw new Error('Временная ошибка.');
      });
    });

    expect(result.current.errorMessage).toBe('Временная ошибка.');

    let actionResult: Awaited<ReturnType<typeof result.current.run>> | null = null;
    await act(async () => {
      actionResult = await result.current.run(async () => 'ok');
    });

    expect(actionResult).toEqual({ status: 'success', result: 'ok' });
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.isSubmitting).toBe(false);
  });

  it('calls the auth handler without storing an error message', async () => {
    const onAuthRequired = vi.fn();
    const authError = new AuthRequiredError(401, 'Нужен вход.', '/catalog');
    const { result } = renderHook(() => useAsyncAction({ onAuthRequired }));

    let actionResult: Awaited<ReturnType<typeof result.current.run>> | null = null;
    await act(async () => {
      actionResult = await result.current.run(async () => {
        throw authError;
      });
    });

    expect(actionResult).toEqual({ status: 'auth-required', error: authError });
    expect(onAuthRequired).toHaveBeenCalledWith(authError);
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.isSubmitting).toBe(false);
  });

  it('reports busy state while another request is in flight', async () => {
    let resolveAction: ((value: string) => void) | null = null;
    const pendingPromise = new Promise<string>((resolve) => {
      resolveAction = resolve;
    });
    const { result } = renderHook(() => useAsyncAction());

    let firstRun: Promise<Awaited<ReturnType<typeof result.current.run>>> | null = null;
    await act(async () => {
      firstRun = result.current.run(async () => pendingPromise);
    });

    expect(result.current.isSubmitting).toBe(true);

    let secondRun: Awaited<ReturnType<typeof result.current.run>> | null = null;
    await act(async () => {
      secondRun = await result.current.run(async () => 'later');
    });

    expect(secondRun).toEqual({ status: 'busy' });

    await act(async () => {
      resolveAction?.('done');
      await firstRun;
    });

    expect(result.current.isSubmitting).toBe(false);
  });
});
