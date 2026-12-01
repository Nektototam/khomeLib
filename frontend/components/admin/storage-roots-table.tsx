'use client';

import Link from 'next/link';
import { type LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy';

import { AdminSectionCard } from '@/components/admin/admin-shell';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { formatAdminDateTime } from '@/lib/formatters/admin-datetime';
import type { StorageRootDto } from '@/lib/types/admin';

type StorageRootsTableProps = {
  items: StorageRootDto[];
  startScanAction: (formData: FormData) => void | Promise<void>;
  toggleEnabledAction: (formData: FormData) => void | Promise<void>;
};

function buildColumns(
  startScanAction: StorageRootsTableProps['startScanAction'],
  toggleEnabledAction: StorageRootsTableProps['toggleEnabledAction'],
): ColumnDef<StorageRootDto>[] {
  return [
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
      cell: ({ row }) => formatAdminDateTime(row.original.last_scan_at, 'ещё не сканировался'),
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
                Досканировать
              </Button>
            </form>
            <form action={startScanAction}>
              <input type="hidden" name="storage_root_id" value={item.id} />
              <input type="hidden" name="mode" value="full" />
              <input type="hidden" name="return_path" value="/admin/storage-roots" />
              <Button type="submit" variant="secondary">
                Полное сканирование
              </Button>
            </form>
            <form action={toggleEnabledAction}>
              <input type="hidden" name="storage_root_id" value={item.id} />
              <input type="hidden" name="next_enabled" value={item.is_enabled ? 'false' : 'true'} />
              <input type="hidden" name="return_path" value="/admin/storage-roots" />
              <Button type="submit" variant="secondary">
                {item.is_enabled ? 'Выключить' : 'Включить'}
              </Button>
            </form>
            <Button asChild variant="secondary">
              <Link href={`/admin/scan-jobs?storage_root_id=${item.id}`}>История заданий</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href={`/admin/storage-roots/${item.id}`}>Детали</Link>
            </Button>
          </div>
        );
      },
    },
  ];
}

export function StorageRootsTable({
  items,
  startScanAction,
  toggleEnabledAction,
}: StorageRootsTableProps) {
  if (items.length === 0) {
    return (
      <AdminSectionCard
        kicker="storage roots"
        title="Источники пока не добавлены"
        summary="Сначала подключите хотя бы один NAS share или каталог документов, затем запустите scan."
      >
        <div>
          <Button asChild>
            <Link href="/admin/storage-roots/new">Добавить первый источник</Link>
          </Button>
        </div>
      </AdminSectionCard>
    );
  }

  return (
    <AdminSectionCard
      kicker="storage roots"
      title="Подключённые источники"
      summary="Список активных и отключённых корней с быстрыми действиями: запустить scan, изменить статус, перейти в историю jobs или открыть детали источника."
      actions={
        <Button asChild>
          <Link href="/admin/storage-roots/new">Добавить источник</Link>
        </Button>
      }
    >
      <DataTable
        columns={buildColumns(startScanAction, toggleEnabledAction)}
        data={items}
        getRowId={(row) => row.id}
      />
    </AdminSectionCard>
  );
}
