import { NoticeBanner } from '@/components/admin/notice-banner';
import { UserManagementTable } from '@/components/admin/user-management-table';
import { updateAdminUserAction } from '@/app/admin/actions';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { listUsers } from '@/lib/server/admin';
import { requireAdminUser } from '@/lib/server/session';

type AdminUsersPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getSingleValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminUsersPage({ searchParams }: AdminUsersPageProps) {
  await requireAdminUser('/admin/users');
  const resolvedSearchParams = (await searchParams) ?? {};
  const updated = getSingleValue(resolvedSearchParams.updated);
  const error = getSingleValue(resolvedSearchParams.error);

  try {
    const response = await listUsers({ limit: 100, offset: 0 });

    return (
      <div className="stack admin-page-shell">
        {updated ? (
          <NoticeBanner
            tone="success"
            title="Пользователь обновлён"
            description="Изменение роли или состояния аккаунта успешно применено."
          />
        ) : null}
        {error ? (
          <NoticeBanner tone="error" title="Не удалось обновить пользователя" description={error} />
        ) : null}
        <UserManagementTable items={response.items} updateAdminUserAction={updateAdminUserAction} />
      </div>
    );
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось загрузить список пользователей.';

    return <ErrorState title="Список пользователей недоступен" description={message} />;
  }
}
