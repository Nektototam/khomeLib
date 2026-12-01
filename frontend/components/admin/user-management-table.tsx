'use client';

import { type LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy';

import { AdminSectionCard } from '@/components/admin/admin-shell';
import { Button } from '@/components/ui/button';
import { ConfirmActionDialog } from '@/components/ui/confirm-action-dialog';
import { DataTable } from '@/components/ui/data-table';
import { formatAdminDateTime } from '@/lib/formatters/admin-datetime';
import type { AdminUserSummary } from '@/lib/types/admin';

type UserManagementTableProps = {
  items: AdminUserSummary[];
  updateAdminUserAction: (formData: FormData) => void | Promise<void>;
};

function buildColumns(
  updateAdminUserAction: UserManagementTableProps['updateAdminUserAction'],
): ColumnDef<AdminUserSummary>[] {
  return [
    {
      accessorKey: 'username',
      header: 'Пользователь',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="stack compact-gap">
            <strong>{item.username}</strong>
            <span className="muted">id: {item.id}</span>
          </div>
        );
      },
    },
    {
      accessorKey: 'is_admin',
      header: 'Роль',
      cell: ({ row }) => (
        <span className={`status-pill${row.original.is_admin ? '' : ' warn'}`}>
          {row.original.is_admin ? 'admin' : 'reader'}
        </span>
      ),
    },
    {
      accessorKey: 'is_active',
      header: 'Состояние',
      cell: ({ row }) => (
        <span className={`status-pill${row.original.is_active ? '' : ' warn'}`}>
          {row.original.is_active ? 'active' : 'disabled'}
        </span>
      ),
    },
    {
      accessorKey: 'last_login_at',
      header: 'Последний вход',
      cell: ({ row }) => formatAdminDateTime(row.original.last_login_at, 'ещё не входил'),
    },
    {
      id: 'actions',
      header: 'Действия',
      cell: ({ row }) => {
        const item = row.original;

        return (
          <div className="admin-actions-group admin-action-stack">
            <form action={updateAdminUserAction}>
              <input type="hidden" name="user_id" value={item.id} />
              <input type="hidden" name="field" value="is_admin" />
              <input type="hidden" name="value" value={item.is_admin ? 'false' : 'true'} />
              <input type="hidden" name="return_path" value="/admin/users" />
              <Button type="submit" variant="secondary">
                {item.is_admin ? 'Снять admin' : 'Сделать admin'}
              </Button>
            </form>
            {item.is_active ? (
              <ConfirmActionDialog
                triggerLabel="Отключить"
                title={`Отключить ${item.username}?`}
                description="Пользователь потеряет доступ к чату, чтению и личной библиотеке. Последнего администратора отключить нельзя."
                confirmLabel="Отключить"
                action={updateAdminUserAction}
                hiddenFields={{
                  user_id: item.id,
                  field: 'is_active',
                  value: 'false',
                  return_path: '/admin/users',
                }}
              />
            ) : (
              <form action={updateAdminUserAction}>
                <input type="hidden" name="user_id" value={item.id} />
                <input type="hidden" name="field" value="is_active" />
                <input type="hidden" name="value" value="true" />
                <input type="hidden" name="return_path" value="/admin/users" />
                <Button type="submit" variant="secondary">
                  Включить
                </Button>
              </form>
            )}
          </div>
        );
      },
    },
  ];
}

export function UserManagementTable({ items, updateAdminUserAction }: UserManagementTableProps) {
  if (items.length === 0) {
    return (
      <AdminSectionCard
        kicker="users"
        title="Пока нет зарегистрированных пользователей"
        summary="После первой регистрации здесь появится список аккаунтов для управления ролями и доступом."
      />
    );
  }

  return (
    <AdminSectionCard
      kicker="users"
      title="Управление аккаунтами"
      summary="Повышайте и понижайте admin-права, а также отключайте аккаунты без потери контроля над последним администратором."
    >
      <DataTable
        columns={buildColumns(updateAdminUserAction)}
        data={items}
        getRowId={(row) => row.id}
      />
    </AdminSectionCard>
  );
}
