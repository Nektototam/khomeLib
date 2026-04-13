import Link from 'next/link';

import { startScanAction, updateStorageRootAction } from '@/app/admin/actions';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { StorageRootEditForm } from '@/components/admin/storage-root-edit-form';
import { StorageRootStatsPanel } from '@/components/admin/storage-root-stats-panel';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { getStorageRoot, getStorageRootStats } from '@/lib/server/admin';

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
  const updated = getSingleValue(resolvedSearchParams.updated);
  const error = getSingleValue(resolvedSearchParams.error);

  try {
    const [storageRoot, stats] = await Promise.all([getStorageRoot(id), getStorageRootStats(id)]);

    return (
      <div className="stack admin-page-shell">
        <div className="admin-page-actions">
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
              Запустить incremental scan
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
              Запустить full scan
            </Button>
          </form>
          <Button asChild variant="secondary">
            <Link href={`/admin/scan-jobs?storage_root_id=${storageRoot.id}`}>История jobs</Link>
          </Button>
        </div>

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

        <Card asChild className="stack admin-hero p-6">
          <section>
            <span className="kicker">storage root</span>
            <h1 className="detail-title">{storageRoot.name}</h1>
            <p className="card-summary admin-page-summary">
              Здесь собраны ключевые параметры источника, его текущий режим работы и базовая
              статистика по уже обработанным данным.
            </p>
            <div className="meta-list admin-context-list">
              <span>{storageRoot.source_type}</span>
              <span>{storageRoot.scan_mode}</span>
              <span>{storageRoot.trust_level}</span>
              <span>priority {storageRoot.priority}</span>
              <span>{storageRoot.is_enabled ? 'enabled' : 'disabled'}</span>
            </div>
            <p className="muted">{storageRoot.root_path}</p>
          </section>
        </Card>

        <StorageRootStatsPanel stats={stats} />
        <StorageRootEditForm storageRoot={storageRoot} action={updateStorageRootAction} />
      </div>
    );
  } catch (error) {
    const message =
      error instanceof ApiError ? error.message : 'Не удалось загрузить детали storage root.';

    return <ErrorState title="Источник недоступен" description={message} />;
  }
}
