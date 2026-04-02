import Link from 'next/link';

import type { ScanJobDto, StorageRootDto } from '@/lib/types/admin';
import { ScanJobStatusBadge } from '@/components/admin/scan-job-status-badge';

type ScanJobsTableProps = {
  items: ScanJobDto[];
  storageRoots: StorageRootDto[];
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

function getStorageRootName(
  storageRootId: string | null,
  storageRoots: StorageRootDto[],
): string {
  if (!storageRootId) {
    return 'несколько источников';
  }

  return storageRoots.find((item) => item.id === storageRootId)?.name ?? storageRootId;
}

function summarizeStats(stats: Record<string, number>): string {
  const interestingEntries = [
    ['filesDiscovered', 'files'],
    ['contentItemsCreated', 'items'],
    ['textsExtracted', 'texts'],
    ['chunksCreated', 'chunks'],
  ]
    .filter(([key]) => stats[key] !== undefined)
    .map(([key, label]) => `${label}: ${stats[key]}`);

  return interestingEntries.length > 0 ? interestingEntries.join(' · ') : 'статистика пока пуста';
}

export function ScanJobsTable({ items, storageRoots }: ScanJobsTableProps) {
  if (items.length === 0) {
    return (
      <section className="panel panel-content stack">
        <span className="kicker">scan jobs</span>
        <h2 className="detail-title">Подходящих scan jobs нет</h2>
        <p className="muted">
          Запустите scan из списка источников, чтобы увидеть историю обработки библиотеки.
        </p>
      </section>
    );
  }

  return (
    <section className="panel panel-content stack">
      <span className="kicker">scan jobs</span>
      <h2 className="detail-title">История scan jobs</h2>
      <div className="admin-table-wrapper">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Job</th>
              <th>Источник</th>
              <th>Статус</th>
              <th>Время</th>
              <th>Сводка</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <div className="stack compact-gap">
                    <Link href={`/admin/scan-jobs/${item.id}`} className="admin-job-link">
                      {item.id}
                    </Link>
                    <div className="meta-list">
                      <span>{item.job_type}</span>
                      <span>{item.mode}</span>
                    </div>
                  </div>
                </td>
                <td>{getStorageRootName(item.storage_root_id, storageRoots)}</td>
                <td>
                  <ScanJobStatusBadge status={item.status} />
                </td>
                <td>
                  <div className="stack compact-gap">
                    <span>start: {formatDateTime(item.started_at)}</span>
                    <span className="muted">finish: {formatDateTime(item.finished_at)}</span>
                  </div>
                </td>
                <td>{summarizeStats(item.stats)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
