import type { ReactNode } from 'react';

type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
};

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <section className="panel panel-content stack state-card">
      <span className="kicker">empty</span>
      <h2 className="state-title">{title}</h2>
      <p className="muted state-description">{description}</p>
      {action}
    </section>
  );
}
