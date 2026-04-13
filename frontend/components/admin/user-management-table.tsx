import { AdminSectionCard } from '@/components/admin/admin-shell';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AdminUserSummary } from '@/lib/types/admin';

type UserManagementTableProps = {
  items: AdminUserSummary[];
  updateAdminUserAction: (formData: FormData) => void | Promise<void>;
};

function formatDateTime(value: string | null): string {
  if (!value) {
    return 'ещё не входил';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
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
        <div className="admin-table-wrapper">
          <Table className="admin-table">
            <TableHeader>
              <TableRow>
                <TableHead>Пользователь</TableHead>
                <TableHead>Роль</TableHead>
                <TableHead>Состояние</TableHead>
                <TableHead>Последний вход</TableHead>
                <TableHead>Действия</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="stack compact-gap">
                      <strong>{item.username}</strong>
                      <span className="muted">id: {item.id}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className={`status-pill${item.is_admin ? '' : ' warn'}`}>
                      {item.is_admin ? 'admin' : 'reader'}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className={`status-pill${item.is_active ? '' : ' warn'}`}>
                      {item.is_active ? 'active' : 'disabled'}
                    </span>
                  </TableCell>
                  <TableCell>{formatDateTime(item.last_login_at)}</TableCell>
                  <TableCell>
                    <div className="admin-actions-group admin-action-stack">
                      <form action={updateAdminUserAction}>
                        <input type="hidden" name="user_id" value={item.id} />
                        <input type="hidden" name="field" value="is_admin" />
                        <input
                          type="hidden"
                          name="value"
                          value={item.is_admin ? 'false' : 'true'}
                        />
                        <input type="hidden" name="return_path" value="/admin/users" />
                        <Button type="submit" variant="secondary">
                          {item.is_admin ? 'Снять admin' : 'Сделать admin'}
                        </Button>
                      </form>
                      <form action={updateAdminUserAction}>
                        <input type="hidden" name="user_id" value={item.id} />
                        <input type="hidden" name="field" value="is_active" />
                        <input
                          type="hidden"
                          name="value"
                          value={item.is_active ? 'false' : 'true'}
                        />
                        <input type="hidden" name="return_path" value="/admin/users" />
                        <Button type="submit" variant="secondary">
                          {item.is_active ? 'Disable' : 'Enable'}
                        </Button>
                      </form>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
    </AdminSectionCard>
  );
}
