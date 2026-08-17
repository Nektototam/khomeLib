'use client';

import {
  cancelScanJobAction,
  deleteScanJobAction,
  pauseScanJobAction,
  resumeScanJobAction,
} from '@/app/admin/actions';
import { Button } from '@/components/ui/button';
import { ConfirmActionDialog } from '@/components/ui/confirm-action-dialog';
import type { ScanJobDto } from '@/lib/types/admin';

type ScanJobControlsProps = {
  job: ScanJobDto;
  returnPath: string;
  deleteReturnPath?: string;
  compact?: boolean;
};

function canPause(job: ScanJobDto): boolean {
  return job.status === 'running' && job.requested_action === null;
}

function canCancel(job: ScanJobDto): boolean {
  return (job.status === 'queued' || job.status === 'running') && job.requested_action === null;
}

function canResume(job: ScanJobDto): boolean {
  return job.status === 'paused' && job.requested_action === null;
}

function canDelete(job: ScanJobDto): boolean {
  return ['completed', 'cancelled', 'error'].includes(job.status);
}

export function ScanJobControls({
  job,
  returnPath,
  deleteReturnPath,
  compact = false,
}: ScanJobControlsProps) {
  const buttonSize = compact ? 'sm' : 'default';
  const deletePath = deleteReturnPath ?? returnPath;

  if (
    !canPause(job) &&
    !canCancel(job) &&
    !canResume(job) &&
    !canDelete(job) &&
    !job.requested_action
  ) {
    return null;
  }

  return (
    <div className="stack compact-gap">
      <div className="flex flex-wrap gap-2">
        {canPause(job) ? (
          <form action={pauseScanJobAction}>
            <input type="hidden" name="job_id" value={job.id} />
            <input type="hidden" name="return_path" value={returnPath} />
            <Button type="submit" size={buttonSize} variant="secondary">
              Пауза
            </Button>
          </form>
        ) : null}
        {canCancel(job) ? (
          <form action={cancelScanJobAction}>
            <input type="hidden" name="job_id" value={job.id} />
            <input type="hidden" name="return_path" value={returnPath} />
            <Button type="submit" size={buttonSize} variant="secondary">
              Отменить
            </Button>
          </form>
        ) : null}
        {canResume(job) ? (
          <form action={resumeScanJobAction}>
            <input type="hidden" name="job_id" value={job.id} />
            <input type="hidden" name="return_path" value={returnPath} />
            <Button type="submit" size={buttonSize}>
              Возобновить
            </Button>
          </form>
        ) : null}
        {canDelete(job) ? (
          <ConfirmActionDialog
            triggerLabel="Удалить"
            triggerSize={buttonSize}
            title="Скрыть задание из истории?"
            description="Задание исчезнет из стандартной истории. Уже выполненный ingest не откатится."
            confirmLabel="Удалить"
            action={deleteScanJobAction}
            hiddenFields={{
              job_id: job.id,
              return_path: deletePath,
            }}
          />
        ) : null}
      </div>
      {job.requested_action ? (
        <p className="muted text-sm">Ожидает подтверждения worker: {job.requested_action}</p>
      ) : null}
      {canDelete(job) ? (
        <p className="muted text-sm">
          Удаление скрывает job из истории и не откатывает уже выполненный ingest.
        </p>
      ) : null}
    </div>
  );
}
