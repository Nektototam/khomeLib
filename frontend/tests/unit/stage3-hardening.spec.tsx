import React from 'react';
import { act, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChatMarkdown } from '@/components/app/chat-markdown';
import { useLiveData } from '@/lib/hooks/use-live-data';

describe('Stage 3 frontend hardening', () => {
  it('blocks external images and hardens markdown links in ChatMarkdown', () => {
    render(
      React.createElement(
        ChatMarkdown,
        null,
        'Смотри ![tracker](https://evil.example/pixel.png) и [источник](https://example.org/book) и [плохая](javascript:alert(1)).',
      ),
    );

    expect(document.querySelector('img')).toBeNull();
    const link = screen.getByRole('link', { name: 'источник' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByRole('link', { name: 'плохая' })).toBeNull();
  });

  it('ignores stale out-of-order responses in useLiveData', async () => {
    let resolveFirst!: (value: { label: string }) => void;
    let resolveSecond!: (value: { label: string }) => void;
    let call = 0;

    const fetcher = () => {
      call += 1;
      if (call === 1) {
        return new Promise<{ label: string }>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return new Promise<{ label: string }>((resolve) => {
        resolveSecond = resolve;
      });
    };

    const initialData = { label: 'initial' };
    const { result } = renderHook(() =>
      useLiveData({
        initialData,
        fetcher,
      }),
    );

    let firstPromise!: Promise<void>;
    let secondPromise!: Promise<void>;
    act(() => {
      firstPromise = result.current.refresh();
      secondPromise = result.current.refresh();
    });

    await act(async () => {
      resolveSecond({ label: 'fresh' });
      await secondPromise;
    });
    expect(result.current.data).toEqual({ label: 'fresh' });

    await act(async () => {
      resolveFirst({ label: 'stale' });
      await firstPromise;
    });
    expect(result.current.data).toEqual({ label: 'fresh' });
    expect(result.current.isRefreshing).toBe(false);
  });
});
