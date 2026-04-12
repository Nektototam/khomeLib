import type { ReactNode } from 'react';

import { Card } from '@/components/ui/card';

type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
};

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <Card asChild className="grid gap-3 p-6 py-[30px]">
      <section>
        <span className="kicker">empty</span>
        <h2 className="text-[clamp(1.5rem,3vw,2rem)] font-semibold leading-tight">{title}</h2>
        <p className="max-w-[60ch] text-muted leading-relaxed">{description}</p>
        {action}
      </section>
    </Card>
  );
}
