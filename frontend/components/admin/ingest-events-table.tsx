'use client';

import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';

import type { IngestEventDto } from '@/lib/types/admin';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type IngestEventsTableProps = {
  items: IngestEventDto[];
};

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatPayload(payload: IngestEventDto['payload_json']): string {
  return JSON.stringify(payload, null, 2);
}

export function IngestEventsTable({ items }: IngestEventsTableProps) {
  const columns: ColumnDef<IngestEventDto>[] = [
    {
      accessorKey: 'event_type',
      header: 'Тип',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="stack compact-gap admin-cell-stack">
            <strong className="admin-row-heading static">{item.event_type}</strong>
            <span className="muted">id: {item.id}</span>
          </div>
        );
      },
    },
    {
      accessorKey: 'status',
      header: 'Статус',
      cell: ({ row }) => {
        const status = row.original.status;

        return <span className={`status-pill${status === 'error' ? ' warn' : ''}`}>{status}</span>;
      },
    },
    {
      accessorKey: 'content_file_id',
      header: 'content_file_id',
      cell: ({ row }) => (
        <div className="stack compact-gap admin-cell-stack admin-path">
          <strong>{row.original.content_file_id}</strong>
        </div>
      ),
    },
    {
      accessorKey: 'created_at',
      header: 'Время',
      cell: ({ row }) => formatDateTime(row.original.created_at),
    },
    {
      id: 'payload',
      header: 'Payload',
      cell: ({ row }) => (
        <pre className="payload-preview">{formatPayload(row.original.payload_json)}</pre>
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
          <span className="kicker">ingest events</span>
          <h2 className="detail-title">Подходящих ingest events нет</h2>
          <p className="muted">
            После scan или фонового импорта здесь появятся диагностические события.
          </p>
        </section>
      </Card>
    );
  }

  return (
    <Card asChild className="stack p-6">
      <section>
        <div className="stack compact-gap">
          <span className="kicker">ingest events</span>
          <h2 className="detail-title">История ingest events</h2>
          <p className="card-summary admin-section-summary">
            Диагностическая лента событий по импорту и разбору файлов: удобно смотреть статус,
            связанный файл и технический payload.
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
