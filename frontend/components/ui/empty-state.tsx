import type { ReactNode } from 'react';

import { StatusCard } from '@/components/ui/status-card';

type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
  kicker?: string;
};

export function EmptyState({ title, description, action, kicker = 'пусто' }: EmptyStateProps) {
  return (
    <StatusCard kicker={kicker} title={title} description={description}>
      {action}
    </StatusCard>
  );
}
