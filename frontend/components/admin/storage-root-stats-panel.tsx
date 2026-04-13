import type { StorageRootStatsDto } from '@/lib/types/admin';

import { Card } from '@/components/ui/card';

type StorageRootStatsPanelProps = {
  stats: StorageRootStatsDto;
};

function formatDateTime(value: string | null): string {
  if (!value) {
    return '—';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function StorageRootStatsPanel({ stats }: StorageRootStatsPanelProps) {
  return (
    <Card asChild className="stack p-6">
      <section>
        <div className="stack compact-gap">
          <span className="kicker">storage stats</span>
          <h2 className="card-title">Сводка по источнику</h2>
          <p className="card-summary admin-section-summary">
            Базовые показатели помогают быстро понять объём источника, качество разбора и нужна ли
            операторская проверка.
          </p>
        </div>
        <div className="admin-stat-grid">
          <article className="admin-stat-card">
            <span className="kicker">books</span>
            <span className="admin-stat-value">{stats.books_count}</span>
          </article>
          <article className="admin-stat-card">
            <span className="kicker">documents</span>
            <span className="admin-stat-value">{stats.documents_count}</span>
          </article>
          <article className="admin-stat-card">
            <span className="kicker">files tracked</span>
            <span className="admin-stat-value">{stats.files_count}</span>
          </article>
          <article className="admin-stat-card">
            <span className="kicker">parse errors</span>
            <span className="admin-stat-value">{stats.parse_errors_count}</span>
          </article>
        </div>
        <p className="muted">Последний scan: {formatDateTime(stats.last_scan_at)}</p>
      </section>
    </Card>
  );
}
