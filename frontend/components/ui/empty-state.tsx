import type { ReactNode } from 'react';

type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
};

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <section className="panel panel-content stack">
      <span className="kicker">empty</span>
      <h2>{title}</h2>
      <p className="muted">{description}</p>
      {action}
    </section>
  );
}
