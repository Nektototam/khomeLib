'use client';

import { Button } from '@/components/ui/button';
import { StatusCard } from '@/components/ui/status-card';

type ErrorStateProps = {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function ErrorState({ title, description, actionLabel, onAction }: ErrorStateProps) {
  return (
    <StatusCard kicker="ошибка" title={title} description={description} tone="danger">
      {actionLabel && onAction ? (
        <Button type="button" variant="secondary" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </StatusCard>
  );
}
