import type { ScanJobStatus } from '@/lib/types/admin';

type ScanJobStatusBadgeProps = {
  status: ScanJobStatus;
};

const labelMap: Record<ScanJobStatus, string> = {
  queued: 'queued',
  running: 'running',
  completed: 'completed',
  error: 'error',
};

export function ScanJobStatusBadge({ status }: ScanJobStatusBadgeProps) {
  const warnStatuses: ScanJobStatus[] = ['error'];
  const activeStatuses: ScanJobStatus[] = ['running', 'queued'];
  const className = warnStatuses.includes(status)
    ? 'status-pill warn'
    : activeStatuses.includes(status)
      ? 'status-pill info'
      : 'status-pill';

  return <span className={className}>{labelMap[status]}</span>;
}