import type { ReactNode } from 'react';

import { Card } from '@/components/ui/card';
import { SectionHeader } from '@/components/ui/page-shell';
import { cn } from '@/lib/utils';

type StatusCardProps = {
  kicker: string;
  title: string;
  description: string;
  children?: ReactNode;
  tone?: 'default' | 'danger';
  busy?: boolean;
};

export function StatusCard({
  kicker,
  title,
  description,
  children,
  tone = 'default',
  busy = false,
}: StatusCardProps) {
  return (
    <Card
      asChild
      className={cn('grid gap-3 p-6 py-[30px]', tone === 'danger' && 'border-[rgba(160,61,61,0.16)]')}
    >
      <section aria-busy={busy || undefined}>
        <SectionHeader
          kicker={kicker}
          title={title}
          summary={description}
          titleAs="h2"
          titleClassName="text-[clamp(1.5rem,3vw,2rem)] font-semibold leading-tight"
          summaryClassName="max-w-[60ch] text-muted leading-relaxed"
        />
        {children}
      </section>
    </Card>
  );
}
