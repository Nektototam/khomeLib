'use client';

import { type LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy';

import { Card } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { formatAdminDateTime } from '@/lib/formatters/admin-datetime';
import type { IngestEventDto } from '@/lib/types/admin';

type IngestEventsTableProps = {
  items: IngestEventDto[];
};

function formatPayload(payload: IngestEventDto['payload_json']): string {
  return JSON.stringify(payload, null, 2);
}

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
    cell: ({ row }) => formatAdminDateTime(row.original.created_at),
  },
  {
    id: 'payload',
    header: 'Payload',
    cell: ({ row }) => (
      <pre className="payload-preview">{formatPayload(row.original.payload_json)}</pre>
    ),
  },
];

export function IngestEventsTable({ items }: IngestEventsTableProps) {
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
        <DataTable columns={columns} data={items} getRowId={(row) => row.id} />
      </section>
    </Card>
  );
}
