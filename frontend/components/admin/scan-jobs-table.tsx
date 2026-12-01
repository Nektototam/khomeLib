'use client';

import Link from 'next/link';
import { type LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy';

import { ScanJobControls } from '@/components/admin/scan-job-controls';
import { ScanJobStatusBadge } from '@/components/admin/scan-job-status-badge';
import { DataTable } from '@/components/ui/data-table';
import { Card } from '@/components/ui/card';
import { formatAdminDateTime } from '@/lib/formatters/admin-datetime';
import { formatScanJobMode, formatScanJobTitle, summarizeScanJobStats } from '@/lib/formatters/scan-job-progress';
import type { ScanJobDto, StorageRootDto } from '@/lib/types/admin';

type ScanJobsTableProps = {
  items: ScanJobDto[];
  storageRoots: StorageRootDto[];
};

function getStorageRootName(storageRootId: string | null, storageRoots: StorageRootDto[]): string {
  if (!storageRootId) {
    return 'несколько источников';
  }

  return storageRoots.find((item) => item.id === storageRootId)?.name ?? storageRootId;
}

function buildColumns(storageRoots: StorageRootDto[]): ColumnDef<ScanJobDto>[] {
  return [
    {
      accessorKey: 'id',
      header: 'Job',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="stack compact-gap admin-cell-stack">
            <Link href={`/admin/scan-jobs/${item.id}`} className="admin-row-heading admin-job-link">
              {formatScanJobTitle(item, getStorageRootName(item.storage_root_id, storageRoots))}
            </Link>
            <div className="meta-list">
              <span>{formatScanJobMode(item.mode)}</span>
              <span className="muted">{item.id}</span>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'storage_root_id',
      header: 'Источник',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="stack compact-gap admin-cell-stack">
            <strong>{getStorageRootName(item.storage_root_id, storageRoots)}</strong>
            <span className="muted">{item.storage_root_id ?? 'несколько источников'}</span>
          </div>
        );
      },
    },
    {
      accessorKey: 'status',
      header: 'Статус',
      cell: ({ row }) => <ScanJobStatusBadge status={row.original.status} />,
    },
    {
      id: 'timing',
      header: 'Время',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="stack compact-gap admin-cell-stack">
            <span>старт: {formatAdminDateTime(item.started_at)}</span>
            <span className="muted">финиш: {formatAdminDateTime(item.finished_at)}</span>
          </div>
        );
      },
    },
    {
      id: 'summary',
      header: 'Прогресс',
      cell: ({ row }) => summarizeScanJobStats(row.original),
    },
    {
      id: 'actions',
      header: 'Действия',
      cell: ({ row }) => (
        <ScanJobControls
          job={row.original}
          returnPath="/admin/scan-jobs"
          deleteReturnPath="/admin/scan-jobs"
          compact
        />
      ),
    },
  ];
}

export function ScanJobsTable({ items, storageRoots }: ScanJobsTableProps) {
  if (items.length === 0) {
    return (
      <Card asChild className="stack p-6">
        <section>
          <span className="kicker">scan jobs</span>
          <h2 className="detail-title">Подходящих заданий нет</h2>
          <p className="muted">
            Запустите scan из списка источников, чтобы увидеть историю обработки библиотеки.
          </p>
        </section>
      </Card>
    );
  }

  return (
    <Card asChild className="stack p-6">
      <section>
        <div className="stack compact-gap">
          <span className="kicker">scan jobs</span>
          <h2 className="detail-title">История заданий</h2>
          <p className="card-summary admin-section-summary">
            Просматривайте поток задач по источникам, их текущий статус и понятный прогресс
            scan/parse прямо из списка.
          </p>
        </div>
        <DataTable columns={buildColumns(storageRoots)} data={items} getRowId={(row) => row.id} />
      </section>
    </Card>
  );
}
