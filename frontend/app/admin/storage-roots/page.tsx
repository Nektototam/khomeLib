import { NoticeBanner } from '@/components/admin/notice-banner';
import { StorageRootsTable } from '@/components/admin/storage-roots-table';
import { ErrorState } from '@/components/ui/error-state';
import { listStorageRoots } from '@/lib/api/admin';
import { ApiError } from '@/lib/api/client';
import {
  startAllEnabledScanAction,
  startScanAction,
  toggleStorageRootEnabledAction,
} from '@/app/admin/actions';

type StorageRootsPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getSingleValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminStorageRootsPage({ searchParams }: StorageRootsPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const created = getSingleValue(resolvedSearchParams.created);
  const error = getSingleValue(resolvedSearchParams.error);
  const updated = getSingleValue(resolvedSearchParams.updated);

  try {
    const response = await listStorageRoots();

    return (
      <div className="stack">
        <section className="panel panel-content stack">
          <div className="admin-section-header">
            <div className="stack compact-gap">
              <span className="kicker">bulk actions</span>
              <h2 className="card-title">Массовые действия по источникам</h2>
            </div>
            <div className="admin-actions-group">
              <form action={startAllEnabledScanAction}>
                <input type="hidden" name="mode" value="incremental" />
                <input type="hidden" name="return_path" value="/admin/storage-roots" />
                <button type="submit" className="button secondary">Scan все enabled</button>
              </form>
            </div>
          </div>
        </section>

        {updated ? (
          <NoticeBanner
            tone="success"
            title="Источник успешно обновлён"
            description="Новые настройки применены и будут использованы в следующих scan jobs."
          />
        ) : null}
        {created ? (
          <NoticeBanner
            tone="success"
            title="Источник успешно создан"
            description="Теперь можно запустить первый scan и проверить scan jobs."
          />
        ) : null}
        {error ? (
          <NoticeBanner tone="error" title="Не удалось выполнить действие" description={error} />
        ) : null}
        <StorageRootsTable
          items={response.items}
          startScanAction={startScanAction}
          toggleEnabledAction={toggleStorageRootEnabledAction}
        />
      </div>
    );
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось загрузить список storage roots.';

    return <ErrorState title="Storage roots недоступны" description={message} />;
  }
}
