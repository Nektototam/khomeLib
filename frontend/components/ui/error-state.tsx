'use client';

import { Button } from '@/components/ui/button';

type ErrorStateProps = {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function ErrorState({
  title,
  description,
  actionLabel,
  onAction,
}: ErrorStateProps) {
  return (
    <section className="panel panel-content stack state-card state-card-error">
      <span className="kicker">error</span>
      <h2 className="state-title">{title}</h2>
      <p className="muted state-description">{description}</p>
      {actionLabel && onAction ? (
        <Button type="button" variant="secondary" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </section>
  );
}
