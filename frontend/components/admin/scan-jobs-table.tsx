'use client';

import Link from 'next/link';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';

import { ScanJobControls } from '@/components/admin/scan-job-controls';
import { summarizeScanJobStats } from '@/lib/formatters/scan-job-progress';
import type { ScanJobDto, StorageRootDto } from '@/lib/types/admin';
import { ScanJobStatusBadge } from '@/components/admin/scan-job-status-badge';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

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

function getStorageRootName(storageRootId: string | null, storageRoots: StorageRootDto[]): string {
  if (!storageRootId) {
    return 'несколько источников';
  }

  return storageRoots.find((item) => item.id === storageRootId)?.name ?? storageRootId;
}

export function ScanJobsTable({ items, storageRoots }: ScanJobsTableProps) {
  const columns: ColumnDef<ScanJobDto>[] = [
    {
      accessorKey: 'id',
      header: 'Job',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="stack compact-gap admin-cell-stack">
            <Link href={`/admin/scan-jobs/${item.id}`} className="admin-row-heading admin-job-link">
              {item.id}
            </Link>
            <div className="meta-list">
              <span>{item.job_type}</span>
              <span>{item.mode}</span>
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
            <span className="muted">{item.storage_root_id ?? 'aggregated job'}</span>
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
            <span>start: {formatDateTime(item.started_at)}</span>
            <span className="muted">finish: {formatDateTime(item.finished_at)}</span>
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

  const table = useReactTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  if (items.length === 0) {
    return (
      <Card asChild className="stack p-6">
        <section>
          <span className="kicker">scan jobs</span>
          <h2 className="detail-title">Подходящих scan jobs нет</h2>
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
          <h2 className="detail-title">История scan jobs</h2>
          <p className="card-summary admin-section-summary">
            Просматривайте поток задач по источникам, их текущий статус и понятный прогресс
            scan/parse прямо из списка.
          </p>
        </div>
        <div className="admin-table-wrapper">
          <Table className="admin-table">
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </Card>
  );
}
