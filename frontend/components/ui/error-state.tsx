'use client';

import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

type ErrorStateProps = {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function ErrorState({ title, description, actionLabel, onAction }: ErrorStateProps) {
  return (
    <Card asChild className="grid gap-3 border-[rgba(160,61,61,0.16)] p-6 py-[30px]">
      <section>
        <span className="kicker">error</span>
        <h2 className="text-[clamp(1.5rem,3vw,2rem)] font-semibold leading-tight">{title}</h2>
        <p className="max-w-[60ch] text-muted leading-relaxed">{description}</p>
        {actionLabel && onAction ? (
          <Button type="button" variant="secondary" onClick={onAction}>
            {actionLabel}
          </Button>
        ) : null}
      </section>
    </Card>
  );
}
