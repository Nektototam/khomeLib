import Link from 'next/link';

import { ScanJobPaceStrip } from '@/components/admin/scan-job-progress';
import { ScanJobStatusBadge } from '@/components/admin/scan-job-status-badge';
import { Button } from '@/components/ui/button';
import {
  formatScanJobTitle,
  getScanJobCloseTabHint,
  getScanJobHealthDiagnosis,
  getScanJobPace,
  isLiveScanJobStatus,
} from '@/lib/formatters/scan-job-progress';
import type { ScanJobDto, StorageRootDto } from '@/lib/types/admin';

type ScanJobLiveStatusProps = {
  job: ScanJobDto;
  storageRoots: StorageRootDto[];
  siblingJobs?: ScanJobDto[];
};

function getHealthBadgeClassName(
  tone: ReturnType<typeof getScanJobHealthDiagnosis>['tone'],
): string {
  switch (tone) {
    case 'success':
      return 'status-pill success';
    case 'caution':
      return 'status-pill caution';
    case 'warn':
      return 'status-pill warn';
    case 'info':
      return 'status-pill info';
    default:
      return 'status-pill subtle';
  }
}

function getStorageRootName(storageRootId: string | null, storageRoots: StorageRootDto[]): string {
  if (!storageRootId) {
    return 'несколько источников';
  }

  return storageRoots.find((item) => item.id === storageRootId)?.name ?? storageRootId;
}

export function ScanJobLiveStatus({
  job,
  storageRoots,
  siblingJobs = [],
}: ScanJobLiveStatusProps) {
  const diagnosis = getScanJobHealthDiagnosis(job);
  const pace = getScanJobPace(job, { siblingJobs });
  const title = formatScanJobTitle(job, getStorageRootName(job.storage_root_id, storageRoots));

  return (
    <article className="scan-live-status">
      <div className="scan-live-status-header">
        <div className="stack compact-gap">
          <h3 className="card-title">{title}</h3>
          <div className="meta-list">
            <ScanJobStatusBadge status={job.status} />
            <span className={getHealthBadgeClassName(diagnosis.tone)}>{diagnosis.label}</span>
            <span className="muted">{diagnosis.detail}</span>
          </div>
        </div>
        <Button asChild variant="secondary">
          <Link href={`/admin/scan-jobs/${job.id}`}>Открыть задание</Link>
        </Button>
      </div>

      <ScanJobPaceStrip job={job} siblingJobs={siblingJobs} />

      {pace.currentPath ? (
        <p className="scan-live-path-row">
          <span className="kicker">now</span>
          <span className="scan-live-path">{pace.currentPath}</span>
        </p>
      ) : job.status === 'running' ? (
        <p className="muted">Текущий файл появится после первого checkpoint.</p>
      ) : null}

      {isLiveScanJobStatus(job.status) ? (
        <p className="muted">{getScanJobCloseTabHint()}</p>
      ) : null}
    </article>
  );
}
