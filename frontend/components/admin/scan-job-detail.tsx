import Link from 'next/link';

import type { ScanJobDto, StorageRootDto } from '@/lib/types/admin';
import { ScanJobStatusBadge } from '@/components/admin/scan-job-status-badge';

type ScanJobDetailProps = {
  job: ScanJobDto;
  storageRoot?: StorageRootDto | null;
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

export function ScanJobDetail({ job, storageRoot }: ScanJobDetailProps) {
  return (
    <div className="stack">
      <div>
        <Link href="/admin/scan-jobs" className="link-button secondary">
          ← К списку jobs
        </Link>
      </div>

      <section className="panel panel-content stack">
        <div className="admin-section-header">
          <div className="stack compact-gap">
            <span className="kicker">scan job</span>
            <h2 className="detail-title">{job.id}</h2>
          </div>
          <ScanJobStatusBadge status={job.status} />
        </div>

        <div className="definition-list two-columns-grid">
          <div className="definition-row">
            <dt>Тип job</dt>
            <dd>{job.job_type}</dd>
          </div>
          <div className="definition-row">
            <dt>Режим</dt>
            <dd>{job.mode}</dd>
          </div>
          <div className="definition-row">
            <dt>Источник</dt>
            <dd>{storageRoot?.name ?? job.storage_root_id ?? 'несколько источников'}</dd>
          </div>
          <div className="definition-row">
            <dt>Запущен</dt>
            <dd>{formatDateTime(job.started_at)}</dd>
          </div>
          <div className="definition-row">
            <dt>Завершён</dt>
            <dd>{formatDateTime(job.finished_at)}</dd>
          </div>
          <div className="definition-row">
            <dt>Storage root id</dt>
            <dd>{job.storage_root_id ?? '—'}</dd>
          </div>
        </div>
      </section>

      <section className="panel panel-content stack">
        <span className="kicker">stats</span>
        <h3 className="card-title">Статистика выполнения</h3>
        {Object.keys(job.stats).length > 0 ? (
          <div className="definition-list two-columns-grid">
            {Object.entries(job.stats).map(([key, value]) => (
              <div key={key} className="definition-row">
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Статистика ещё не накоплена.</p>
        )}
      </section>
    </div>
  );
}
