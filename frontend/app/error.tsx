'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Не удалось открыть страницу"
      description={error.message || 'Попробуйте обновить данные ещё раз.'}
      actionLabel="Повторить"
      onAction={reset}
    />
  );
}
