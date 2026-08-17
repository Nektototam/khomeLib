import Link from 'next/link';

import { AdminPageActions, AdminPageHero, AdminPageShell, AdminSectionCard } from '@/components/admin/admin-shell';
import { ScanJobControls } from '@/components/admin/scan-job-controls';
import { ScanJobProgressPanel } from '@/components/admin/scan-job-progress';
import type { ScanJobDto, StorageRootDto } from '@/lib/types/admin';
import { formatAdminDateTime } from '@/lib/formatters/admin-datetime';
import { getScanJobFailureDetails, formatScanJobMode, formatScanJobTitle } from '@/lib/formatters/scan-job-progress';
import { ScanJobStatusBadge } from '@/components/admin/scan-job-status-badge';
import { Button } from '@/components/ui/button';

type ScanJobDetailProps = {
  job: ScanJobDto;
  storageRoot?: StorageRootDto | null;
};

export function ScanJobDetail({ job, storageRoot }: ScanJobDetailProps) {
  const sourceName = storageRoot?.name ?? job.storage_root_id ?? 'несколько источников';
  const failure = getScanJobFailureDetails(job.stats);
  const failureRows = [
    ['Причина', failure.reasonLabel],
    ['Стадия', failure.stage],
    ['Сообщение', failure.message],
    ['Последний checkpoint', failure.lastCompletedRelativePath],
  ].filter(([, value]) => Boolean(value));

  return (
    <AdminPageShell>
      <AdminPageActions>
        <Button asChild variant="secondary">
          <Link href="/admin/scan-jobs">← К списку заданий</Link>
        </Button>
      </AdminPageActions>

      <AdminPageHero
        kicker="scan job"
        title={formatScanJobTitle(job, storageRoot?.name ?? job.storage_root_id)}
        summary="Статус, источник и накопленная статистика по файлам и текстам."
        meta={
          <>
            <span>{formatScanJobMode(job.mode)}</span>
            <span>{sourceName}</span>
            <span>старт {formatAdminDateTime(job.started_at)}</span>
          </>
        }
        aside={<ScanJobStatusBadge status={job.status} />}
      >
        <ScanJobControls
          job={job}
          returnPath={`/admin/scan-jobs/${job.id}`}
          deleteReturnPath="/admin/scan-jobs"
        />

        <div className="definition-list two-columns-grid">
          <div className="definition-row">
            <dt>Тип</dt>
            <dd>{job.job_type}</dd>
          </div>
          <div className="definition-row">
            <dt>Режим</dt>
            <dd>{formatScanJobMode(job.mode)}</dd>
          </div>
          <div className="definition-row">
            <dt>Источник</dt>
            <dd>{storageRoot?.name ?? job.storage_root_id ?? 'несколько источников'}</dd>
          </div>
          <div className="definition-row">
            <dt>Запущен</dt>
            <dd>{formatAdminDateTime(job.started_at)}</dd>
          </div>
          <div className="definition-row">
            <dt>Завершён</dt>
            <dd>{formatAdminDateTime(job.finished_at)}</dd>
          </div>
          <div className="definition-row">
            <dt>Идентификатор</dt>
            <dd>{job.id}</dd>
          </div>
          <div className="definition-row">
            <dt>Ожидаемое действие</dt>
            <dd>{job.requested_action ?? '—'}</dd>
          </div>
          <div className="definition-row">
            <dt>Запрошено</dt>
            <dd>{formatAdminDateTime(job.requested_action_at)}</dd>
          </div>
        </div>
      </AdminPageHero>

      <ScanJobProgressPanel job={job} />

      {job.status === 'error' && failureRows.length > 0 ? (
        <AdminSectionCard
          kicker="failure context"
          title="Причина ошибки"
          titleAs="h3"
          titleClassName="card-title"
        >
            <div className="definition-list two-columns-grid">
              {failureRows.map(([label, value]) => (
                <div key={label} className="definition-row">
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </div>
        </AdminSectionCard>
      ) : null}

      <AdminSectionCard
        kicker="stats"
        title="Статистика выполнения"
        titleAs="h3"
        titleClassName="card-title"
      >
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
      </AdminSectionCard>
    </AdminPageShell>
  );
}
