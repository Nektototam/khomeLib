import Link from 'next/link';

import { startScanAction, updateStorageRootAction } from '@/app/admin/actions';
import { AdminPageActions, AdminPageHero, AdminPageShell } from '@/components/admin/admin-shell';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { StorageRootEditForm } from '@/components/admin/storage-root-edit-form';
import { StorageRootStatsPanel } from '@/components/admin/storage-root-stats-panel';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { getStorageRoot, getStorageRootStats } from '@/lib/server/admin';
import { requireAdminUser } from '@/lib/server/session';

type StorageRootDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getSingleValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminStorageRootDetailPage({
  params,
  searchParams,
}: StorageRootDetailPageProps) {
  const [{ id }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<Record<string, string | string[] | undefined>>({}),
  ]);
  await requireAdminUser(`/admin/storage-roots/${id}`);
  const updated = getSingleValue(resolvedSearchParams.updated);
  const error = getSingleValue(resolvedSearchParams.error);

  try {
    const [storageRoot, stats] = await Promise.all([getStorageRoot(id), getStorageRootStats(id)]);

    return (
      <AdminPageShell>
        <AdminPageActions>
          <Button asChild variant="secondary">
            <Link href="/admin/storage-roots">← К списку источников</Link>
          </Button>
          <form action={startScanAction}>
            <input type="hidden" name="storage_root_id" value={storageRoot.id} />
            <input type="hidden" name="mode" value="incremental" />
            <input
              type="hidden"
              name="return_path"
              value={`/admin/storage-roots/${storageRoot.id}`}
            />
            <Button type="submit" variant="secondary">
              Запустить досканирование
            </Button>
          </form>
          <form action={startScanAction}>
            <input type="hidden" name="storage_root_id" value={storageRoot.id} />
            <input type="hidden" name="mode" value="full" />
            <input
              type="hidden"
              name="return_path"
              value={`/admin/storage-roots/${storageRoot.id}`}
            />
            <Button type="submit" variant="secondary">
              Запустить полное сканирование
            </Button>
          </form>
          <Button asChild variant="secondary">
            <Link href={`/admin/scan-jobs?storage_root_id=${storageRoot.id}`}>История заданий</Link>
          </Button>
        </AdminPageActions>

        {updated ? (
          <NoticeBanner
            tone="success"
            title="Настройки сохранены"
            description="Источник обновлён, dashboard и список источников уже синхронизированы."
          />
        ) : null}
        {error ? (
          <NoticeBanner tone="error" title="Не удалось выполнить действие" description={error} />
        ) : null}

        <AdminPageHero
          kicker="storage root"
          title={storageRoot.name}
          summary="Здесь собраны ключевые параметры источника, его текущий режим работы и базовая статистика по уже обработанным данным."
          meta={
            <>
              <span>{storageRoot.source_type}</span>
              <span>{storageRoot.scan_mode}</span>
              <span>{storageRoot.trust_level}</span>
              <span>priority {storageRoot.priority}</span>
              <span>{storageRoot.is_enabled ? 'enabled' : 'disabled'}</span>
            </>
          }
        >
          <p className="muted">{storageRoot.root_path}</p>
        </AdminPageHero>

        <StorageRootStatsPanel stats={stats} />
        <StorageRootEditForm storageRoot={storageRoot} action={updateStorageRootAction} />
      </AdminPageShell>
    );
  } catch (error) {
    const message =
      error instanceof ApiError ? error.message : 'Не удалось загрузить детали storage root.';

    return <ErrorState title="Источник недоступен" description={message} />;
  }
}
