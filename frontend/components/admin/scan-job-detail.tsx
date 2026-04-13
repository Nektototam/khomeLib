import Link from 'next/link';

import { ScanJobControls } from '@/components/admin/scan-job-controls';
import { ScanJobProgressPanel } from '@/components/admin/scan-job-progress';
import type { ScanJobDto, StorageRootDto } from '@/lib/types/admin';
import { getScanJobFailureDetails } from '@/lib/formatters/scan-job-progress';
import { ScanJobStatusBadge } from '@/components/admin/scan-job-status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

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
  const failure = getScanJobFailureDetails(job.stats);
  const failureRows = [
    ['Причина', failure.reasonLabel],
    ['Стадия', failure.stage],
    ['Сообщение', failure.message],
    ['Последний checkpoint', failure.lastCompletedRelativePath],
  ].filter(([, value]) => Boolean(value));

  return (
    <div className="stack admin-page-shell">
      <div className="admin-page-actions">
        <Button asChild variant="secondary">
          <Link href="/admin/scan-jobs">← К списку jobs</Link>
        </Button>
      </div>

      <Card asChild className="stack admin-hero p-6">
        <section>
          <div className="admin-section-header">
            <div className="stack admin-hero-copy">
              <span className="kicker">scan job</span>
              <h1 className="detail-title">{job.id}</h1>
              <p className="card-summary admin-page-summary">
                Детали конкретного scan job: статус выполнения, связанный источник и накопленная
                статистика по обработке файлов и текстов.
              </p>
              <div className="meta-list admin-context-list">
                <span>{job.job_type}</span>
                <span>{job.mode}</span>
                <span>{storageRoot?.name ?? job.storage_root_id ?? 'несколько источников'}</span>
                <span>start {formatDateTime(job.started_at)}</span>
              </div>
            </div>
            <ScanJobStatusBadge status={job.status} />
          </div>

          <ScanJobControls
            job={job}
            returnPath={`/admin/scan-jobs/${job.id}`}
            deleteReturnPath="/admin/scan-jobs"
          />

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
            <div className="definition-row">
              <dt>Ожидаемое действие</dt>
              <dd>{job.requested_action ?? '—'}</dd>
            </div>
            <div className="definition-row">
              <dt>Запрошено</dt>
              <dd>{formatDateTime(job.requested_action_at)}</dd>
            </div>
          </div>
        </section>
      </Card>

      <ScanJobProgressPanel job={job} />

      {job.status === 'error' && failureRows.length > 0 ? (
        <Card asChild className="stack p-6">
          <section>
            <span className="kicker">failure context</span>
            <h3 className="card-title">Причина ошибки</h3>
            <div className="definition-list two-columns-grid">
              {failureRows.map(([label, value]) => (
                <div key={label} className="definition-row">
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </div>
          </section>
        </Card>
      ) : null}

      <Card asChild className="stack p-6">
        <section>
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
      </Card>
    </div>
  );
}
