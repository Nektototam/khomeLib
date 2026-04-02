'use client';

import { useEffect, useState } from 'react';

type AutoRefreshControlProps = {
  label: string;
  intervalSeconds?: number;
  defaultEnabled?: boolean;
};

export function AutoRefreshControl({
  label,
  intervalSeconds = 10,
  defaultEnabled = false,
}: AutoRefreshControlProps) {
  const [isEnabled, setIsEnabled] = useState(defaultEnabled);

  useEffect(() => {
    if (!isEnabled) {
      return undefined;
    }

    const timerId = window.setInterval(() => {
      window.location.reload();
    }, intervalSeconds * 1000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [intervalSeconds, isEnabled]);

  return (
    <section className="panel panel-content admin-live-control">
      <div className="admin-live-copy">
        <strong>{label}</strong>
        <span className="muted">
          {isEnabled
            ? `Автообновление включено, refresh каждые ${intervalSeconds}с.`
            : 'Автообновление выключено.'}
        </span>
      </div>
      <div className="admin-actions-group">
        <button type="button" className="button secondary" onClick={() => window.location.reload()}>
          Обновить сейчас
        </button>
        <button type="button" className="button secondary" onClick={() => setIsEnabled((value) => !value)}>
          {isEnabled ? 'Пауза' : 'Включить live'}
        </button>
      </div>
    </section>
  );
}