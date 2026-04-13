'use client';

import Link from 'next/link';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';

import type { StorageRootDto } from '@/lib/types/admin';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type StorageRootsTableProps = {
  items: StorageRootDto[];
  startScanAction: (formData: FormData) => void | Promise<void>;
  toggleEnabledAction: (formData: FormData) => void | Promise<void>;
};

function formatDateTime(value: string | null): string {
  if (!value) {
    return 'ещё не сканировался';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function StorageRootsTable({
  items,
  startScanAction,
  toggleEnabledAction,
}: StorageRootsTableProps) {
  const columns: ColumnDef<StorageRootDto>[] = [
    {
      accessorKey: 'name',
      header: 'Источник',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="stack compact-gap admin-cell-stack">
            <Link href={`/admin/storage-roots/${item.id}`} className="admin-row-heading">
              {item.name}
            </Link>
            <div className="meta-list">
              <span>{item.source_type}</span>
              <span>priority {item.priority}</span>
              <span>{item.trust_level}</span>
            </div>
            <span className="muted admin-path">{item.root_path}</span>
          </div>
        );
      },
    },
    {
      accessorKey: 'scan_mode',
      header: 'Режим',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="stack compact-gap admin-cell-stack">
            <strong>{item.scan_mode}</strong>
            <span className="muted">id: {item.id}</span>
          </div>
        );
      },
    },
    {
      accessorKey: 'is_enabled',
      header: 'Состояние',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <span className={`status-pill${item.is_enabled ? '' : ' warn'}`}>
            {item.is_enabled ? 'enabled' : 'disabled'}
          </span>
        );
      },
    },
    {
      accessorKey: 'last_scan_at',
      header: 'Последний scan',
      cell: ({ row }) => formatDateTime(row.original.last_scan_at),
    },
    {
      id: 'actions',
      header: 'Действия',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="admin-actions-group admin-action-stack">
            <form action={startScanAction}>
              <input type="hidden" name="storage_root_id" value={item.id} />
              <input type="hidden" name="mode" value="incremental" />
              <input type="hidden" name="return_path" value="/admin/storage-roots" />
              <Button type="submit" variant="secondary">
                Incremental scan
              </Button>
            </form>
            <form action={startScanAction}>
              <input type="hidden" name="storage_root_id" value={item.id} />
              <input type="hidden" name="mode" value="full" />
              <input type="hidden" name="return_path" value="/admin/storage-roots" />
              <Button type="submit" variant="secondary">
                Full scan
              </Button>
            </form>
            <form action={toggleEnabledAction}>
              <input type="hidden" name="storage_root_id" value={item.id} />
              <input type="hidden" name="next_enabled" value={item.is_enabled ? 'false' : 'true'} />
              <input type="hidden" name="return_path" value="/admin/storage-roots" />
              <Button type="submit" variant="secondary">
                {item.is_enabled ? 'Disable' : 'Enable'}
              </Button>
            </form>
            <Button asChild variant="secondary">
              <Link href={`/admin/scan-jobs?storage_root_id=${item.id}`}>История jobs</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href={`/admin/storage-roots/${item.id}`}>Детали</Link>
            </Button>
          </div>
        );
      },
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
          <span className="kicker">storage roots</span>
          <h2 className="detail-title">Источники пока не добавлены</h2>
          <p className="muted">
            Сначала подключите хотя бы один NAS share или каталог документов, затем запустите scan.
          </p>
          <div>
            <Button asChild>
              <Link href="/admin/storage-roots/new">Добавить первый источник</Link>
            </Button>
          </div>
        </section>
      </Card>
    );
  }

  return (
    <Card asChild className="stack p-6">
      <section>
        <div className="admin-section-header">
          <div className="stack compact-gap">
            <span className="kicker">storage roots</span>
            <h2 className="detail-title">Подключённые источники</h2>
            <p className="card-summary admin-section-summary">
              Список активных и отключённых корней с быстрыми действиями: запустить scan, изменить
              статус, перейти в историю jobs или открыть детали источника.
            </p>
          </div>
          <Button asChild>
            <Link href="/admin/storage-roots/new">Добавить источник</Link>
          </Button>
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
