'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

type AutoRefreshControlProps = {
  label: string;
  intervalSeconds?: number;
  defaultEnabled?: boolean;
  initialRefreshDelaySeconds?: number;
  isEnabled?: boolean;
  onEnabledChange?: (nextValue: boolean) => void;
  onRefresh?: () => void | Promise<void>;
  isRefreshing?: boolean;
};

export function AutoRefreshControl({
  label,
  intervalSeconds = 10,
  defaultEnabled = false,
  initialRefreshDelaySeconds = 1,
  isEnabled,
  onEnabledChange,
  onRefresh,
  isRefreshing = false,
}: AutoRefreshControlProps) {
  const router = useRouter();
  const [internalEnabled, setInternalEnabled] = useState(defaultEnabled);
  const enabled = isEnabled ?? internalEnabled;

  const setEnabled = useCallback(
    (nextValue: boolean) => {
      if (onEnabledChange) {
        onEnabledChange(nextValue);
        return;
      }

      setInternalEnabled(nextValue);
    },
    [onEnabledChange],
  );

  const refresh = useCallback(() => {
    if (onRefresh) {
      return onRefresh();
    }

    router.refresh();
    return undefined;
  }, [onRefresh, router]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    const runVisibleRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void refresh();
    };

    const initialTimerId =
      initialRefreshDelaySeconds > 0
        ? window.setTimeout(() => {
            runVisibleRefresh();
          }, initialRefreshDelaySeconds * 1000)
        : null;

    const timerId = window.setInterval(() => {
      runVisibleRefresh();
    }, intervalSeconds * 1000);

    return () => {
      if (initialTimerId !== null) {
        window.clearTimeout(initialTimerId);
      }
      window.clearInterval(timerId);
    };
  }, [enabled, initialRefreshDelaySeconds, intervalSeconds, refresh]);

  return (
    <Card asChild className="admin-live-control p-6">
      <section>
        <div className="admin-live-copy">
          <span className="kicker">live</span>
          <strong>{label}</strong>
          <span className="muted">
            {enabled
              ? isRefreshing
                ? 'Идёт фоновое обновление данных без перезагрузки страницы.'
                : `Автообновление включено: первый refresh почти сразу, затем обновление каждые ${intervalSeconds} секунд.`
              : 'Автообновление выключено. Можно обновить экран вручную или включить live-режим.'}
          </span>
        </div>
        <div className="admin-actions-group">
          <Button type="button" variant="secondary" onClick={() => void refresh()}>
            Обновить сейчас
          </Button>
          <Button type="button" variant="secondary" onClick={() => setEnabled(!enabled)}>
            {enabled ? 'Пауза' : 'Включить live'}
          </Button>
        </div>
      </section>
    </Card>
  );
}
