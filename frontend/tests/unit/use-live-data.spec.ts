import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/client';
import { useLiveData } from '@/lib/hooks/use-live-data';

describe('useLiveData', () => {
  it('stores a human-readable error message when refresh fails', async () => {
    const initialData = { total: 1 };
    const fetcher = vi.fn().mockRejectedValue(new ApiError(0, 'API временно недоступен.'));

    const { result } = renderHook(() =>
      useLiveData({
        initialData,
        fetcher,
      }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual({ total: 1 });
    expect(result.current.errorMessage).toBe('API временно недоступен.');
    expect(result.current.isRefreshing).toBe(false);
  });

  it('clears the previous error after a successful refresh', async () => {
    const initialData = { total: 1 };
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(0, 'API временно недоступен.'))
      .mockResolvedValueOnce({ total: 2 });

    const { result } = renderHook(() =>
      useLiveData({
        initialData,
        fetcher,
      }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.errorMessage).toBe('API временно недоступен.');

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.data).toEqual({ total: 2 });
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.isRefreshing).toBe(false);
  });
});
